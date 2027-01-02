import { createServer, preview } from "vite";
import { externalGames, newReleases, playable } from "../../src/games.ts";
import { expect, expectFreshSeed, test } from "./browser.js";
import { mockVoteApi } from "./vote-api.js";

const playNowCount = playable.length + externalGames.length;
const deepVein = playable.find(game => game.slug === "deep-vein");
const beltline = playable.find(game => game.slug === "beltline");

let server;
let origin;

test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

test.afterAll(async () => server?.close());

test("Remix rules, the seed and a way back to the original fit every phone game", async ({ page, hasTouch, activate }) => {
  test.skip(!hasTouch, "Touch layout");
  for (const { slug } of playable.filter(game => game.profile === "Either")) {
    await page.goto(`${origin}${slug}/?seed=remix:learn`);
    const button = page.getByRole("button", { name: "Remix rules" });
    await expect(button).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const hud = page.locator(".run-hud");
    expect(await hud.evaluate(el => el.scrollWidth <= el.clientWidth), slug).toBe(true);
    await expect(hud.getByRole("button", { name: "New Seed" })).toBeInViewport({ ratio: 1 });
    await activate(button);
    await expect(page.getByRole("status", { name: "Seed" })).toHaveText("remix:learn");
    await expect(page.getByRole("link", { name: "Play original" })).toHaveAttribute("href", `/${slug}/`);
  }
});

test("Round 1 URLs load in dev and preview, with bare links redirecting and preserving the Seed", async ({ request }) => {
  const roundOneSlugs = ["sunset-claim", "supply-line", "ice-cut", "order-ledger"];
  const dev = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await dev.listen();
    for (const slug of roundOneSlugs) {
      const game = playable.find(game => game.slug === slug);
      expect(game, `${slug} is registered as a Genre Slice`).toBeDefined();
      for (const base of [dev.resolvedUrls.local[0], origin]) {
        const response = await request.get(`${base}${slug}?seed=first+snow`, { maxRedirects: 0 });
        expect(response.status()).toBe(301);
        const location = response.headers().location;
        expect(location).toBe(`/${slug}/?seed=first+snow`);

        const landing = await request.get(new URL(location, base).href, { maxRedirects: 0 });
        expect(landing.status()).toBe(200);
        expect(await landing.text()).toContain(`<title>${game.title}</title>`);
      }
    }
  } finally {
    await dev.close();
  }
});

test("the built Catalog lists playable Genre Slices and External Games with covers, and shows Input Profiles and hooks for Genre Slices", async ({ page, viewport, hasTouch }) => {
  const response = await page.goto(origin);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(hasTouch);

  const grid = page.getByRole("region", { name: "Play now" });
  await expect(grid.locator(".game-link")).toHaveCount(playNowCount);
  const compatible = playable.filter(game => !hasTouch || game.profile !== "Laptop + Mouse");
  await expect(grid.getByRole("link", { name: /^Play remix of / })).toHaveCount(compatible.length);
  for (const card of await grid.locator(".game-link").all()) await expect(card.locator(".card-cover .art")).toBeVisible();
  for (const { title, profile } of playable) {
    const game = grid.getByRole("link", { name: title, exact: true });
    await expect(game.locator(".genre")).toBeVisible();
    const chipCount = await game.locator(".tech .tech-chip").count();
    expect(chipCount).toBeGreaterThanOrEqual(1);
    expect(chipCount).toBeLessThanOrEqual(3);
    await expect(game.locator(".tech .tech-chip").first()).toBeVisible();
    await expect(game.getByText(profile, { exact: true })).toBeVisible();
    await expect(game).toHaveAccessibleDescription(/^.+ .+\. Published .+ Built with .+ (Laptop \+ Mouse|Phone|Either)$/);
  }
});

test("small phones and tablets keep the full cover and card actions in view", async ({ page, hasTouch }) => {
  const width = hasTouch ? 320 : 768;
  await page.setViewportSize({ width, height: 900 });
  await mockVoteApi(page, { "copper-vale": { up: 1 } });
  await page.goto(origin);
  const votes = page.getByRole("group", { name: "Vote on Copper Vale" });
  await expect(votes).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  const cover = await page.getByRole("region", { name: "Play now" })
    .getByRole("link", { name: "Copper Vale", exact: true }).locator(".card-cover").boundingBox();
  expect(cover.width / cover.height).toBeCloseTo(2);
  const feedback = await votes.getByRole("button", { name: "Feedback" }).boundingBox();
  const up = await votes.getByRole("button", { name: /^Thumbs up/ }).boundingBox();
  expect(feedback.y).toBe(up.y);
  for (const button of await page.getByRole("region", { name: "New", exact: true }).getByRole("button").all()) {
    const target = await button.boundingBox();
    expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  }
});

test("Play now cards show publication and later update dates as calendar days", async ({ page }) => {
  await page.goto(origin);
  const grid = page.getByRole("region", { name: "Play now" });
  const sunset = grid.getByRole("link", { name: "Sunset Claim", exact: true });
  await expect(sunset.getByText("Published Dec 13, 2026")).toBeVisible();
  const wire = grid.getByRole("link", { name: "Wire Report", exact: true });
  await expect(wire.getByText("Published Nov 15, 2026")).toBeVisible();
  for (const { title, published, updated } of [...playable, ...externalGames]) {
    const card = grid.getByRole("link", { name: title, exact: true });
    const dates = card.locator("time");
    await expect(dates).toHaveCount(updated ? 2 : 1);
    await expect(dates.first()).toHaveAttribute("datetime", published);
    if (updated) {
      await expect(card.getByText(/^Updated /)).toBeVisible();
      await expect(dates.last()).toHaveAttribute("datetime", updated);
    }
  }
});

