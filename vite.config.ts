import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5417, strictPort: true, hmr: false, watch: { ignored: ['**/shots/**', '**/docs/**', '**/tests/**'] } },
  preview: { port: 5418, strictPort: true },
  optimizeDeps: { exclude: ['three'], include: ['@dimforge/rapier3d-compat'] },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 6000, sourcemap: false },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
