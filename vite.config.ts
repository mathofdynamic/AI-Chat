import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const modules = realpathSync(join(import.meta.dirname, 'node_modules'));
/** Changes whenever the sandbox files do, so browsers can keep them forever. */
const sandbox = createHash('sha1').update(readFileSync(join(import.meta.dirname, 'public/sandbox/runtime.js'))).digest('hex').slice(0, 10);
export default defineConfig({
  define: { __SANDBOX__: JSON.stringify(sandbox) },
  plugins: [react(), tailwindcss()],
  // Dependencies and output sit on the SSD; node_modules here is a link to them.
  build: { outDir: process.env.AICHAT_DIST ?? join(modules, '.aichat-dist'), emptyOutDir: true, target: ['chrome125', 'firefox128', 'safari18'], cssTarget: ['chrome125', 'firefox128', 'safari18'], chunkSizeWarningLimit: 2500, reportCompressedSize: false },
  resolve: { dedupe: ['react', 'react-dom', 'zod', '@openuidev/react-lang', '@openuidev/lang-core'] },
  server: { host: '0.0.0.0', port: 4855, allowedHosts: true, fs: { allow: ['.', modules] }, proxy: { '/api': 'http://127.0.0.1:4850', '/sandbox': 'http://127.0.0.1:4850' } },
});