test("a delayed update reorders existing cards and keeps focus in a Feedback draft", async ({ page, activate }) => {
  await mockVoteApi(page);
  let releaseDates;
  const ready = new Promise(resolve => { releaseDates = resolve; });
  await page.route("**/catalog-data/game-updates.json", async route => {
    await ready;
    await route.fulfill({ json: {
      codex: "2099-12-31",
      "the-public-city": "2026-12-16",
      thereish: "2027-02-30",
    } });
  });
  try {
    await page.goto(origin);
    const grid = page.getByRole("region", { name: "Play now" });
    const codex = grid.getByRole("link", { name: "Codex: Card-Time Strategy", exact: true });
    await expect(codex.locator("time").last()).toHaveAttribute("datetime", "2026-12-19");
    await page.getByRole("combobox", { name: "Order by" }).selectOption("updated");
    const vote = grid.getByRole("group", { name: "Vote on Codex: Card-Time Strategy" });
    await activate(vote.getByRole("button", { name: "Feedback", exact: true }));
    const draft = vote.getByRole("textbox", { name: "Feedback for the owner" });
    await draft.fill("More cards please");
    await expect(draft).toBeFocused();
    releaseDates();
    await expect(grid.getByRole("heading", { level: 3 }).first()).toHaveText("Codex: Card-Time Strategy");
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue("More cards please");
    await expect(codex.locator("time").last()).toHaveAttribute("datetime", "2099-12-31");
    await expect(grid.getByRole("link", { name: "The Public City", exact: true })
      .locator("time").last()).toHaveAttribute("datetime", "2026-12-21");
    await expect(grid.getByRole("link", { name: "Thereish", exact: true })
      .locator("time").last()).toHaveAttribute("datetime", "2026-12-10");
  } finally {
    releaseDates();
  }
});

test("Order by sorts search results by publication date and can restore Vote order", async ({ page }) => {
  await mockVoteApi(page, { "wire-report": { up: 3 }, "copper-vale": { up: 2 } });
  await page.goto(origin);
  await expect(page.getByRole("group", { name: "Vote on Wire Report" })).toBeVisible();
  const order = page.getByRole("combobox", { name: "Order by" });
  const titles = page.getByRole("heading", { level: 3 });
  await page.getByRole("searchbox").fill("Three.js");
  await expect(titles).toHaveText(["Wire Report", "Copper Vale", "Deep Vein", "Practical Range"]);
  await order.selectOption({ label: "Most recently published" });
  await expect(titles).toHaveText(["Copper Vale", "Deep Vein", "Wire Report", "Practical Range"]);
  await order.selectOption({ label: "Oldest published" });
  await expect(titles).toHaveText(["Practical Range", "Wire Report", "Deep Vein", "Copper Vale"]);
  await order.selectOption({ label: "Top voted" });
  await expect(titles).toHaveText(["Wire Report", "Copper Vale", "Deep Vein", "Practical Range"]);
});

test("launch, click and load orders show the selected count and put unknown loads last", async ({ page }) => {
  await mockVoteApi(page, {
    "wire-report": { launches: 7, clicks: 7 },
    "copper-vale": { launches: 9, clicks: 3, loads: 6 },
    "deep-vein": { launches: 10, clicks: 10, loads: 0 },
    "practical-range": { launches: 7, clicks: 6, loads: 1 },
  });
  await page.goto(origin);
  const order = page.getByRole("combobox", { name: "Order by" });
  const titles = page.getByRole("heading", { level: 3 });
  await page.getByRole("searchbox").fill("Three.js");
  await order.selectOption({ label: "Most launches" });
  await expect(titles).toHaveText(["Deep Vein", "Copper Vale", "Practical Range", "Wire Report"]);
  await order.selectOption({ label: "Most catalog clicks" });
  await expect(titles).toHaveText(["Deep Vein", "Wire Report", "Practical Range", "Copper Vale"]);
  await expect(page.getByText("3 clicks", { exact: true })).toBeVisible();
  await order.selectOption({ label: "Most page loads" });
  await expect(titles).toHaveText(["Copper Vale", "Practical Range", "Deep Vein", "Wire Report"]);
  await expect(page.locator("#playable li:visible .launches")).toHaveText(["6 loads", "1 load", "0 loads", "No data"]);
  await order.selectOption("az");
  await expect(page.getByText("9 launches", { exact: true })).toBeVisible();
});

test("update order uses the last date on each card and survives clearing a search", async ({ page, activate }) => {
  await page.goto(origin);
  const order = page.getByRole("combobox", { name: "Order by" });
  const cards = page.getByRole("region", { name: "Play now" }).getByRole("listitem");
  const dates = () => cards.evaluateAll(items => items.map(card => Array.from(card.querySelectorAll("time")).at(-1).dateTime));
  await page.getByRole("searchbox").fill("phaser");
  await order.selectOption({ label: "Most recently updated" });
  await activate(page.getByRole("button", { name: "Clear search" }));
  await expect(cards).toHaveCount(playNowCount);
  await expect(page.getByRole("region", { name: "New", exact: true })).toBeHidden();
  const recent = await dates();
  expect(recent).toEqual([...recent].sort().reverse());
  await order.selectOption({ label: "Least recently updated" });
  expect(await dates()).toEqual([...recent].reverse());
  await order.selectOption({ label: "Top voted" });
  await expect(page.getByRole("region", { name: "New", exact: true })).toBeVisible();
});

