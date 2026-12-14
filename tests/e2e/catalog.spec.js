import { createServer, preview } from "vite";
import { expect, test } from "./browser.js";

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
const upcoming = [
  { title: "Beltline", slug: "beltline", profile: "Laptop + Mouse" },
  { title: "Deep Vein", slug: "deep-vein", profile: "Laptop + Mouse" },
  { title: "Breach Line", slug: "breach-line", profile: "Either" },
  { title: "Crown & Frontier", slug: "crown-and-frontier", profile: "Laptop + Mouse" },
  { title: "Rift Blade", slug: "rift-blade", profile: "Either" },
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
  for (const { title, profile } of [...roundOne, ...upcoming]) {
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

test("each upcoming Genre Slice has a working coming-soon page", async ({ page, hasTouch }) => {
  await page.goto(origin);
  for (const game of upcoming) {
    await openGame(page, "Coming soon", game, hasTouch);
    await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Catalog" }).click();
    await expect(page).toHaveURL(origin);
  }
});
