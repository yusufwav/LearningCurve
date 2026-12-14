import { defineConfig } from "@playwright/test";

// The backend must already be running on :8000. Start it with:
//   cd backend && .venv\Scripts\python.exe -m uvicorn app:app --port 8000
// The config starts only the frontend, so the test works the same locally and
// in CI, where the workflow starts the backend as its own step.
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 60000,
  },
});