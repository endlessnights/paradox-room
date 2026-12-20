import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, workers: 1, fullyParallel: false, reporter: 'list',
  use: { baseURL: 'http://localhost:5417/', viewport: { width: 1280, height: 720 }, channel: 'chrome', launchOptions: { args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] } },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5417/', reuseExistingServer: true, timeout: 60_000 },
    // group sessions (tests/e2e/group.spec.ts)
    { command: 'node server/index.ts', url: 'http://127.0.0.1:8787/api/health', reuseExistingServer: true, timeout: 30_000, env: { PORT: '8787', HOST: '127.0.0.1', STATS_ENABLED: 'false', ROOMS_PER_IP_PER_HOUR: '1000' } },
  ],
});
