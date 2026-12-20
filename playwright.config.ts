import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e', timeout: 120_000, workers: 1, fullyParallel: false, reporter: 'list',
  use: { baseURL: 'http://localhost:5417/', viewport: { width: 1280, height: 720 }, channel: 'chrome', launchOptions: { args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] } },
  webServer: { command: 'npm run dev', url: 'http://localhost:5417/', reuseExistingServer: true, timeout: 60_000 },
});