test("a late Vote ranking respects the chosen title order", async ({ page }) => {
  await mockVoteApi(page, { "deep-vein": { up: 3 } });
  const tally = Promise.withResolvers();
  await page.route("**/api/votes", async route => {
    await tally.promise;
    await route.fallback();
  });
  await page.goto(origin);
  const order = page.getByRole("combobox", { name: "Order by" });
  const titles = page.getByRole("heading", { level: 3 });
  await order.selectOption({ label: "Title A–Z" });
  await page.getByRole("searchbox").fill("three.js");
  tally.resolve();
  await expect(page.getByRole("group", { name: "Vote on Deep Vein" })).toBeVisible();
  await expect(titles).toHaveText(["Copper Vale", "Deep Vein", "Practical Range", "Wire Report"]);
  await order.selectOption({ label: "Title Z–A" });
  await expect(titles).toHaveText(["Wire Report", "Practical Range", "Deep Vein", "Copper Vale"]);
  await order.selectOption({ label: "Top voted" });
  await expect(titles.first()).toHaveText("Deep Vein");
});

test("typing immediately after the Catalog loads searches titles, Genres and technologies", async ({ page }) => {
  await page.goto(origin);
  const search = page.getByRole("searchbox", { name: "Search games" });
  const playNow = page.getByRole("heading", { name: /Play now/i });
  const titles = page.getByRole("heading", { level: 3 });
  await expect(search).toBeFocused();
  await expect(playNow.getByText(String(playNowCount), { exact: true })).toBeVisible();
  await page.keyboard.type("  THREEjs  ");
  await expect(titles).toHaveText(["Deep Vein", "Copper Vale", "Practical Range", "Wire Report"]);
  await expect(playNow).toContainText(`4 of ${playNowCount}`);
  await search.fill("three.js real time strategy");
  await expect(titles).toHaveText(["Copper Vale", "Wire Report"]);
  await search.fill("wire");
  await expect(titles).toHaveText(["Wire Report"]);
  await expect(playNow).toContainText(`1 of ${playNowCount}`);
});

test("clearing an empty Catalog search restores all games and returns focus to search", async ({ page, activate }) => {
  await page.goto(origin);
  const search = page.getByRole("searchbox");
  await search.fill("Three.js Ice Cut");
  await expect(page.getByRole("heading", { level: 3 })).toHaveCount(0);
  await expect(page.getByRole("search").getByText("No games found")).toBeVisible();
  await activate(page.getByRole("button", { name: "Clear search" }));
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await expect(page.getByRole("region", { name: "New", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Play now/i })).toHaveText(`Play now ${playNowCount}`);
  await expect(page.getByRole("region", { name: "Play now" }).getByRole("listitem")).toHaveCount(playNowCount);
});

test("the card opens the original and its Remix link explains the variation", async ({ page, hasTouch, activate }) => {
  // Returning to the Catalog can abort Ice Cut's Vote load even after lives appear.
  async function openIceCut(link, url, lives) {
    await Promise.all([
      page.waitForEvent("requestfinished", request => request.url() === origin + "api/votes"),
      activate(link),
    ]);
    await expect(page).toHaveURL(url);
    await expect(page.locator("#lives")).toHaveText(lives);
  }

  await page.goto(origin, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: /Daily pick/i })).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveAccessibleName("Order by");
  const card = page.getByRole("region", { name: "Play now" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Ice Cut" }) });
  const remix = card.getByRole("link", { name: "Play remix of Ice Cut" });
  await expect(remix).toHaveAccessibleDescription(/Feeding Frenzy.*Start with two lives/);
  await expect(remix).toHaveAttribute("href", /^\/ice-cut\/\?seed=remix:/);
  const tip = card.getByRole("tooltip");
  await expect(tip).toBeHidden();
  if (!hasTouch) {
    await remix.hover();
    await expect(tip).toContainText("Feeding Frenzy");
    await expect(tip).toContainText("Start with two lives");
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await card.locator(".hook").hover();
    await remix.hover();
    await expect(tip).toBeVisible();
    await card.locator(".hook").hover();
    await expect(tip).toBeHidden();
  }
  await openIceCut(card.locator(".hook"), origin + "ice-cut/", "3");
  if (hasTouch) {
    await page.goto(origin, { waitUntil: "networkidle" });
    await card.getByRole("button", { name: "Preview Ice Cut" }).tap();
    const playRemix = page.getByRole("dialog").getByRole("link", { name: "Play remix" });
    await openIceCut(playRemix, /ice-cut\/\?seed=remix:/, "2");
  }
});

test("New and Play now share gameplay crops and illustrated covers", async ({ page }) => {
  await page.goto(origin);
  for (const section of ["#releases", "#playable"]) {
    const cover = page.locator(section + ' [data-game-slug="copper-vale"] .card-cover');
    const photo = cover.locator("img.art");
    await expect(photo).toHaveAttribute("src", "/previews/slices/copper-vale.webp");
    await expect(cover).toHaveCSS("overflow", "hidden");
    await expect(photo).not.toHaveCSS("transform", "none");
    await expect(page.locator(section + ' [data-game-slug="codex"] svg.art')).toBeVisible();
  }
});

