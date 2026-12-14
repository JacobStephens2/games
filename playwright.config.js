import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  projects: [
    {
      name: "desktop-chrome",
      testIgnore: "**/prototypes.spec.js",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile-chrome",
      // Beltline is a Laptop + Mouse Genre Slice, so its pointer tests run on desktop only.
      testIgnore: "**/beltline.spec.js",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 }, hasTouch: true },
    },
  ],
});
