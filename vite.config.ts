import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

function gitRev() {
  try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'dev'; }
}
const BUILD = `${gitRev()} ${new Date().toISOString().slice(0, 16).replace('T', ' ')}Z`;

// Relative base so the build works from any sub-path (GitHub Pages project sites, file previews, ...).
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [{ name: 'version-file', closeBundle() { mkdirSync('dist', { recursive: true }); writeFileSync('dist/version.txt', BUILD + '\n'); } }],
  build: { chunkSizeWarningLimit: 900, target: 'es2020' },
  server: { host: true },
  test: { include: ['tests/**/*.test.ts'] },
} as any);