test("each Catalog Preview loads on demand through hover, keyboard focus or touch", async ({ page, viewport, hasTouch }) => {
  const requests = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.endsWith(".webp")) requests.push(request.url());
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  // Only the selected gameplay covers may fetch WebP files before interaction.
  const sources = await page.locator("img.gameplay-cover").evaluateAll(images => images.map(img => img.src));
  expect(sources.length).toBeGreaterThan(0);
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter(url => !sources.includes(url))).toEqual([]);
  await expect(page.locator(".card-preview[src]")).toHaveCount(0);

  const cards = page.getByRole("region", { name: "Play now" }).getByRole("listitem");
  await expect(cards).toHaveCount(playNowCount);
  const dialog = page.getByRole("dialog");
  const expectScreenshot = async image => {
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(1280);
  };

  if (hasTouch) {
    for (const card of await cards.all()) {
      const game = card.locator(".game-link");
      const title = await game.getByRole("heading").textContent();
      const preview = card.getByRole("button", { name: `Preview ${title}`, exact: true });
      await expect(game.getByRole("button")).toHaveCount(0);
      await preview.tap();
      const { width, height } = await preview.boundingBox();
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      await expect(dialog).toHaveAccessibleName(`${title} Preview`);
      await expectScreenshot(dialog.getByRole("img", { name: `${title} gameplay` }));
      const remix = card.locator(".remix-link");
      const variation = dialog.getByRole("link", { name: "Play remix" });
      if (await remix.count()) {
        await expect(variation).toHaveAttribute("href", await remix.getAttribute("href"));
        await expect(dialog.locator("#preview-remix")).toContainText(await card.locator(".remix-tip strong").textContent());
      } else {
        await expect(variation).toBeHidden();
        await expect(dialog.locator("#preview-remix")).toBeHidden();
      }
      const play = dialog.getByRole("link", { name: /^(Play|Original)$/ });
      await expect(play).toHaveAttribute("href", await game.getAttribute("href"));
      if (await game.getAttribute("target") === "_blank") {
        await expect(play).toHaveAttribute("target", "_blank");
        await expect(play).toHaveAttribute("rel", "noopener");
      } else {
        await expect(play).not.toHaveAttribute("target", "_blank");
      }
      const close = dialog.getByRole("button", { name: "Close" });
      await expect(close).toBeFocused();
      if (title === "Sunset Claim") await page.keyboard.press("Escape");
      else await close.tap();
      await expect(dialog).toBeHidden();
      await expect(preview).toBeFocused();
    }
    expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBe(viewport.width);
    await expect(page).toHaveURL(origin);
  } else {
    for (const card of await cards.all()) {
      const image = card.locator(".card-preview");
      await card.hover();
      await expectScreenshot(image);
      await page.mouse.move(0, 0);
      await expect(image).toBeHidden();
    }
    // Navigate into the grid from the last New shortcut using an actual Tab press.
    await page.getByRole("region", { name: "New", exact: true }).getByRole("link").last().focus();
    for (const card of await cards.all()) {
      await page.keyboard.press("Tab");
      await expect(card.locator(".game-link")).toBeFocused();
      await expectScreenshot(card.locator(".card-preview"));
      if (await card.locator(".remix-link").count()) {
        await page.keyboard.press("Tab");
        await expect(card.locator(".remix-link")).toBeFocused();
        await expect(card.getByRole("tooltip")).toBeVisible();
      }
      const board = card.locator(".leaderboard summary:visible");
      if (await board.count()) {
        await page.keyboard.press("Tab");
        await expect(board).toBeFocused();
      }
    }
    await expect(cards.first().locator(".card-preview")).toBeHidden();
  }
  expect(new Set(requests).size).toBe(playNowCount);
});

test("hovering a New cover shows its gameplay Preview, like the Play now cards", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Touch has no hover; New covers keep their art.");
  await page.goto(origin);
  const covers = page.getByRole("region", { name: "New", exact: true }).getByRole("listitem");
  await expect(covers).toHaveCount(newReleases.length);
  for (const cover of await covers.all()) {
    const image = cover.locator(".card-preview");
    await expect(image).toBeHidden();
    await cover.hover();
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate(el => el.naturalWidth)).toBe(1280);
    await page.mouse.move(0, 0);
    await expect(image).toBeHidden();
  }
});

test("New is one row of releases above Play now", async ({ page, context, hasTouch }) => {
  await page.goto(origin);
  const row = page.getByRole("region", { name: "New", exact: true });
  const grid = page.getByRole("region", { name: "Play now" });
  await expect(row).toBeVisible();
  await expect(row.locator(".genre, .tech-chip")).toHaveCount(0);
  const band = await row.boundingBox();
  expect(band.y + band.height).toBeLessThanOrEqual((await grid.boundingBox()).y);
  const links = row.getByRole("link");
  await expect(links).toHaveCount(newReleases.length);
  await expect(links.getByRole("heading")).toHaveText(newReleases.map(game => game.title));
  const first = await links.first().boundingBox();
  for (const link of await links.all()) {
    expect((await link.boundingBox()).y).toBe(first.y);
    const title = await link.getByRole("heading").textContent();
    await expect(grid.getByRole("link", { name: title, exact: true })).toHaveAttribute("href", await link.getAttribute("href"));
  }
  const newestExternal = newReleases[0];
  if ("url" in newestExternal) {
    const newestLink = row.getByRole("link", { name: newestExternal.title, exact: true });
    await expect(newestLink).toHaveAttribute("target", "_blank");
    await expect(newestLink).toHaveAttribute("rel", "noopener");
    const destination = new URL(newestExternal.url).href;
    await context.route(destination, route => route.fulfill({ contentType: "text/html", body: newestExternal.title }));
    const opened = context.waitForEvent("page");
    await newestLink.click();
    const tab = await opened;
    await expect(tab).toHaveURL(destination);
    expect(await tab.evaluate(() => window.opener)).toBeNull();
    await tab.close();
  }
  const firstLocal = newReleases.find(game => !("url" in game));
  await openGame(page, "New", firstLocal, hasTouch);
});

