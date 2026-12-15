import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  // On CI a test gets one retry, so one known flake (#164, #165) can't block a deploy.
  // Playwright still reports it as flaky, a test that fails twice still fails, and
  // local runs stay strict.
  retries: process.env.CI ? 1 : 0,
  projects: [
    {
      name: "desktop-chrome",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-chrome",
      // Beltline gameplay runs on desktop. The Catalog tests its phone notice.
      testIgnore: "**/beltline.spec.js",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
});
