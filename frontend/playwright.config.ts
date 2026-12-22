import { defineConfig } from "@playwright/test";

export const APP = "http://localhost:3123";
export const BACKEND = "http://127.0.0.1:8123";
export const PROXY_SECRET = "a-secret-that-only-the-tests-know";

/** REUSE=1 leaves servers that are already running alone. Without it a run always tests a fresh build. */
const reuseExistingServer = Boolean(process.env.REUSE);

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: APP,
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    // Only the tests about motion let anything move.
    contextOptions: { reducedMotion: "reduce" },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      name: "backend",
      command: "uv run python ../frontend/tests/e2e/backend.py 8123",
      cwd: "../backend",
      url: `${BACKEND}/api/v1/health`,
      env: { CLOTHSY_MODE: "mock", LIVE_DAILY_CAP: "1000", PROXY_SECRET, PUBLIC_APP_URL: APP, ALLOWED_ORIGINS: APP },
      reuseExistingServer,
    },
    {
      name: "frontend",
      command: "npm run build && npm start -- -p 3123",
      url: `${APP}/icon.svg`,
      env: { BACKEND_URL: BACKEND, PROXY_SECRET, NEXT_PUBLIC_API_MODE: "live" },
      timeout: 180_000,
      reuseExistingServer,
    },
  ],
});