test("New can be browsed a row at a time without skipping releases", async ({ page, activate }) => {
  await page.goto(origin);
  const row = page.getByRole("region", { name: "New", exact: true });
  const previous = row.getByRole("button", { name: "Previous releases" });
  const next = row.getByRole("button", { name: "Next releases" });
  const links = row.getByRole("link");
  await expect(previous).toBeDisabled();
  const visible = await links.evaluateAll(items => items.filter(item => item.getBoundingClientRect().right <= innerWidth).length);
  await activate(next);
  await expect(links.first()).not.toBeInViewport();
  await expect(links.nth(visible)).toBeInViewport({ ratio: 1 });
  await activate(previous);
  await expect(links.first()).toBeInViewport({ ratio: 1 });
  await expect(previous).toBeDisabled();
});

test("tabbing through New brings each highlighted game fully into view", async ({ page }) => {
  await page.goto(origin);
  const row = page.getByRole("region", { name: "New", exact: true });
  await expect(page.getByRole("searchbox")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Order by" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row.getByRole("button", { name: "Get email updates" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row.getByRole("button", { name: "Previous releases" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(row.getByRole("button", { name: "Next releases" })).toBeFocused();
  for (const link of await row.getByRole("link").all()) {
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
  }
});

test("Play now lists External Games after the Genre Slices and opens them in a new tab", async ({ page, context }) => {
  await page.goto(origin);
  // External Games are not set apart in a section of their own.
  await expect(page.getByRole("region", { name: "More Games" })).toHaveCount(0);
  const grid = page.getByRole("region", { name: "Play now" });
  const titles = await grid.getByRole("heading", { level: 3 }).allTextContents();
  expect(titles.slice(playable.length)).toEqual(externalGames.map(game => game.title));
  for (const { title, url: href } of externalGames) {
    const link = grid.getByRole("link", { name: title, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
    await expect(link).toHaveAccessibleDescription(/^.+ .+\. Published .+ Built with .+ (Laptop \+ Mouse|Phone|Either) .+new tab/i);
    await expect(link.getByText(new URL(href).host)).toBeVisible();
    await expect(link.locator(".card-cover .art")).toBeVisible();
    await expect(link.locator(".genre")).toBeVisible();
    const chipCount = await link.locator(".tech .tech-chip").count();
    expect(chipCount).toBeGreaterThanOrEqual(1);
    expect(chipCount).toBeLessThanOrEqual(4);
    await expect(link.locator(".tech .tech-chip").first()).toBeVisible();
  }
  const wireReport = grid.getByRole("link", { name: "Wire Report", exact: true });
  await expect(wireReport.locator(".genre")).toHaveText("Real-Time Strategy");
  await expect(wireReport.locator(".tech-chip")).toHaveText(["Three.js", "WebSockets"]);

  // Check real navigation without depending on the availability of the destination.
  await context.route("https://thereish.app/game", route => route.fulfill({ contentType: "text/html", body: "Thereish" }));
  const opened = context.waitForEvent("page");
  await grid.getByRole("link", { name: "Thereish" }).click();
  const tab = await opened;
  await expect(tab).toHaveURL("https://thereish.app/game");
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await tab.close();
  await expect(page).toHaveURL(origin);
});

test("the Catalog footer links to the author's sites in the same tab", async ({ page, context, hasTouch, activate }) => {
  await page.goto(origin);
  const grid = page.getByRole("region", { name: "Play now" });
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link")).toHaveCount(2);
  const gridBox = await grid.boundingBox();
  expect((await footer.boundingBox()).y).toBeGreaterThanOrEqual(gridBox.y + gridBox.height);

  const sites = [
    ["stephens.page", "https://stephens.page/"],
    ["jacobstephens.net", "https://jacobstephens.net/"],
  ];
  const lastGameControl = hasTouch ? grid.getByRole("button", { name: /^Preview / }).last() : grid.getByRole("link").last();
  await lastGameControl.focus();
  for (const [name, href] of sites) {
    const link = footer.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", href);
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport({ ratio: 1 });
    const { width, height } = await link.boundingBox();
    expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
  }

  for (const [name, href] of sites) {
    await context.route(href, route => route.fulfill({ contentType: "text/html", body: name }));
    await activate(footer.getByRole("link", { name, exact: true }));
    await expect(page).toHaveURL(href);
    await page.goBack();
  }
});

async function openGame(page, section, { title, slug }, hasTouch) {
  const game = page.getByRole("region", { name: section }).getByRole("link", { name: title, exact: true });
  await expect(game).toHaveAttribute("href", `/${slug}/`);
  if (hasTouch) await game.tap();
  else await game.press("Enter");
  await expect(page).toHaveURL(origin + slug + "/");
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

// Deep Vein and Beltline have their own launch and return tests below.
for (const game of playable.filter(game => game !== deepVein && game !== beltline)) {
  test(`${game.title} opens from Play now and returns to the Catalog`, async ({ page, hasTouch, activate }) => {
    await page.goto(origin);
    await openGame(page, "Play now", game, hasTouch);
    const hud = page.getByRole("group", { name: "Run controls" });
    if (hasTouch && game.profile === "Laptop + Mouse") {
      await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible();
      await expect(page.locator("canvas")).toBeHidden();
      await activate(page.getByRole("link", { name: "Back to Catalog", exact: true }));
    } else {
      await expect(hud.getByRole("status", { name: "Seed" })).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
      await expect(hud.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
      await activate(hud.getByRole("link", { name: "Back to Catalog", exact: true }));
    }
    await expect(page).toHaveURL(origin);
  });
}

test("Deep Vein launches from Play now and offers a one-tap return on touch devices", async ({ page, hasTouch, activate }) => {
  await page.goto(origin);
  await openGame(page, "Play now", deepVein, hasTouch);
  if (hasTouch) {
    await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
  } else {
    await expect(page.getByRole("button", { name: "Enter cavern" })).toBeVisible();
  }
  await activate(page.getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
});

test("Deep Vein mounts a seeded WebGL cavern and pauses cleanly on Esc and unlock", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  // Time flows normally for play, then the test freezes it to step through the re-lock cooldown.
  await page.clock.install();
  await page.goto(`${origin}deep-vein/?seed=quartz`);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText("quartz");
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate(el => Boolean(el.getContext("webgl2")))).toBe(true);

  const locked = () => page.evaluate(() => document.pointerLockElement === document.querySelector("canvas"));
  // Hold Shift+W through the click: keys pressed before Pointer Lock settles must still count.
  await page.keyboard.down("Shift");
  await page.keyboard.down("w");
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect.poll(locked).toBe(true);
  const stamina = page.getByRole("progressbar", { name: "Stamina" });
  // Software WebGL on a loaded runner can take several seconds to draw the first frames.
  await expect.poll(() => stamina.evaluate(el => el.value), { timeout: 15_000 }).toBeLessThan(180);
  await page.keyboard.up("w");
  await page.keyboard.up("Shift");
  await page.keyboard.press("f");
  await expect(page.getByText(/Flare · \d/)).toBeVisible();
  await page.mouse.click(640, 400);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("23");
  await page.keyboard.press("r");
  await expect(page.getByText("Reloading")).toBeVisible();

  // Freeze time so a slow host cannot run out the 1.5 s re-lock cooldown before the checks below.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
  await page.keyboard.press("Escape");
  await expect.poll(locked).toBe(false);
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toBeDisabled();
  await expect(page.getByText("Mouse released. Please wait a moment…")).toBeVisible();
  const slider = page.getByRole("slider", { name: "Mouse sensitivity" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("105");
  await page.clock.runFor(1400);
  await expect(resume).toBeDisabled();
  await page.clock.runFor(200);
  await expect(resume).toBeEnabled();
  await page.clock.resume();
  await resume.click();
  await expect.poll(locked).toBe(true);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  await page.evaluate(() => document.exitPointerLock());
  await expect(resume).toBeVisible();
  await expect(slider).toHaveValue("105");
});

test("Deep Vein mines with E and turns with mouse look", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  test.setTimeout(60000);
  const marker = () => page.locator("#position").getAttribute("transform");
  const rotation = transform => Number(/rotate\((-?[\d.]+)\)/.exec(transform)[1]);
  await page.goto(`${origin}deep-vein/?seed=seed-30`);
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement === document.querySelector("canvas"))).toBe(true);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");

  // Core Veins sit in outer chambers, so steer by the map: read the player
  // and vein markers, then hold the WASD keys that close the gap. Key
  // commands are slow enough that one blind diagonal would drift off line.
  const point = transform => transform.match(/-?[\d.]+/g).slice(0, 2).map(Number);
  const veins = await page.locator("#markers path").evaluateAll(nodes =>
    nodes.map(node => node.getAttribute("transform")));
  const [tx, tz] = veins.map(point).sort((a, b) =>
    Math.hypot(a[0], a[1] - 5) - Math.hypot(b[0], b[1] - 5))[0];
  const held = new Set();
  const steer = async (want) => {
    for (const key of ["w", "a", "s", "d"]) {
      if (want.has(key) === held.has(key)) continue;
      if (want.has(key)) { await page.keyboard.down(key); held.add(key); }
      else { await page.keyboard.up(key); held.delete(key); }
    }
  };
  // Mining in range is the arrival signal. Frame-capped slow runs advance
  // fewer ticks per iteration, so the cap is only a backstop.
  for (let i = 0; i < 160; i++) {
    if (await page.locator("#mining").isVisible()) break;
    const [x, z] = point(await marker());
    const want = new Set();
    if (tz - z < -0.25) want.add("w");
    if (tz - z > 0.25) want.add("s");
    if (tx - x < -0.25) want.add("a");
    if (tx - x > 0.25) want.add("d");
    await steer(want);
    await page.waitForTimeout(200);
  }
  // Stop before mining: a still-held diagonal slides around the Core Vein's
  // collider and out of mining range before the 120 ticks finish, so slow
  // steering loops left the count at 0 / 4 while axial arrivals wedged.
  await steer(new Set());
  await expect(page.locator("#mining")).toBeVisible({ timeout: 15000 });
  await page.keyboard.down("e");
  await expect(page.locator("#count")).toHaveText("1 / 4", { timeout: 15000 });
  await page.keyboard.up("e");

  await page.mouse.move(640, 400);
  const before = rotation(await marker());
  await page.mouse.move(900, 400, { steps: 10 });
  await expect.poll(async () => Math.abs(rotation(await marker()) - before)).toBeGreaterThan(5);
});

test("Deep Vein retries standard Pointer Lock and recovers a lost WebGL context", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const original = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (options) {
      if (options?.unadjustedMovement) {
        setTimeout(() => document.dispatchEvent(new Event("pointerlockerror")), 0);
        return Promise.reject(new DOMException("Raw movement unavailable", "NotSupportedError"));
      }
      return original.call(this);
    };
  });
  await page.goto(`${origin}deep-vein/?seed=geode`);
  await page.getByRole("button", { name: "Enter cavern" }).click();
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  const extension = await page.locator("canvas").evaluateHandle(canvas =>
    canvas.getContext("webgl2").getExtension("WEBGL_lose_context"));
  await extension.evaluate(ext => ext.loseContext());
  await expect(page.getByText(/Graphics interrupted/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.pointerLockElement)).toBeNull();
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toBeDisabled();
  await extension.evaluate(ext => ext.restoreContext());
  await resume.click();
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("24");
  await page.mouse.click(640, 400);
  await expect(page.getByRole("status", { name: "Ammo" })).toHaveText("23");
});

