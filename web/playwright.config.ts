import { defineConfig, devices } from "@playwright/test";
import { STORAGE_STATE } from "./e2e/storage-state";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  // Isolated fixtures use their own web servers and Playwright configs.
  testIgnore: ["**/editor-caret.e2e.ts", "**/editorial-writing.e2e.ts", "**/editorial-history.e2e.ts", "**/editorial-shell.e2e.ts", "**/characters-editorial.e2e.ts", "**/login-rate-limit.e2e.ts"],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [["html", { open: "never" }], ["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
    screenshot: "only-on-failure",
    trace: "on-first-retry",
    video: "retain-on-failure",
  },
  projects: [
    // Everything is behind a session now, so logging in is a dependency of every spec.
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: process.env.E2E_BROWSER_CHANNEL ?? (process.env.E2E_BROWSER_EXECUTABLE ? "edge" : "chromium"),
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.E2E_BROWSER_CHANNEL,
        launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined,
        storageState: STORAGE_STATE,
      },
      dependencies: ["setup"],
    },
  ],
});
