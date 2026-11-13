import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "session-stability.e2e.ts",
  reporter: [["list"]],
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:3193",
    launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined },
  webServer: {
    command: "npx next dev -p 3193 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3193",
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
