import { once } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { externalGames, playable } from "../games";
import { listen } from "./listen";
import { createVoteServer, type VoteServerOptions } from "./server";

const directory = mkdtempSync(join(tmpdir(), "catalog-votes-"));
afterAll(() => rmSync(directory, { recursive: true, force: true }));
const databasePath = join(directory, "votes.sqlite");
const louId = "a".repeat(32);
const kitId = "b".repeat(32);
let server: ReturnType<typeof createVoteServer>;

async function start(options: Omit<VoteServerOptions, "databasePath"> = {}) {
  server = createVoteServer({ databasePath, ...options });
  return `${await listen(server)}/api`;
}

afterEach(async () => {
  vi.useRealTimers();
  await server[Symbol.asyncDispose]();
  rmSync(databasePath, { force: true });
});

async function summaries(api: string, voterId?: string) {
  const response = await fetch(`${api}/votes`, voterId ? { headers: { "X-Voter-Id": voterId } } : undefined);
  expect(response.status).toBe(200);
  return response.json();
}

function put(api: string, slug: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(`${api}/votes/${slug}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function feedback(api: string, token: string) {
  return fetch(`${api}/feedback`, { headers: { Authorization: `Bearer ${token}` } });
}

async function ownerNotes(api: string) {
  const response = await feedback(api, "owner");
  expect(response.status).toBe(200);
  return response.json();
}

test("health reports that the Vote API is up", async () => {
  const api = await start();
  const response = await fetch(`${api}/health`);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test("an empty Vote database reports zero totals for all playable Genre Slices and External Games", async () => {
  const api = await start();
  const totals = await summaries(api);
  const registeredSlugs = [...playable, ...externalGames].map(game => game.slug);
  expect(Object.keys(totals).sort()).toEqual(registeredSlugs.sort());
  for (const summary of Object.values(totals)) {
    expect(summary).toEqual({ up: 0, down: 0, net: 0, launches: 0 });
  }
});

test("Catalog launches count once per request and persist across a restart", async () => {
  const api = await start();
  const local = () => fetch(`${api}/launches/beltline`, { method: "POST" });
  const external = () => fetch(`${api}/launches/clave`, { method: "POST" });
  const launches = await Promise.all([local(), local(), external()]);
  expect(launches.map(response => response.status)).toEqual([204, 204, 204]);
  await server[Symbol.asyncDispose]();
  const reopened = await start();
  const totals = await summaries(reopened);
  expect(totals.beltline).toEqual({ up: 0, down: 0, net: 0, launches: 2 });
  expect(totals.clave.launches).toBe(1);
  expect(totals["rift-blade"].launches).toBe(0);
});

test("page loads augment clicks once per snapshot on reads and Vote changes", async () => {
  const pageViewsPath = join(directory, "loads.json");
  const api = await start({ pageViewsPath });
  await fetch(`${api}/launches/beltline`, { method: "POST" });
  expect((await summaries(api)).beltline.launches).toBe(1);
  writeFileSync(pageViewsPath, JSON.stringify({ "games.stephens.page/beltline": 3, "thereish.app/game": 5 }));
  const totals = await summaries(api);
  expect(totals.beltline).toEqual({ up: 0, down: 0, net: 0, launches: 4 });
  expect(totals.thereish.launches).toBe(5);
  const catalog = await summaries(api, louId);
  expect(catalog.beltline).toMatchObject({ launches: 4, clicks: 1, loads: 3 });
  expect(catalog.thereish).toMatchObject({ launches: 5, clicks: 0, loads: 5 });
  expect(catalog.codex.clicks).toBe(0);
  expect(catalog.codex).not.toHaveProperty("loads");
  expect(totals.codex.launches).toBe(0);
  const response = await put(api, "beltline", { voterId: louId, vote: 1 });
  expect(await response.json()).toMatchObject({ launches: 4, up: 1 });
  writeFileSync(pageViewsPath, '{"games.stephens.page/beltline":4}');
  expect((await summaries(api)).beltline.launches).toBe(5);
});

test("a Catalog launch only accepts an empty POST to a registered game", async () => {
  const api = await start();
  for (const slug of ["not-a-game", "Beltline", "constructor", "beltline/extra"]) {
    expect((await fetch(`${api}/launches/${slug}`, { method: "POST" })).status).toBe(404);
  }
  expect((await fetch(`${api}/launches/beltline`)).status).toBe(404);
  for (const body of ["-1", "0.5", "2", '{"count": 5}']) {
    expect((await fetch(`${api}/launches/beltline`, { method: "POST", body })).status).toBe(400);
  }
  expect((await fetch(`${api}/launches/beltline`, {
    method: "POST", body: "a".repeat(16 * 1024 + 1),
  })).status).toBe(413);
  expect((await summaries(api)).beltline.launches).toBe(0);
});

test("a repeated Vote counts once per game and voter across a restart", async () => {
  const api = await start();
  for (const slug of ["beltline", "beltline", "wire-report"]) {
    const response = await put(api, slug, { voterId: louId, vote: 1 });
    expect(response.status).toBe(200);
  }
  expect((await put(api, "beltline", { voterId: kitId, vote: -1 })).status).toBe(200);
  await server[Symbol.asyncDispose]();
  const reopened = await start();
  const totals = await summaries(reopened);
  expect(totals.beltline).toEqual({ up: 1, down: 1, net: 0, launches: 0 });
  expect(totals["wire-report"]).toEqual({ up: 1, down: 0, net: 1, launches: 0 });
});

test("flipping a Vote changes only the caller’s direction, and clearing twice leaves no Vote", async () => {
  const api = await start();
  await put(api, "beltline", { voterId: kitId, vote: -1 });
  await put(api, "beltline", { voterId: louId, vote: 1 });
  const flipped = await put(api, "beltline", { voterId: louId, vote: -1 });
  expect(await flipped.json()).toEqual({ up: 0, down: 2, net: -2, launches: 0, vote: -1, hasFeedback: false });
  for (let i = 0; i < 2; i++) {
    const cleared = await put(api, "beltline", { voterId: louId, vote: 0 });
    expect(await cleared.json()).toEqual({ up: 0, down: 1, net: -1, launches: 0, vote: 0, hasFeedback: false });
  }
  const lou = await summaries(api, louId);
  expect(lou.beltline).toEqual({ up: 0, down: 1, net: -1, launches: 0, vote: 0, hasFeedback: false });
  const kit = await summaries(api, kitId);
  expect(kit.beltline).toEqual({ up: 0, down: 1, net: -1, launches: 0, vote: -1, hasFeedback: false });
});

test("only registered slugs and well-formed Votes are accepted", async () => {
  const api = await start();
  const valid = { voterId: louId, vote: 1 };
  for (const slug of ["not-a-game", "Beltline", "constructor", "beltline/extra"]) {
    expect((await put(api, slug, valid)).status).toBe(404);
  }
  for (const invalid of [
    { ...valid, vote: "1" }, { ...valid, vote: 2 }, { ...valid, vote: false },
    { vote: 1 }, { ...valid, voterId: " " }, { ...valid, voterId: 42 },
    { ...valid, voterId: "lou" }, { ...valid, voterId: "example-player" },
    { ...valid, voterId: "A".repeat(32) }, { ...valid, voterId: "a".repeat(31) },
    { ...valid, voterId: "a".repeat(33) }, { ...valid, voterId: "g".repeat(32) },
    { ...valid, feedback: [] }, { ...valid, authorName: null }, null,
  ]) {
    expect((await put(api, "beltline", invalid)).status).toBe(400);
  }
  const malformed = await fetch(`${api}/votes/beltline`, { method: "PUT", body: "{" });
  expect(malformed.status).toBe(400);
  const totals = await summaries(api);
  expect(totals.beltline).toEqual({ up: 0, down: 0, net: 0, launches: 0 });
});

test("only the owner bearer token grants access to Feedback", async () => {
  const api = await start({ feedbackToken: "owner" });
  const missing = await fetch(`${api}/feedback`);
  expect(missing.status).toBe(401);
  expect(missing.headers.get("www-authenticate")).toBe("Bearer");
  expect((await feedback(api, "other")).status).toBe(403);
  expect((await feedback(api, "owner-plus")).status).toBe(403);
  const allowed = await feedback(api, "owner");
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("cache-control")).toBe("no-store");
  expect(await allowed.json()).toEqual([]);
  await server[Symbol.asyncDispose]();
  const unconfigured = await start();
  expect((await feedback(unconfigured, "undefined")).status).toBe(403);
});

test("only the owner sees Feedback and names, newest first, even after a restart", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-01-01T10:00:00Z");
  const api = await start();
  const posted = await put(api, "clave", {
    voterId: kitId, vote: -1, feedback: "Too fast", authorName: "Kit",
  });
  const own = { up: 0, down: 1, net: -1, launches: 0, vote: -1, hasFeedback: true };
  expect(await posted.json()).toEqual(own);
  await put(api, "beltline", { voterId: kitId, vote: 1 });
  vi.setSystemTime("2026-01-01T10:01:00Z");
  await put(api, "beltline", { voterId: louId, vote: 1, feedback: "Great!" });
  await server[Symbol.asyncDispose]();
  const reopened = await start({ feedbackToken: "owner" });

  const anonymous = await summaries(reopened);
  expect(anonymous.clave).toEqual({ up: 0, down: 1, net: -1, launches: 0 });
  const kit = await summaries(reopened, kitId);
  expect(kit.clave).toEqual(own);
  expect(kit.beltline).toEqual({ up: 2, down: 0, net: 2, launches: 0, vote: 1, hasFeedback: false });
  expect(await ownerNotes(reopened)).toEqual([
    { slug: "beltline", vote: 1, feedback: "Great!", authorName: null, timestamp: "2026-01-01T10:01:00.000Z" },
    { slug: "clave", vote: -1, feedback: "Too fast", authorName: "Kit", timestamp: "2026-01-01T10:00:00.000Z" },
  ]);
});

test("Feedback keeps at most 500 Unicode characters, including a final emoji", async () => {
  const api = await start({ feedbackToken: "owner" });
  const limit = "a".repeat(499) + "🎮";
  await put(api, "beltline", { voterId: kitId, vote: 1, feedback: limit + "extra" });
  const notes = await ownerNotes(api);
  expect(notes[0].feedback).toHaveLength(limit.length);
  expect(notes[0].feedback).toBe(limit);
});

test("retries, flips and a cleared Vote preserve the note and submission time, and only an empty note withdraws it", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-01-01T10:00:00Z");
  const api = await start({ feedbackToken: "owner" });
  const original = { voterId: louId, vote: -1, feedback: "Hard", authorName: "Lou" };
  expect((await put(api, "clave", original)).status).toBe(200);
  vi.setSystemTime("2026-01-01T10:05:00Z");
  expect((await put(api, "clave", original)).status).toBe(200);
  await put(api, "clave", { voterId: louId, vote: 1 });
  expect(await ownerNotes(api)).toEqual([
    { slug: "clave", vote: 1, feedback: "Hard", authorName: "Lou", timestamp: "2026-01-01T10:00:00.000Z" },
  ]);

  await put(api, "clave", { voterId: louId, vote: 1, feedback: "Good", authorName: "" });
  expect(await ownerNotes(api)).toEqual([
    { slug: "clave", vote: 1, feedback: "Good", authorName: null, timestamp: "2026-01-01T10:05:00.000Z" },
  ]);
  // Un-thumbing must not throw away what the voter wrote.
  await put(api, "clave", { voterId: louId, vote: 0 });
  expect(await ownerNotes(api)).toEqual([
    { slug: "clave", vote: 0, feedback: "Good", authorName: null, timestamp: "2026-01-01T10:05:00.000Z" },
  ]);
  expect((await summaries(api, louId)).clave).toEqual({ up: 0, down: 0, net: 0, launches: 0, vote: 0, hasFeedback: true });
  await put(api, "clave", { voterId: louId, vote: 0, feedback: "" });
  expect(await ownerNotes(api)).toEqual([]);
  expect((await summaries(api, louId)).clave).toEqual({ up: 0, down: 0, net: 0, launches: 0, vote: 0, hasFeedback: false });
});

test("an author name keeps at most 100 Unicode characters", async () => {
  const api = await start({ feedbackToken: "owner" });
  await put(api, "clave", { voterId: kitId, vote: 1, feedback: "Fun", authorName: "k".repeat(99) + "🎮" + "extra" });
  expect((await ownerNotes(api))[0].authorName).toBe("k".repeat(99) + "🎮");
});

test("the per-IP limit slides over the last minute across voters and games", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(0);
  const api = await start();
  const vote = { voterId: louId, vote: 1 };
  await put(api, "clave", vote);
  vi.setSystemTime(30_000);
  for (let i = 1; i < 30; i++) {
    expect((await put(api, "clave", vote)).status).toBe(200);
  }
  vi.setSystemTime(45_000);
  const blocked = await put(api, "beltline", { voterId: kitId, vote: -1 }, { "X-Forwarded-For": "192.0.2.1" });
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("15");
  const totals = await summaries(api);
  expect(totals.beltline.down).toBe(0);

  vi.setSystemTime(60_000);
  expect((await put(api, "clave", vote)).status).toBe(200);
  expect((await put(api, "clave", vote)).status).toBe(429);
});

test("launches have their own per-IP limit, so a launch loop cannot inflate counts or block Votes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(0);
  const api = await start();
  const launch = () => fetch(`${api}/launches/beltline`, { method: "POST" });
  for (let i = 0; i < 30; i++) expect((await launch()).status).toBe(204);
  const blocked = await launch();
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("60");
  expect((await summaries(api)).beltline.launches).toBe(30);
  expect((await put(api, "clave", { voterId: louId, vote: 1 })).status).toBe(200);
});

test("behind the local proxy only the address it appends gets a separate allowance", async () => {
  const api = await start({ trustProxy: true });
  const voteFrom = (chain: string) => put(api, "clave", { voterId: louId, vote: 1 }, {
    "X-Forwarded-For": chain,
  });
  for (let i = 0; i < 30; i++) {
    expect((await voteFrom("192.0.2.1")).status).toBe(200);
  }
  expect((await voteFrom("192.0.2.2, 192.0.2.1")).status).toBe(429);
  expect((await voteFrom("192.0.2.2")).status).toBe(200);
});

test("oversized requests are rejected before a Vote is written", async () => {
  const api = await start();
  const response = await put(api, "clave", { voterId: kitId, vote: 1, feedback: "🍎".repeat(5000) });
  expect(response.status).toBe(413);
  const totals = await summaries(api);
  expect(totals.clave).toEqual({ up: 0, down: 0, net: 0, launches: 0 });
});

test("an interrupted PUT leaves the API and the previous Vote intact", async () => {
  const api = await start();
  await put(api, "clave", { voterId: kitId, vote: 1 });
  const pending = request(`${api}/votes/clave`, {
    method: "PUT", headers: { Expect: "100-continue" },
  });
  pending.on("error", () => {}); // The client deliberately cancels its upload.
  await once(pending, "continue");
  pending.destroy();

  const totals = await summaries(api);
  expect(totals.clave).toEqual({ up: 1, down: 0, net: 1, launches: 0 });
});

test("a voter can request their state without putting their identifier in the URL", async () => {
  const api = await start();
  await put(api, "clave", { voterId: louId, vote: 1, feedback: "Fast" });
  const response = await fetch(`${api}/votes`, { headers: { "X-Voter-Id": louId } });
  const totals = await response.json();
  expect(totals.clave).toEqual({ up: 1, down: 0, net: 1, launches: 0, vote: 1, hasFeedback: true });
  expect(totals.beltline).toEqual({ up: 0, down: 0, net: 0, launches: 0, vote: 0, hasFeedback: false });
});

test("a voterId in the query string is ignored, even after a question mark in an earlier value", async () => {
  const api = await start();
  await put(api, "clave", { voterId: louId, vote: 1, feedback: "Fast" });
  const response = await fetch(`${api}/votes?label=Fun?&voterId=${louId}`);
  expect(response.status).toBe(200);
  expect((await response.json()).clave).toEqual({ up: 1, down: 0, net: 1, launches: 0 });
  const invalidQuery = await fetch(`${api}/votes?voterId=lou`);
  expect(invalidQuery.status).toBe(200);
  expect((await invalidQuery.json()).clave).toEqual({ up: 1, down: 0, net: 1, launches: 0 });
});

test("an X-Voter-Id header that is not 32 lower-case hex characters is rejected", async () => {
  const api = await start();
  for (const voterId of ["lou", "A".repeat(32), "a".repeat(31), "a".repeat(33), "g".repeat(32)]) {
    const response = await fetch(`${api}/votes`, { headers: { "X-Voter-Id": voterId } });
    expect(response.status).toBe(400);
  }
});

test("tally reads have their own per-IP limit, so a read loop cannot block Votes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(0);
  const api = await start();
  const read = () => fetch(`${api}/votes`);
  for (let i = 0; i < 30; i++) expect((await read()).status).toBe(200);
  const blocked = await read();
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("60");
  expect((await put(api, "clave", { voterId: louId, vote: 1 })).status).toBe(200);
  vi.setSystemTime(60_000);
  expect((await read()).status).toBe(200);
});

test.each(["feedback", "authorName"])("retrying a split emoji in %s keeps the Feedback timestamp", async field => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime("2026-01-01T10:00:00Z");
  const api = await start({ feedbackToken: "owner" });
  // Cut each field mid-emoji at its own limit: 500 for Feedback, 100 for a name.
  const limit = field === "feedback" ? 500 : 100;
  const splitEmoji = ("a".repeat(limit - 1) + "🎮").slice(0, limit);
  const body = { voterId: louId, vote: 1, feedback: "Great!", [field]: splitEmoji };
  expect((await put(api, "clave", body)).status).toBe(200);
  const before = await ownerNotes(api);
  expect(before[0][field]).toBe("a".repeat(limit - 1) + "\uFFFD");

  vi.setSystemTime("2026-01-01T10:05:00Z");
  expect((await put(api, "clave", body)).status).toBe(200);
  expect(await ownerNotes(api)).toEqual(before);
});

test("Arcade Studio shares votes and owner feedback, counting catalog clicks and direct loads separately", async () => {
  const arcadeCatalogPath = join(directory, "arcade.json");
  const api = await start({ arcadeCatalogPath, feedbackToken: "owner" });
  const slug = "night-ferry";
  const vote = { voterId: louId, vote: 1, feedback: "More crossings!" };
  expect((await put(api, slug, vote)).status).toBe(404);
  writeFileSync(arcadeCatalogPath, JSON.stringify([{ slug }, { slug: "beltline" }, { slug: "invalid!" }, null]));
  const post = (path: string) => fetch(api + path, { method: "POST" });
  expect((await post("/loads/beltline")).status).toBe(404);
  expect((await post("/loads/invalid!")).status).toBe(404);
  expect((await post("/loads/night-ferry")).status).toBe(204);
  expect((await post("/launches/night-ferry")).status).toBe(204);
  expect(await (await put(api, slug, vote)).json()).toMatchObject({ clicks: 1, loads: 1, launches: 2, vote: 1 });
  expect((await summaries(api))[slug]).toEqual({ up: 1, down: 0, net: 1, launches: 2 });
  expect((await summaries(api, kitId))[slug]).toMatchObject({ up: 1, vote: 0, hasFeedback: false });
  expect((await summaries(api, louId))[slug]).toMatchObject({ hasFeedback: true, loads: 1, clicks: 1 });
  expect(await ownerNotes(api)).toMatchObject([{ slug, feedback: vote.feedback }]);
  writeFileSync(arcadeCatalogPath, "broken");
  const totals = await summaries(api);
  expect(totals).not.toHaveProperty(slug);
  expect(totals.beltline).toHaveProperty("launches", 0);
});
