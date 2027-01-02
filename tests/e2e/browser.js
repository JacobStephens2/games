import { expect, test as base } from "@playwright/test";
import { preview } from "vite";
export { expect };

export async function expectScreenToStayOpen(page, screen, escapePresses = 2) {
  await expect(screen.getByRole("heading", { level: 2 })).toBeFocused();
  for (let press = 0; press < escapePresses; press++) await page.keyboard.press("Escape");
  await expect(screen).toBeVisible();
}

export async function expectFreshSeed(page, previousSeed) {
  const next = new URL(page.url()).searchParams.get("seed");
  expect(next).toBeTruthy();
  expect(next).not.toBe(previousSeed);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(next);
  return next;
}

export async function assertNoBrowserErrors({ page, expectedFailures }, use) {
  const errors = [];
  const expected = (url, error) => expectedFailures.some(failure =>
    typeof failure === "string" ? url.includes(failure) : failure(url, error));
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    const error = message.text();
    if (message.type() === "error" && !expected(message.location().url, error)) errors.push(error);
  });
  // Following a link may cancel lazy Catalog images that just entered the
  // viewport. Only forgive those cancellations when the document changes.
  const abandonedCovers = [];
  page.on("framenavigated", frame => {
    if (frame === page.mainFrame()) abandonedCovers.length = 0;
  });
  page.on("requestfailed", request => {
    const url = request.url();
    const error = request.failure().errorText;
    // Leaving on the first gesture abandons the Adaptive Stem fetches that gesture started.
    if (error === "net::ERR_ABORTED" && new URL(url).pathname.includes("/audio/")) return;
    if (error === "net::ERR_ABORTED" && /^\/previews\/(slices|external)\/[a-z0-9-]+\.webp$/.test(new URL(url).pathname)) {
      abandonedCovers.push(`${url}: ${error}`);
      return;
    }
    if (!expected(url, error)) errors.push(`${url}: ${error}`);
  });
  page.on("response", response => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
  });
  await use();
  expect([...errors, ...abandonedCovers]).toEqual([]);
}

export const test = base.extend({
  // The built site on a free port, one server per worker. Run `npm run build` first.
  origin: [async ({}, use) => {
    const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
    await use(server.resolvedUrls.local[0]);
    await server.close();
  }, { scope: "worker" }],
  activate: async ({ hasTouch }, use) => {
    await use((control, options) => hasTouch ? control.tap(options) : control.click(options));
  },
  // URL fragments for requests a test deliberately fails, or predicates for specific
  // browser errors the test expects (such as an abandoned fetch during navigation).
  expectedFailures: async ({}, use) => use([]),
  // Takes the Vote API away from the page, as on a dropped connection.
  dropVoteApi: async ({ page, expectedFailures }, use) => {
    await use(async () => {
      expectedFailures.push("/api/");
      await page.route("**/api/**", route => route.abort());
    });
  },
  browserErrors: [assertNoBrowserErrors, { auto: true }],
});
