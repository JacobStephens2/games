import { preview } from "vite";
import { expect, test } from "./browser.js";

let server;
let origin;

test.beforeAll(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  origin = server.resolvedUrls.local[0];
});

test.afterAll(async () => server?.close());

const roundOne = [
  ["Sunset Claim", "sunset-claim", "Either"],
  ["Supply Line", "supply-line", "Phone"],
  ["Ice Cut", "ice-cut", "Phone"],
  ["Order Ledger", "order-ledger", "Either"],
];
const upcoming = [
  ["Beltline", "beltline", "Laptop + Mouse"],
  ["Deep Vein", "deep-vein", "Laptop + Mouse"],
  ["Breach Line", "breach-line", "Either"],
  ["Crown & Frontier", "crown-and-frontier", "Laptop + Mouse"],
  ["Rift Blade", "rift-blade", "Either"],
];

test("the built Catalog lists all nine games with Input Profiles and hooks", async ({ page, viewport, hasTouch }) => {
  const response = await page.goto(origin);
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Game Catalog" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
  expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(hasTouch);

  await expect(page.getByRole("link")).toHaveCount(9);
  for (const [title, , profile] of [...roundOne, ...upcoming]) {
    const game = page.getByRole("link", { name: title, exact: true });
    await expect(game.getByText(profile, { exact: true })).toBeVisible();
    await expect(game).toHaveAccessibleDescription(/^.+\. (Laptop \+ Mouse|Phone|Either)$/);
  }
});

async function openGame(page, section, title, slug, hasTouch) {
  const game = page.getByRole("region", { name: section }).getByRole("link", { name: title, exact: true });
  await expect(game).toHaveAttribute("href", `/${slug}/`);
  if (hasTouch) await game.tap();
  else await game.press("Enter");
  await expect(page).toHaveURL(origin + slug + "/");
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

test("all four Round 1 links boot the game and return to the Catalog", async ({ page, hasTouch }) => {
  await page.goto(origin);
  for (const [title, slug] of roundOne) {
    await openGame(page, "Play now", title, slug, hasTouch);
    await expect(page.getByRole("button", { name: "Mute", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "All prototypes" }).click();
    await expect(page).toHaveURL(origin);
  }
});

test("each upcoming Genre Slice has a working coming-soon page", async ({ page, hasTouch }) => {
  await page.goto(origin);
  for (const [title, slug] of upcoming) {
    await openGame(page, "Coming soon", title, slug, hasTouch);
    await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Catalog" }).click();
    await expect(page).toHaveURL(origin);
  }
});
