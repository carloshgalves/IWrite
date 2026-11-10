import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "characters-editorial.e2e.ts",
  reporter: [["list"]],
  outputDir: "/tmp/iwrite-issue-350-playwright",
  workers: 1,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3195",
    launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined,
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev -p 3195 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3195",
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
