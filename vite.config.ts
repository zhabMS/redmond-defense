import { defineConfig } from 'vite';

// Relative base so the build works from any sub-path (GitHub Pages project sites, file previews, ...).
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900, target: 'es2020' },
  server: { host: true },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
