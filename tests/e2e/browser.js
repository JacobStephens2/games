import { expect, test as base } from "@playwright/test";
export { expect };

export async function expectFreshSeed(page, previousSeed) {
  const next = new URL(page.url()).searchParams.get("seed");
  expect(next).toBeTruthy();
  expect(next).not.toBe(previousSeed);
  await expect(page.getByRole("status", { name: "Seed" })).toHaveText(next);
  return next;
}

export const test = base.extend({
  activate: async ({ hasTouch }, use) => {
    await use((control, options) => hasTouch ? control.tap(options) : control.click(options));
  },
  browserErrors: [async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("requestfailed", (request) => errors.push(`${request.url()}: ${request.failure().errorText}`));
    page.on("response", (response) => {
      if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
    });
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});
