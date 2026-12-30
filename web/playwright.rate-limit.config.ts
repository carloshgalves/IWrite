import { defineConfig, devices } from "@playwright/test";

// Run alone against a fresh stack: this test intentionally consumes the origin's login budget.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "login-rate-limit.e2e.ts",
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
    channel: process.env.E2E_BROWSER_CHANNEL,
    launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined,
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
});
