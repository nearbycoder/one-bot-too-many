import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
const page = (p: string) => resolve(import.meta.dirname, p);
const pages: Record<string, string> = { site: page('index.html'), play: page('play/index.html') };
for (const p of ['benchmarks', 'devlog', 'press']) if (existsSync(page(`${p}/index.html`))) pages[p] = page(`${p}/index.html`);
export default defineConfig({
  base: './',
  build: { target: 'es2023', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900, rolldownOptions: { input: pages } },
  server: { port: 5177, strictPort: true, watch: { ignored: ['**/.tools/**', '**/build/**', '**/dist/**'] } },
});
