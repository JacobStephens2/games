import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { playable } from "../games";
import { scoreRules } from "../leaderboards";
import { listen } from "./listen";
import { createVoteServer } from "./server";

let directory: string;
beforeEach(() => { directory = mkdtempSync(join(tmpdir(), "games-scores-")); });
let server: ReturnType<typeof createVoteServer>;

async function start() {
  server = createVoteServer({ databasePath: join(directory, "scores.sqlite") });
  return `${await listen(server)}/api/leaderboards`;
}

afterEach(async () => {
  await server[Symbol.asyncDispose]();
  rmSync(directory, { recursive: true, force: true });
});

const run = { name: "Fern", score: 420, won: true, runId: "a".repeat(32) };
function post(url: string, data: unknown) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}

test("all in-repo games accept scores, with separate Original and Remix boards", async () => {
  const api = await start();
  expect(Object.keys(scoreRules).sort()).toEqual([...playable.map(game => game.slug), "sunk-cost"].sort());
  for (const [i, game] of playable.entries()) {
    const url = `${api}/${game.slug}`;
    const result = await post(url, { ...run, runId: String(i).padStart(32, "0"), score: i });
    expect(await result.json()).toEqual({ top: [{ name: "Fern", won: true, score: i }], rank: 1 });
    expect(await (await fetch(url + "?mode=remix")).json()).toEqual({ top: [] });
  }
});

test("Order Ledger ranks fractional Harvest at the precision shown on the result", async () => {
  const url = (await start()) + "/order-ledger";
  await post(url, { ...run, score: 62.25 });
  const response = await post(url, { ...run, score: 62.5, runId: "b".repeat(32) });
  const { top, rank } = await response.json();
  expect(rank).toBe(1);
  expect(top.map((row: { score: number }) => row.score)).toEqual([62.5, 62.25]);
});

test("a retry cannot duplicate or change a score, even after restarting the server", async () => {
  const url = (await start()) + "/order-ledger?mode=remix";
  const first = await (await post(url, run)).json();
  await server[Symbol.asyncDispose]();
  const reopened = (await start()) + "/order-ledger?mode=remix";
  expect(await (await post(reopened, run)).json()).toEqual(first);
  expect((await post(reopened, { ...run, score: 900 })).status).toBe(409);
  expect(await (await fetch(reopened)).json()).toEqual({ top: first.top });
});

test("time ranks quick victories first, then long defenses, with earlier ties first", async () => {
  const url = (await start()) + "/crown-and-frontier";
  for (const [i, seconds] of [121, 61, 61, 350, 250].entries()) {
    await post(url, { ...run, name: "Player " + i, score: seconds, won: i < 3, runId: String(i).padStart(32, "0") });
  }
  const { top } = await (await fetch(url)).json();
  expect(top.map((row: { name: string }) => row.name)).toEqual(["Player 1", "Player 2", "Player 0", "Player 3", "Player 4"]);
});

test.each(["beltline", "breach-line"])("%s rewards efficient wins and ranks losses by progress", async slug => {
  const url = (await start()) + "/" + slug;
  for (const [i, score] of [15, 12, 1, 2].entries()) {
    await post(url, { ...run, score, won: i < 2, runId: String(i).padStart(32, "0") });
  }
  const { top } = await (await fetch(url)).json();
  expect(top.map((row: { score: number }) => row.score)).toEqual([12, 15, 2, 1]);
});

test("returns the player's rank even outside the public top ten without exposing run IDs", async () => {
  const url = (await start()) + "/supply-line";
  for (let score = 500; score < 512; score++) {
    await post(url, { ...run, score, runId: String(score).padStart(32, "0") });
  }
  const response = await post(url, run);
  const { top, rank } = await response.json();
  expect(rank).toBe(13);
  expect(top).toHaveLength(10);
  expect(top[0]).toEqual({ name: "Fern", won: true, score: 511 });
  expect(top[9].score).toBe(502);
});

test("rejects invalid names, games, modes and scores without publishing them", async () => {
  const api = await start();
  const url = api + "/supply-line";
  for (const invalid of [
    { name: "  " }, { name: "A".repeat(21) }, { name: "A\nB" }, { name: "<img>" },
    { score: -1 }, { score: 1.5 }, { score: "7" }, { score: 1e25 }, { won: 1 }, { runId: "x" },
  ]) {
    expect((await post(url, { ...run, ...invalid })).status).toBe(400);
  }
  expect((await post(url + "?mode=practice", run)).status).toBe(400);
  expect((await post(api + "/unknown", run)).status).toBe(404);
  expect((await post(url, { ...run, name: "a".repeat(20_000) })).status).toBe(413);
  expect(await (await fetch(url)).json()).toEqual({ top: [] });
});

test("Sunk Cost ranks early and completed runs by dollars, with stable ties and safe retries", async () => {
  const url = (await start()) + "/sunk-cost";
  const cashOut = { ...run, won: false, name: "jd7", score: 78250 };
  await post(url, { ...run, name: "WIN", score: 15000, runId: "b".repeat(32) });
  const first = await (await post(url, cashOut)).json();
  expect(first).toEqual({ rank: 1, top: [
    { name: "JD7", score: 78250, won: false }, { name: "WIN", score: 15000, won: false },
  ] });
  expect(await (await post(url, cashOut)).json()).toEqual(first);
  expect((await post(url, { ...cashOut, score: 79250 })).status).toBe(409);
  const tie = await post(url, { ...run, name: "B", score: 78250, runId: "c".repeat(32) });
  expect((await tie.json()).rank).toBe(2);
  for (const name of ["name", "!?", "", "a b"]) {
    expect((await post(url, { ...run, name })).status).toBe(400);
  }
  expect((await post(url, { ...cashOut, score: 5.5 })).status).toBe(400);
  expect((await fetch(url + "?mode=remix")).status).toBe(400);
  await server[Symbol.asyncDispose]();
  const reopened = (await start()) + "/sunk-cost";
  expect((await (await fetch(reopened)).json()).top.map((r: { name: string }) => r.name)).toEqual(["JD7", "B", "WIN"]);
});
