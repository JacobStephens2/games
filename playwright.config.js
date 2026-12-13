import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  projects: [{
    name: "mobile-chrome",
    use: {
      ...devices["Pixel 5"],
      viewport: { width: 390, height: 844 },
    },
  }],
});
