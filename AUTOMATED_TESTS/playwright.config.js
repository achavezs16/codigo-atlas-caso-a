const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "./e2e-scraper",
  testMatch: ["**/*.spec.js"],
  timeout: 60000,
  expect: {
    timeout: 15000,
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "reports/playwright-html", open: "never" }],
    ["json", { outputFile: "reports/playwright-results.json" }],
  ],
  use: {
    baseURL: process.env.ATLAS_FRONTEND_URL || "http://localhost:3350",
    headless: true,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { width: 1280, height: 800 },
  },
  outputDir: "reports/test-artifacts",
});
