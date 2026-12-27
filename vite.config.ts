import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const modules = realpathSync(join(import.meta.dirname, 'node_modules'));
/** Changes whenever the sandbox files do, so browsers can keep them forever. */
const sandbox = createHash('sha1').update(readFileSync(join(import.meta.dirname, 'public/sandbox/runtime.js'))).digest('hex').slice(0, 10);
/** Formulas in chat text are drawn by a newer KaTeX than the one in interfaces, with other class names, so its own styles are needed too. */
const katexInChat = dirname(createRequire(join(modules, '@streamdown/math/package.json')).resolve('katex/dist/katex.min.css'));
export default defineConfig({
  define: { __SANDBOX__: JSON.stringify(sandbox) },
  plugins: [react(), tailwindcss()],
  // Dependencies and output sit on the SSD; node_modules here is a link to them.
  build: { outDir: process.env.AICHAT_DIST ?? join(modules, '.aichat-dist'), emptyOutDir: true, target: ['chrome125', 'firefox128', 'safari18'], cssTarget: ['chrome125', 'firefox128', 'safari18'], chunkSizeWarningLimit: 2500, reportCompressedSize: false },
  resolve: { alias: { 'katex-in-chat': katexInChat }, dedupe: ['react', 'react-dom', 'zod', '@openuidev/react-lang', '@openuidev/lang-core'] },
  server: { host: '0.0.0.0', port: 4855, allowedHosts: true, fs: { allow: ['.', modules] }, proxy: { '/api': 'http://127.0.0.1:4850', '/sandbox': 'http://127.0.0.1:4850' } },
});
