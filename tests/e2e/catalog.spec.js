import { createServer, preview } from "vite";
import { expect, expectFreshSeed, test } from "./browser.js";

let server;
let origin;

test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

test.afterAll(async () => server?.close());

const roundOne = [
  { title: "Sunset Claim", slug: "sunset-claim", profile: "Either" },
  { title: "Supply Line", slug: "supply-line", profile: "Phone" },
  { title: "Ice Cut", slug: "ice-cut", profile: "Phone" },
  { title: "Order Ledger", slug: "order-ledger", profile: "Either" },
];
const riftBlade = { title: "Rift Blade", slug: "rift-blade", profile: "Either" };
const liveSlices = [
  { title: "Crown & Frontier", slug: "crown-and-frontier", profile: "Laptop + Mouse" },
];
const upcoming = [
  { title: "Beltline", slug: "beltline", profile: "Laptop + Mouse" },
  { title: "Deep Vein", slug: "deep-vein", profile: "Laptop + Mouse" },
  { title: "Breach Line", slug: "breach-line", profile: "Either" },
];

test("dev and preview redirect Round 1 links without a trailing slash and preserve the Seed", async ({ request }) => {
  const dev = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false } });
  try {
    await dev.listen();
    for (const base of [dev.resolvedUrls.local[0], origin]) {
      for (const { slug } of roundOne) {
        const response = await request.get(`${base}${slug}?seed=first+snow`, { maxRedirects: 0 });
        expect(response.status()).toBe(301);
        expect(response.headers().location).toBe(`/${slug}/?seed=first+snow`);
      }
    }
  } finally {
    await dev.close();
  }
});

test("the built Catalog lists all nine games with Input Profiles and hooks", async ({ page, viewport, hasTouch }) => {
  const response = await page.goto(origin);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(hasTouch);

  await expect(page.getByRole("link")).toHaveCount(9);
  for (const { title, profile } of [...roundOne, riftBlade, ...liveSlices, ...upcoming]) {
    const game = page.getByRole("link", { name: title, exact: true });
    await expect(game.getByText(profile, { exact: true })).toBeVisible();
    await expect(game).toHaveAccessibleDescription(/^.+\. (Laptop \+ Mouse|Phone|Either)$/);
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

test("all four Round 1 links boot the game and return to the Catalog", async ({ page, hasTouch }) => {
  await page.goto(origin);
  for (const game of roundOne) {
    await openGame(page, "Play now", game, hasTouch);
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "All prototypes" }).click();
    await expect(page).toHaveURL(origin);
  }
});

test("Rift Blade launches from Play now", async ({ page, hasTouch }) => {
  await page.goto(origin);
  await openGame(page, "Play now", riftBlade, hasTouch);
  await expect(page.getByRole("img", { name: "Rift Blade arena" })).toBeVisible();
});

test("live Genre Slices boot from Play now and return to the Catalog", async ({ page, hasTouch, activate }) => {
  await page.goto(origin);
  for (const game of liveSlices) {
    await openGame(page, "Play now", game, hasTouch);
    if (hasTouch && game.profile === "Laptop + Mouse") {
      await expect(page.getByText(/requires a laptop and mouse/i)).toBeVisible();
      await expect(page.locator("canvas")).toBeHidden();
    } else {
      await expect(page.locator("canvas")).toBeVisible();
    }
    await activate(page.getByRole("link", { name: "Back to Catalog" }));
    await expect(page).toHaveURL(origin);
  }
});

test("each upcoming Genre Slice has a working coming-soon page", async ({ page, hasTouch }) => {
  await page.goto(origin);
  for (const game of upcoming) {
    await openGame(page, "Coming soon", game, hasTouch);
    await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Catalog" }).click();
    await expect(page).toHaveURL(origin);
  }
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
  await expect(targets).toHaveCount(4);
  for (const target of await targets.all()) {
    await expect(target).toBeInViewport({ ratio: 1 });
    const { width, height } = await target.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
});
