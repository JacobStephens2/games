import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sirv from "sirv";
import { preview } from "vite";
import { beltTileCenter } from "../../scripts/playwright-game-input.js";
import { listen } from "../../src/api/listen.ts";
import { createVoteServer } from "../../src/api/server.ts";
import { externalGames, newReleases, playable } from "../../src/games.ts";
import { assertNoBrowserErrors, expect, test } from "./browser.js";
import { mockVoteApi } from "./vote-api.js";

const registryOrder = [...playable, ...externalGames].map(game => game.title);
const playNow = page => page.getByRole("region", { name: "Play now" });
const titles = page => playNow(page).getByRole("heading", { level: 3 }).allTextContents();
const voteOn = (page, title) => page.getByRole("group", { name: `Vote on ${title}`, exact: true });
const thumbsUp = group => group.getByRole("button", { name: /^Thumbs up/ });
const thumbsDown = group => group.getByRole("button", { name: /^Thumbs down/ });
// Ranking tests reload immediately after voting. Keyboard activation leaves Preview fetches alone.
const voteActivation = hasTouch => control => hasTouch ? control.tap() : control.press("Enter");
const fontAbortedDuringNavigation = (url, error) => url.endsWith(".woff2") && error.endsWith("net::ERR_ABORTED");

function rankedTitles(first, last = []) {
  const moved = new Set([...first, ...last]);
  return [...first, ...registryOrder.filter(title => !moved.has(title)), ...last];
}

async function expectStaticCatalog(page) {
  await expect(playNow(page).locator(".game-link")).toHaveCount(registryOrder.length);
  expect(await titles(page)).toEqual(registryOrder);
  await expect(page.getByRole("group", { name: /^Vote on / })).toHaveCount(0);
}

const feedbackToken = "playwright-owner";
const liveTest = test.extend({
  liveOrigin: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), "games-playwright-votes-"));
    const api = createVoteServer({ databasePath: join(directory, "votes.sqlite"), feedbackToken });
    let app;
    try {
      const apiOrigin = await listen(api);
      app = await preview({ preview: { host: "127.0.0.1", port: 0, proxy: { "/api": apiOrigin } } });
      await use(app.resolvedUrls.local[0]);
    } finally {
      try {
        await app?.close();
      } finally {
        await new Promise((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
        await rm(directory, { recursive: true, force: true });
      }
    }
  },
});

async function openClave(page, activate, link = playNow(page).getByRole("link", { name: "Clave" })) {
  const url = "https://clave.dance/";
  await page.context().route(url, route => route.fulfill({ body: "Clave" }));
  const popup = page.waitForEvent("popup");
  await activate(link);
  const external = await popup;
  await expect(external).toHaveURL(url);
  await external.close();
}

