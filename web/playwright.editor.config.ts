import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["editor-caret.e2e.ts", "editorial-writing.e2e.ts", "editorial-history.e2e.ts"],
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3100",
    storageState: { cookies: [], origins: [] },
    // Full Chromium: the headless shell refuses to resize a window in native fullscreen.
    channel: process.env.E2E_BROWSER_EXECUTABLE ? undefined : "chromium",
    launchOptions: process.env.E2E_BROWSER_EXECUTABLE ? { executablePath: process.env.E2E_BROWSER_EXECUTABLE } : undefined,
  },
  webServer: {
    command: "npx next dev e2e/fixtures/editor-caret -p 3100 --hostname 127.0.0.1",
    url: "http://127.0.0.1:3100",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
