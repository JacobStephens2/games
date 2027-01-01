import { test, expect } from "./browser.js";
import { createVoteServer } from "../../src/api/server.ts";
import { listen } from "../../src/api/listen.ts";
import { playable } from "../../src/games.ts";

test("a finished Harvest can post a public name and rank, visible from a second browser", async ({
  page, browser, origin, activate,
}) => {
  const api = createVoteServer({ databasePath: ":memory:" });
  const server = await listen(api);
  const visitor = await browser.newPage();
  try {
    for (const tab of [page, visitor]) {
      await tab.route("**/api/leaderboards**", async route => {
        const url = new URL(route.request().url());
        await route.fulfill({ response: await route.fetch({ url: server + url.pathname + url.search }) });
      });
    }
    await page.goto(origin + "order-ledger/?seed=ledger-demo");
    await activate(page.getByRole("button", { name: "Harvest now" }));
    const name = page.getByRole("textbox", { name: "Public display name" });
    await expect(name).toBeVisible();
    await name.fill("Maple Fox");
    await activate(page.getByRole("button", { name: "Post score" }));
    await expect(page.getByText("Posted as Maple Fox · Rank #1")).toBeVisible();
    await expect(page.locator(".leaderboard li.my-run")).toContainText("Maple Fox");
    await visitor.goto(origin);
    await expect(visitor.locator("#playable .leaderboard")).toHaveCount(playable.length);
    const board = visitor.locator("#playable > li").filter({ has: visitor.locator("#order-ledger") }).locator(".leaderboard");
    await board.locator("summary").click();
    await expect(board.locator("bdi")).toHaveText("Maple Fox");
    await board.locator("select").selectOption("remix");
    await expect(board).toContainText("No scores yet");
  } finally {
    await visitor.close();
    await api[Symbol.asyncDispose]();
  }
});

test("an interrupted score submission keeps the player's name and retries the same run", async ({ page, origin, activate, expectedFailures }) => {
  expectedFailures.push("/api/leaderboards/");
  const attempts = [];
  await page.route("**/api/leaderboards", route => route.fulfill({ json: { games: ["order-ledger"] } }));
  await page.route("**/api/leaderboards/**", async route => {
    const body = route.request().postDataJSON();
    attempts.push(body);
    if (attempts.length === 1) return route.abort();
    return route.fulfill({ json: { top: [{ name: body.name, score: body.score, won: body.won }], rank: 1 } });
  });
  await page.goto(origin + "order-ledger/?seed=remix:ledger-demo");
  await activate(page.getByRole("button", { name: "Harvest now" }));
  await expect(page.locator(".leaderboard")).toContainText("Remix leaderboard");
  const field = page.getByPlaceholder("Public nickname");
  await field.fill("Lark");
  await field.press("Enter");
  await expect(page.locator(".leaderboard")).toContainText("Try again");
  await expect(field).toHaveValue("Lark");
  await activate(page.getByRole("button", { name: "Post score" }));
  await expect(page.locator(".leaderboard li")).toContainText("Lark");
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toEqual(attempts[1]);
});
