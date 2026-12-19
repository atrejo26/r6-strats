import { defineConfig, devices } from '@playwright/test';

// Runs against the built site (npm run e2e builds first). Set BROWSERS to a
// comma-separated list (chromium,firefox,webkit) to choose; CI runs all three.
const names = (process.env.BROWSERS ?? 'chromium').split(',');
const all = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] };

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://127.0.0.1:4173/', trace: 'off' },
  webServer: { command: 'npx vite preview --port 4173 --strictPort --host 127.0.0.1', url: 'http://127.0.0.1:4173/', reuseExistingServer: !process.env.CI },
  projects: names.map(n => ({ name: n, use: { ...all[n as keyof typeof all] } })),
});