async function withCatalogHost(run, handler = sirv("dist")) {
  const host = createServer(handler);
  await new Promise(resolve => host.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${host.address().port}/`);
  } finally {
    host.closeAllConnections();
    await new Promise(resolve => host.close(resolve));
  }
}

/** Plays Rift Blade to its Defeat scorecard, the quickest Run end-screen to reach on any device. */
async function loseRiftBlade(page, origin, hasTouch) {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
  await page.goto(origin + "rift-blade/?seed=starfall");
  if (hasTouch) await page.getByRole("button", { name: "Dash" }).tap();
  else await page.keyboard.press("Space");
  await page.clock.runFor(4000);
  const result = page.getByRole("dialog", { name: "Defeat" });
  await expect(result).toBeVisible();
  return result;
}

test("every Catalog card shows its Vote counts, and Play now ranks by Votes and launches beneath New", async ({ page, origin }) => {
  await mockVoteApi(page, {
    clave: { up: 7, down: 0 },
    // Net 6 twice: Rift Blade has more thumbs-up.
    beltline: { up: 6, down: 0, launches: 100 },
    "rift-blade": { up: 9, down: 3 },
    "wire-report": { up: 1, down: 1, launches: 1 },
    "ice-cut": { up: 0, down: 2, launches: 100 },
    "supply-line": { launches: 5 },
  });
  await page.goto(origin);
  await expect(page.getByRole("group", { name: /^Vote on / })).toHaveCount(registryOrder.length);
  for (const title of registryOrder) {
    await expect(thumbsUp(voteOn(page, title))).toBeVisible();
    await expect(thumbsDown(voteOn(page, title))).toBeVisible();
  }
  await expect(thumbsUp(voteOn(page, "Rift Blade"))).toHaveText("👍 9");
  await expect(thumbsDown(voteOn(page, "Rift Blade"))).toHaveText("👎 3");
  await expect(voteOn(page, "Rift Blade").getByText("0 launches")).toBeVisible();
  await expect(voteOn(page, "Wire Report").getByText("1 launch")).toBeVisible();
  await expect(voteOn(page, "Supply Line").getByText("5 launches")).toBeVisible();
  await expect(thumbsUp(voteOn(page, "Princess Rosie"))).toHaveText("👍 0");
  await expect(thumbsUp(voteOn(page, "Rift Blade"))).toHaveAttribute("aria-pressed", "false");

  expect(await titles(page)).toEqual(rankedTitles(
    ["Clave", "Rift Blade", "Beltline", "Wire Report", "Supply Line"], ["Ice Cut"],
  ));

  // New keeps its own order and its place above the ranked grid.
  const band = page.getByRole("region", { name: "New", exact: true });
  expect(await band.getByRole("heading", { level: 3 }).allTextContents())
    .toEqual(newReleases.map(game => game.title));
  // Signup and navigation belong to the section heading. No Vote controls belong to release shortcuts.
  await expect(band.getByRole("button", { name: "Get email updates" })).toBeVisible();
  await expect(band.getByRole("group", { name: /^Vote on/ })).toHaveCount(0);
  await expect(band.getByRole("list").getByRole("button")).toHaveCount(0);
  const { y, height } = await band.boundingBox();
  expect(y + height).toBeLessThanOrEqual((await playNow(page).boundingBox()).y);
});

test("each Catalog card activation reports one launch and follows the link", async ({ page, activate, hasTouch, expectedFailures }) => {
  await mockVoteApi(page);
  // Chromium can report an aborted response when the Catalog document unloads.
  // The server below verifies delivery for both same-tab launches. A launch can
  // also leave before the Catalog's web fonts finish, which aborts those fetches.
  expectedFailures.push("/api/launches/sunset-claim", "/api/launches/rift-blade", fontAbortedDuringNavigation);
  const serve = sirv("dist");
  const launches = [];
  await withCatalogHost(async origin => {
    const directVoteAnswer = page.waitForResponse(/\/api\/votes$/);
    await page.goto(origin + "rift-blade/");
    await (await directVoteAnswer).finished();
    await page.goto(origin);
    await expect(voteOn(page, "Sunset Claim")).toBeVisible();
    const thumb = thumbsUp(voteOn(page, "Sunset Claim"));
    if (hasTouch) await thumb.tap();
    else await thumb.press("Enter");
    await expect(voteOn(page, "Sunset Claim").getByRole("status")).toHaveText("Vote saved.");
    const release = page.getByRole("region", { name: "New", exact: true }).getByRole("link", { name: "Sunset Claim" });
    const sunsetVoteAnswer = page.waitForResponse(/\/api\/votes$/);
    if (hasTouch) await release.tap();
    else await release.press("Enter");
    await expect(page).toHaveURL(origin + "sunset-claim/");
    await (await sunsetVoteAnswer).finished();

    await page.goto(origin);
    await expect(voteOn(page, "Rift Blade")).toBeVisible();
    const riftVoteAnswer = page.waitForResponse(/\/api\/votes$/);
    await activate(playNow(page).getByRole("link", { name: "Rift Blade", exact: true }));
    await expect(page).toHaveURL(origin + "rift-blade/");
    await (await riftVoteAnswer).finished();

    await page.goto(origin);
    await expect(voteOn(page, "Clave")).toBeVisible();
    if (hasTouch) {
      await activate(playNow(page).getByRole("button", { name: "Preview Clave" }));
      const preview = page.getByRole("dialog", { name: "Clave Preview" });
      await expect(preview).toBeVisible();
      await openClave(page, activate, preview.getByRole("link", { name: "Play" }));
    } else {
      await openClave(page, activate);
    }
    await expect.poll(() => launches).toEqual([
      ["POST", "", "/api/launches/sunset-claim"],
      ["POST", "", "/api/launches/rift-blade"],
      ["POST", "", "/api/launches/clave"],
    ]);
  }, (request, response) => {
    // Let keepalive requests reach a server as the page navigates away.
    if (!request.url.startsWith("/api/launches/")) return serve(request, response);
    request.setEncoding("utf8");
    let body = "";
    request.on("data", chunk => { body += chunk; });
    request.on("end", () => {
      launches.push([request.method, body, request.url]);
      response.writeHead(204).end();
    });
  });
});

test("the Catalog launch test allows a canceled font request and reports a connection reset", async () => {
  const url = "http://127.0.0.1:3000/assets/jersey-10-latin-400-normal-test.woff2";
  const check = (errorText) => {
    const page = new EventEmitter();
    return assertNoBrowserErrors({ page, expectedFailures: [fontAbortedDuringNavigation] }, async () => {
      page.emit("requestfailed", { url: () => url, failure: () => ({ errorText }) });
    });
  };
  await check("net::ERR_ABORTED");
  await expect(check("net::ERR_CONNECTION_RESET")).rejects.toThrow("net::ERR_CONNECTION_RESET");
});

test("Catalog links still navigate when the Vote API drops after tallies load", async ({ page, origin, activate, dropVoteApi }) => {
  await mockVoteApi(page);
  await page.goto(origin);
  await expect(voteOn(page, "Clave")).toBeVisible();
  await dropVoteApi();

  const failed = page.waitForEvent("requestfailed", request => request.url().endsWith("/api/launches/clave"));
  await openClave(page, activate);
  await failed;

  await activate(playNow(page).getByRole("link", { name: "Rift Blade", exact: true }));
  await expect(page).toHaveURL(origin + "rift-blade/");
});

for (const [slug, title] of [["rift-blade", "Rift Blade"], ["order-ledger", "Order Ledger"], ["beltline", "Beltline"]]) {
  test(`a same-tab launch of ${title} records once even while the Catalog tally loads`, async ({ page, activate, expectedFailures }) => {
    // Leaving the Catalog deliberately interrupts its first GET.
    expectedFailures.push("/api/votes");
    const serve = sirv("dist");
    const firstTally = Promise.withResolvers();
    const launches = [];
    const endpoint = `/api/launches/${slug}`;
    const expected = slug === "rift-blade" ? ["/api/launches/clave", endpoint] : [endpoint];
    let first = true;
    await withCatalogHost(async origin => {
      await page.goto(origin);
      await firstTally.promise;
      const replies = expected.map(path => page.waitForResponse(response => response.url() === origin + path.slice(1)));
      if (slug === "rift-blade") await openClave(page, activate);
      await activate(playNow(page).getByRole("link", { name: title, exact: true }));
      await expect(page).toHaveURL(`${origin}${slug}/`);
      for (const reply of await Promise.all(replies)) {
        expect(reply.status()).toBe(204);
        expect(await reply.finished()).toBeNull();
      }
      expect([...launches].sort()).toEqual(expected);

      await page.reload();
      expect([...launches].sort()).toEqual(expected);
    }, (request, response) => {
      if (request.url === "/api/votes") {
        if (first) {
          first = false;
          firstTally.resolve();
          return;
        }
        response.setHeader("Content-Type", "application/json");
        return response.end(JSON.stringify({
          [slug]: { up: 0, down: 0, launches: 0 },
          clave: { up: 0, down: 0, launches: 0 },
        }));
      }
      if (request.method === "POST" && request.url.startsWith("/api/launches/")) {
        launches.push(request.url);
        return response.writeHead(204).end();
      }
      serve(request, response);
    });
  });
}

test("a thumb casts, flips and clears the player's Vote, and the next visit keeps and ranks it", async ({ page, origin, hasTouch }) => {
  const activate = voteActivation(hasTouch);
  const puts = await mockVoteApi(page, { "supply-line": { up: 1, down: 0 } });
  await page.goto(origin);
  const vote = voteOn(page, "Ice Cut");
  const status = vote.getByRole("status");
  const loaded = rankedTitles(["Supply Line"]);
  await expect(thumbsUp(vote)).toHaveText("👍 0");
  expect(await titles(page)).toEqual(loaded);
  // A screen reader announces a live region only if it is there before its first message.
  await expect(status).toHaveCount(1);
  await expect(status).toBeEmpty();

  await activate(thumbsUp(vote));
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(thumbsUp(vote)).toHaveText("👍 1");
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "false");
  await expect(status).toHaveText("Vote saved.");
  // The card stays under the pointer: the new rank shows on the next visit.
  expect(await titles(page)).toEqual(loaded);
  const order = page.getByRole("combobox", { name: "Order by" });
  await order.selectOption("az");
  await order.selectOption("votes");
  expect(await titles(page)).toEqual(loaded);
  await page.reload();
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(thumbsUp(vote)).toHaveText("👍 1");
  const tiedLeaders = registryOrder.filter(title => title === "Supply Line" || title === "Ice Cut");
  expect(await titles(page)).toEqual(rankedTitles(tiedLeaders));

  await activate(thumbsDown(vote));
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(thumbsDown(vote)).toHaveText("👎 1");
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "false");
  await expect(thumbsUp(vote)).toHaveText("👍 0");
  await expect(status).toHaveText("Vote saved.");
  await page.reload();
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "true");
  expect((await titles(page)).at(-1)).toBe("Ice Cut");

  await activate(thumbsDown(vote));
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "false");
  await expect(thumbsDown(vote)).toHaveText("👎 0");
  await expect(status).toHaveText("Vote cleared.");

  expect(puts.map(put => [put.slug, put.vote])).toEqual([["ice-cut", 1], ["ice-cut", -1], ["ice-cut", 0]]);
  // One anonymous identifier for this browser, in the form the Vote API accepts (README).
  expect(puts[0].voterId).toMatch(/^[0-9a-f]{32}$/);
  expect(new Set(puts.map(put => put.voterId)).size).toBe(1);
});

test("Feedback goes to the owner with an optional name and never shows on the Catalog", async ({ page, origin, activate }) => {
  const puts = await mockVoteApi(page);
  await page.goto(origin);
  const vote = voteOn(page, "Clave");
  const note = vote.getByRole("textbox", { name: "Feedback for the owner" });
  await activate(thumbsUp(vote));
  await expect(vote.getByRole("status")).toHaveText("Vote saved.");
  await expect(note).toBeHidden();

  const toggle = vote.getByRole("button", { name: "Feedback", exact: true });
  await activate(toggle);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(note).toBeFocused();
  await page.keyboard.insertText("x".repeat(600));
  await expect(note).toHaveValue("x".repeat(500));
  await activate(toggle);
  await expect(note).toBeHidden();
  await activate(toggle);

  await note.fill("The lead felt lost on turn two.");
  await vote.getByRole("textbox", { name: "Name (optional)" }).fill("Sam");
  await activate(vote.getByRole("button", { name: "Send Feedback" }));
  await expect(vote.getByRole("status")).toHaveText("Feedback sent to the owner.");
  await expect(note).toBeHidden();
  await expect(vote.getByRole("button", { name: "Feedback sent" })).toHaveAttribute("aria-expanded", "false");
  expect(puts.at(-1)).toMatchObject({ slug: "clave", vote: 1, feedback: "The lead felt lost on turn two.", authorName: "Sam" });
  await expect(page.locator("body")).not.toContainText("lead felt lost");

  await page.reload();
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  await activate(vote.getByRole("button", { name: "Feedback sent" }));
  await expect(note).toHaveValue("");
  await expect(page.locator("body")).not.toContainText("lead felt lost");
});

liveTest("Catalog Votes reorder Play now on reload and Unicode Feedback stays owner-private", async ({ page, liveOrigin, hasTouch }) => {
  const activate = voteActivation(hasTouch);
  await page.goto(liveOrigin);
  const vote = voteOn(page, "Ice Cut");
  const status = vote.getByRole("status");
  await expect(thumbsUp(vote)).toHaveText("👍 0");
  expect(await titles(page)).toEqual(registryOrder);

  await activate(thumbsDown(vote));
  await expect(status).toHaveText("Vote saved.");
  await page.reload();
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "true");
  expect((await titles(page)).at(-1)).toBe("Ice Cut");

  await activate(thumbsUp(vote));
  await expect(status).toHaveText("Vote saved.");
  await page.reload();
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  expect((await titles(page))[0]).toBe("Ice Cut");

  await activate(vote.getByRole("button", { name: "Feedback", exact: true }));
  const note = "🌴".repeat(500);
  await page.keyboard.insertText(note + "!");
  await expect(vote.getByRole("textbox", { name: "Feedback for the owner" })).toHaveValue(note);
  await vote.getByRole("textbox", { name: "Name (optional)" }).fill("Sam");
  await activate(vote.getByRole("button", { name: "Send Feedback" }));
  await expect(status).toHaveText("Feedback sent to the owner.");
  await activate(thumbsUp(vote));
  await expect(status).toHaveText("Vote cleared.");
  await page.reload();
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "false");
  await expect(vote.getByRole("button", { name: "Feedback sent" })).toBeVisible();
  expect(await titles(page)).toEqual(registryOrder);
  await expect(page.getByText(note, { exact: true })).toHaveCount(0);

  const anonymous = await page.request.get(liveOrigin + "api/feedback");
  expect(anonymous.status()).toBe(401);
  const owner = await page.request.get(liveOrigin + "api/feedback", {
    headers: { Authorization: `Bearer ${feedbackToken}` },
  });
  expect(owner.ok()).toBe(true);
  expect(await owner.json()).toMatchObject([{ slug: "ice-cut", vote: 0, feedback: note, authorName: "Sam" }]);
});

test("the keyboard keeps its place when Feedback is sent, and when sending fails", async ({ page, origin, dropVoteApi }) => {
  await mockVoteApi(page);
  await page.goto(origin);
  const vote = voteOn(page, "Clave");
  const send = vote.getByRole("button", { name: "Send Feedback" });
  async function writeNote() {
    await page.keyboard.press("Enter");
    await page.keyboard.type("Lovely art.");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(send).toBeFocused();
    await page.keyboard.press("Enter");
  }

  await vote.getByRole("button", { name: "Feedback", exact: true }).focus();
  await writeNote();
  await expect(vote.getByRole("status")).toHaveText("Feedback sent to the owner.");
  // The form closed under the focus, which returns to the button that opened it.
  await expect(vote.getByRole("button", { name: "Feedback sent" })).toBeFocused();

  await dropVoteApi();
  await writeNote();
  await expect(vote.getByRole("status")).toHaveText("Feedback not sent. Try again.");
  await expect(send).toBeFocused();
});

for (const [name, mocked] of [["ranks by net Votes", true], ["finds no Vote API", false]]) {
  test(`a card link focused while the Vote tallies load keeps focus when Play now ${name}`, async ({ page, origin }) => {
    if (mocked) await mockVoteApi(page, { clave: { up: 7, down: 0 } });
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(/\/api\/votes$/, async route => {
      await gate;
      await route.fallback();
    });
    const answered = page.waitForResponse(/\/api\/votes$/);
    await page.goto(origin);
    const link = playNow(page).getByRole("link", { name: "Ice Cut", exact: true });
    await link.focus();
    await expect(link).toBeFocused();
    release();
    await answered;
    if (mocked) await expect(voteOn(page, "Ice Cut")).toBeVisible();
    else await page.waitForTimeout(200);
    await expect(link).toBeFocused();
    expect((await titles(page))[0]).toBe(mocked ? "Clave" : registryOrder[0]);
  });
}

test("on a plain static host the Catalog follows links without recording launches or logging errors", async ({ page, context, activate }) => {
  // Neither Vite nor the Vote API: only the files in dist/, as on the web host before /api/ is proxied.
  await withCatalogHost(async address => {
    const launches = [];
    context.on("request", request => {
      if (request.method() === "POST") launches.push(request.url());
    });
    const answered = page.waitForResponse(/\/api\/votes$/);
    await page.goto(address);
    expect((await answered).status()).toBe(200);
    await expectStaticCatalog(page);
    await openClave(page, activate);
    const riftVoteAnswer = page.waitForResponse(/\/api\/votes$/);
    await activate(playNow(page).getByRole("link", { name: "Rift Blade", exact: true }));
    await expect(page).toHaveURL(address + "rift-blade/");
    await (await riftVoteAnswer).finished();
    expect(launches).toEqual([]);
  });
});

test("a static preview shows the Catalog and a Run end-screen without Vote controls or errors", async ({ page, origin, hasTouch }) => {
  const answered = page.waitForResponse(/\/api\/votes$/);
  await page.goto(origin);
  await answered;
  await expectStaticCatalog(page);
  await expect(page.getByRole("button", { name: /^(Thumbs (up|down)|(?:Send )?Feedback)/ })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);

  const result = await loseRiftBlade(page, origin, hasTouch);
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expect(result.getByRole("group", { name: /^Vote on / })).toHaveCount(0);
  await expect(result.getByRole("textbox")).toHaveCount(0);
});

test("a Vote and Feedback the Vote API cannot save are undone and say so, and the next visit is static", async ({ page, origin, activate, dropVoteApi }) => {
  await mockVoteApi(page, { clave: { up: 2, down: 0 } });
  await page.goto(origin);
  const vote = voteOn(page, "Clave");
  await expect(thumbsUp(vote)).toHaveText("👍 2");

  await dropVoteApi();
  await activate(thumbsUp(vote));
  await expect(vote.getByRole("status")).toHaveText("Vote not saved. Try again.");
  await expect(thumbsUp(vote)).toHaveText("👍 2");
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "false");

  await activate(vote.getByRole("button", { name: "Feedback", exact: true }));
  const note = vote.getByRole("textbox", { name: "Feedback for the owner" });
  await note.fill("Kept for another try.");
  await activate(vote.getByRole("button", { name: "Send Feedback" }));
  await expect(vote.getByRole("status")).toHaveText("Feedback not sent. Try again.");
  await expect(note).toHaveValue("Kept for another try.");

  await page.reload();
  await expectStaticCatalog(page);
});

test("a Run end-screen takes a Vote and typed Feedback beside the Share Card", async ({ page, origin, activate, hasTouch }) => {
  const puts = await mockVoteApi(page, { "rift-blade": { up: 4, down: 1 } });
  const result = await loseRiftBlade(page, origin, hasTouch);
  const vote = result.getByRole("group", { name: "Vote on Rift Blade" });
  await expect(thumbsUp(vote)).toHaveText("👍 4");
  await expect(vote).toBeInViewport({ ratio: 1 });
  const share = await result.getByRole("link", { name: "Share on WhatsApp" }).boundingBox();
  const replay = await result.getByRole("button", { name: "Replay" }).boundingBox();
  const { y, height } = await vote.boundingBox();
  expect(y).toBeGreaterThanOrEqual(share.y + share.height);
  expect(y + height).toBeLessThanOrEqual(replay.y);

  await activate(thumbsDown(vote));
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(thumbsDown(vote)).toHaveText("👎 2");
  await expect(vote.getByRole("status")).toHaveText("Vote saved.");

  // Rift Blade binds W, A, S, D and Space: in the Feedback box they are only text.
  await activate(vote.getByRole("button", { name: "Feedback", exact: true }));
  const note = vote.getByRole("textbox", { name: "Feedback for the owner" });
  await note.pressSequentially("Dash was a draw 2 1");
  await expect(note).toHaveValue("Dash was a draw 2 1");
  await activate(vote.getByRole("button", { name: "Send Feedback" }));
  await expect(vote.getByRole("status")).toHaveText("Feedback sent to the owner.");
  expect(puts.map(({ slug, vote, feedback, authorName }) => ({ slug, vote, feedback, authorName }))).toEqual([
    { slug: "rift-blade", vote: -1 },
    { slug: "rift-blade", vote: -1, feedback: "Dash was a draw 2 1", authorName: "" },
  ]);
  await expect(result).toBeVisible();

  // The Vote belongs to the game, not the Run: it is still there after a Replay.
  await activate(result.getByRole("button", { name: "Replay" }));
  await expect(result).toBeHidden();
  if (hasTouch) await page.getByRole("button", { name: "Dash" }).tap();
  else await page.keyboard.press("Space");
  await page.clock.runFor(4000);
  await expect(thumbsDown(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(result.getByRole("group", { name: /^Vote on / })).toHaveCount(1);
});

liveTest("Order Ledger takes a Vote beside the Share Card on a finished Run", async ({ page, liveOrigin, activate }) => {
  await page.goto(liveOrigin + "order-ledger/?seed=ledger-demo");
  const harvest = page.getByRole("button", { name: "Harvest now" });
  const vote = voteOn(page, "Order Ledger");
  await expect(vote).toBeHidden();
  await activate(harvest);
  const result = page.getByRole("region", { name: "Quota missed" });
  await expect(result.getByRole("button", { name: "Copy Share Card" })).toBeVisible();
  await expect(result.getByRole("group", { name: "Vote on Order Ledger" })).toBeVisible();
  await activate(thumbsUp(vote));
  await expect(vote.getByRole("status")).toHaveText("Vote saved.");
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  await activate(result.getByRole("button", { name: "Replay", exact: true }));
  await expect(vote).toBeHidden();
  await activate(harvest);
  await expect(thumbsUp(vote)).toHaveAttribute("aria-pressed", "true");
  await expect(vote).toHaveCount(1);
});

// Order Ledger uses an inline result. Deep Vein's result is in the pause menu behind pointer lock.
const dialogResults = playable.filter(game => !["order-ledger", "deep-vein"].includes(game.slug));

for (const { slug, title, profile } of dialogResults) {
  test(`${title}'s own button styles stay off its Vote controls under the pointer and after a tap`, async ({ page, origin, activate, hasTouch }) => {
    test.skip(hasTouch && profile === "Laptop + Mouse", profile);
    await mockVoteApi(page);
    if (slug === "beltline") {
      // Beltline mounts Vote controls when a real Run ends.
      await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
      await page.clock.pauseAt(new Date("2026-01-01T00:00:01Z"));
      await page.goto(`${origin}beltline/?seed=first+snow`);
      await page.keyboard.press("2");
      await page.mouse.click(...beltTileCenter(6, 10));
      await page.keyboard.press("Space");
      await page.clock.runFor(80_000);
      await expect(page.getByRole("dialog", { name: "Out of time" })).toBeVisible();
    } else {
      await page.goto(`${origin}${slug}/`);
      await page.evaluate(() => document.querySelector(".vote").closest("dialog").showModal());
    }
    const vote = voteOn(page, title);
    const up = thumbsUp(vote);
    await expect(up).toBeVisible();
    const look = control => control.evaluate(element => {
      const { color, borderColor, boxShadow, backgroundColor } = getComputedStyle(element);
      return { color, borderColor, boxShadow, backgroundColor };
    });
    const resting = await look(up);

    // Cast, then clear. The pointer, or a phone's last tap, is still on the thumb.
    await activate(up);
    await expect(vote.getByRole("status")).toHaveText("Vote saved.");
    await activate(up);
    await expect(vote.getByRole("status")).toHaveText("Vote cleared.");
    await expect(up).toHaveAttribute("aria-pressed", "false");
    const cleared = await look(up);
    if (hasTouch) {
      // A tapped button keeps :hover, so a cleared thumb must look like one never pressed.
      expect(cleared).toEqual(resting);
      return;
    }
    // Under a mouse only the fill deepens: the count keeps its colour, so it stays readable.
    expect({ ...cleared, backgroundColor: resting.backgroundColor }).toEqual(resting);
    expect(cleared.backgroundColor).not.toBe(resting.backgroundColor);
    const note = vote.getByRole("button", { name: "Feedback", exact: true });
    const restingNote = await look(note);
    await note.hover();
    expect(await look(note)).toEqual({ ...restingNote, backgroundColor: cleared.backgroundColor });
  });
}
