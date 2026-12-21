import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Shown in the bottom-left corner of every screen: package version, commit and build time.
const sh = (c: string) => {
  try {
    return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};
const BUILD = {
  version: JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string,
  commit: sh('git rev-parse --short HEAD'),
  dirty: sh('git status --porcelain -- src') !== '',
  time: new Date().toISOString(),
};

// The client is built into dist/client and served by the room server (scripts/room.ts).
// `npm run dev:client` runs Vite with hot reload and forwards /api to a running room on :5174.
export default defineConfig({
  root: 'src/client',
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  build: { outDir: '../../dist/client', emptyOutDir: true, sourcemap: true },
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:5174' } },
});