test("WebGL loss while loading the renderer can recover", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const gl = get.call(this, kind, ...args);
      if (kind === "webgl2" && gl) {
        HTMLCanvasElement.prototype.getContext = get;
        const ext = gl.getExtension("WEBGL_lose_context");
        window.lost = new Promise(resolve => {
          this.addEventListener("webglcontextlost", event => {
            setTimeout(() => {
              window.recoverable = event.defaultPrevented;
              if (event.defaultPrevented) ext.restoreContext();
              resolve();
            }, 0);
          }, { once: true });
        });
        setTimeout(() => ext.loseContext(), 0);
      }
      return gl;
    };
  });
  await page.route("**/assets/view-*.js", async route => {
    await page.evaluate(() => window.lost);
    await route.continue();
  });
  await page.goto(origin + "deep-vein/?seed=geode");
  await expect.poll(() => page.evaluate(() => window.recoverable)).toBe(true);
  await expect(page.getByRole("button", { name: "Enter cavern" })).toBeEnabled();
});

test("Deep Vein cancels context loss during boot", async ({ page, hasTouch }) => {
  test.skip(hasTouch, "Laptop + Mouse");
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const gl = get.call(this, type, ...args);
      if (type === "webgl2" && gl && !window.initialLoss) {
        window.initialLoss = new Promise(resolve => {
          queueMicrotask(() => {
            const lost = new Event("webglcontextlost", { cancelable: true });
            this.dispatchEvent(lost);
            resolve(lost.defaultPrevented);
          });
        });
      }
      return gl;
    };
  });
  await page.goto(`${origin}deep-vein/?seed=quartz`);
  expect(await page.evaluate(() => window.initialLoss)).toBe(true);
});

