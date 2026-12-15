import { defineConfig, devices } from '@playwright/test';

// O servidor é iniciado separadamente: desenvolvimento (5173) ou preview (4173).
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.BRASFOOT_TEST_URL || 'http://127.0.0.1:5173',
    ...devices['Desktop Edge'],
    channel: 'msedge',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
