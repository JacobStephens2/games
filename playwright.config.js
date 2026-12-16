import { defineConfig, devices } from "@playwright/test";

// On macOS, pointer lock requires full Chromium. Keep the other checks in the default headless shell.
const desktop = { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } };
const webgl = process.platform === "darwin" ? /Deep Vein/ : undefined;

export default defineConfig({
  testDir: "./tests/e2e",
  // On CI a test gets one retry, so one known flake (#164, #165) can't block a deploy.
  // Playwright still reports it as flaky, a test that fails twice still fails, and
  // local runs stay strict.
  retries: process.env.CI ? 1 : 0,
  projects: [
    {
      name: "desktop-chrome",
      use: desktop,
      grepInvert: webgl,
    },
    {
      name: "mobile-chrome",
      // Beltline gameplay runs on desktop. The Catalog tests its phone notice.
      testIgnore: "**/beltline.spec.js",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
    ...(webgl ? [{
      name: "desktop-webgl",
      use: { ...desktop, channel: "chromium" },
      grep: webgl,
    }] : []),
  ],
});