test("Beltline opens from the Catalog and its HUD returns there", async ({ page, hasTouch, activate }) => {
  await page.goto(origin);
  await openGame(page, "Play now", beltline, hasTouch);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  // Laptop + Mouse: a touch-only phone gets a notice in place of the factory.
  await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible({ visible: hasTouch });
  await expect(page.getByRole("toolbar", { name: "Buildings" })).toBeVisible({ visible: !hasTouch });
  if (hasTouch) {
    const back = page.locator(".laptop-notice").getByRole("link", { name: "Back to Catalog" });
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await activate(page.getByRole("group", { name: "Run controls" }).getByRole("link", { name: "Back to Catalog" }));
  await expect(page).toHaveURL(origin);
});

test("the Catalog hides Coming soon once every Genre Slice is live", async ({ page }) => {
  await page.goto(origin);
  await expect(page.getByRole("heading", { name: "Coming soon" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Play now" })).toBeVisible();
});

test("the Rift Blade HUD shows the Seed, remembers mute and returns to the Catalog", async ({ page, activate }) => {
  await page.goto(`${origin}rift-blade/?seed=first+snow%2B%E2%9D%84`);
  const hud = page.getByRole("group", { name: "Run controls" });
  const seed = hud.getByRole("status", { name: "Seed" });
  await expect(seed).toBeVisible();
  await expect(seed).toHaveText("first snow+❄");

  const mute = hud.getByRole("button", { name: "Mute", exact: true });
  const unmute = hud.getByRole("button", { name: "Unmute" });
  await activate(mute);
  await expect(unmute).toBeVisible();
  await page.reload();
  await expect(unmute).toBeVisible();
  await activate(unmute);
  await expect(mute).toBeVisible();

  const back = hud.getByRole("link", { name: "Back to Catalog" });
  await expect(back).toHaveAttribute("href", "/");
  await activate(back);
  await expect(page).toHaveURL(origin);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
});

test("the Rift Blade HUD replays the daily Seed and starts a fresh shareable Run", async ({ page, activate }) => {
  await page.goto(`${origin}rift-blade/?mode=solo&seed=#play`);
  const seed = page.getByRole("status", { name: "Seed" });
  await expect(seed).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  const daily = await seed.textContent();
  const replay = page.getByRole("button", { name: "Replay" });
  const fresh = page.getByRole("button", { name: "New Seed" });

  const blade = page.getByRole("status", { name: "Blade" });
  async function throwBlade() {
    await activate(page.getByRole("img", { name: "Rift Blade arena" }));
    await expect(blade).toHaveText(/Flying|Stuck/);
  }
  await expect(blade).toHaveText("Ready");
  await throwBlade();
  await activate(replay);
  await expect(blade).toHaveText("Ready");
  await expect(seed).toHaveText(daily);
  await expect(page).toHaveURL(`${origin}rift-blade/?mode=solo&seed=${daily}#play`);

  await throwBlade();
  await activate(fresh);
  await expect(blade).toHaveText("Ready");
  const next = await expectFreshSeed(page, daily);
  await throwBlade();
  await activate(replay);
  await expect(blade).toHaveText("Ready");
  await expect(page).toHaveURL(`${origin}rift-blade/?mode=solo&seed=${next}#play`);
  await page.reload();
  await expect(seed).toHaveText(next);
});

test("the Rift Blade HUD keeps all tap targets in view with a long Seed", async ({ page }) => {
  const longSeed = "starfall".repeat(40) + "\nstarfall".repeat(60);
  await page.goto(`${origin}rift-blade/?seed=${encodeURIComponent(longSeed)}`);
  const hud = page.getByRole("group", { name: "Run controls" });
  await expect(hud.getByRole("status", { name: "Seed" })).toHaveText(longSeed);
  await expect(hud).toBeInViewport({ ratio: 1 });
  const targets = hud.locator("a, button");
  // Catalog, Music, Mute and the Replay controls: the soundtrack adds the Music toggle.
  await expect(targets).toHaveCount(5);
  for (const target of await targets.all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const { width, height } = await target.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
});

test("Arcade Studio links to the collection and search finds individual games", async ({ page }) => {
  await page.route("**/catalog-data/arcade.json", route => route.fulfill({ json: [
    { slug: "last-lamp", title: "Last Lamp", genre: "Survival action", category: "Action", tech: "2D Canvas", cover: "covers/last-lamp.png" },
    { slug: "night-ferry", title: "One Too Many Aboard", genre: "Horror", category: "Adventure", tech: "Three.js", cover: "covers/night-ferry.svg" },
  ] }));
  await page.route("https://arcade.stephens.page/covers/**", route => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="112" height="56"/>',
  }));
  await page.goto(origin);
  const collection = page.getByRole("link", { name: /Arcade Studio.*2 games/ });
  await expect(collection).toHaveAttribute("href", "https://arcade.stephens.page/");
  const matches = page.getByRole("region", { name: "Arcade Studio" });
  await expect(matches).toBeHidden();
  await page.getByRole("searchbox").fill("arcade");
  await expect(matches.getByRole("link")).toHaveCount(2);
  await page.getByRole("searchbox").fill("lamp");
  await expect(matches.getByRole("link")).toHaveAttribute("href", "https://arcade.stephens.page/last-lamp/");
  await expect(page.getByText("No games found")).toBeHidden();
  await page.getByRole("searchbox").fill("horror three.js");
  await expect(matches.getByRole("link")).toHaveAttribute("href", "https://arcade.stephens.page/night-ferry/");
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(matches).toBeHidden();
});

test("Most recently published sorts promoted games by their release minute", async ({ page }) => {
  const game = { genre: "Horror", category: "Adventure", tech: "Three.js", pitch: "An adventure.",
    published: "2027-01-02" };
  const releases = [
    { ...game, slug: "night-ferry", title: "A Ferry", cover: "covers/night-ferry.svg", publishedTime: "01:30" },
    { ...game, slug: "sunk-cost", title: "Sunk Cost", cover: "covers/sunk-cost.svg", publishedTime: "01:31" },
    { ...game, slug: "phosphor", title: "Phosphor", cover: "covers/phosphor.svg", publishedTime: "24:00" },
  ];
  await page.route("**/catalog-data/arcade.json", route => route.fulfill({ json: releases }));
  await page.route("https://arcade.stephens.page/covers/**", route => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="112" height="56"/>',
  }));
  await page.route("**/api/votes", route => route.fulfill({
    json: Object.fromEntries(releases.map(game => [game.slug, { up: 1, down: 0, launches: 0 }])),
  }));
  await page.goto(origin);
  await page.locator("#order-by").selectOption("newest");
  await page.getByRole("searchbox").fill("horror three.js");
  await expect(page.locator("#playable li:visible h3")).toHaveText(["Sunk Cost", "A Ferry", "Phosphor"]);
});

test("One arcade thumbs-up adds a ranked Play now card without duplicating its search result", async ({ page }) => {
  const game = { slug: "night-ferry", title: "One Too Many Aboard", genre: "Horror", category: "Adventure",
    tech: "Three.js", cover: "covers/night-ferry.svg", frame: [35, 49, 1], published: "2027-01-02", pitch: "Four tickets. Five passengers." };
  await page.route("**/catalog-data/arcade.json", route => route.fulfill({ json: [game] }));
  await page.route("https://arcade.stephens.page/shots/**", route => route.fulfill({
    contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="112" height="56"/>',
  }));
  let up = 1;
  await page.route("**/api/votes", route => route.fulfill({ json: {
    "night-ferry": { up, down: 0, launches: 3, clicks: 2, loads: 1 },
  } }));
  await page.goto(origin);
  const card = page.locator("#playable li").first();
  await expect(card.locator(".gameplay-cover")).toHaveAttribute("src", "https://arcade.stephens.page/shots/night-ferry.jpg");
  await expect(card.getByRole("link", { name: game.title, exact: true })).toHaveAttribute("href", "https://arcade.stephens.page/night-ferry/");
  await expect(card.getByRole("link", { name: /Vote on/ })).toHaveAttribute("href", "https://arcade.stephens.page/#night-ferry");
  await expect(card).toContainText("3 launches");
  await expect(page.locator("#play-count")).toHaveText(String(playNowCount + 1));
  await page.locator("#order-by").selectOption("loads");
  await expect(card).toContainText("1 load");
  await page.getByRole("searchbox").fill("horror three.js");
  await expect(page.locator("#playable li:visible")).toHaveCount(1);
  await expect(page.locator("#arcade-results li")).toHaveCount(0);
  up = 0;
  await page.reload();
  await expect(page.locator("#arcade-results li")).toHaveCount(1);
  await expect(page.locator("#playable li")).toHaveCount(playNowCount);
});
