import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "editorial-shell.e2e.ts",
  reporter: [["list"]],
  outputDir: "/tmp/iwrite-issue-349-playwright",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3194",
    launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined,
  },
  webServer: {
    command: "npx next dev -p 3194 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3194",
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
