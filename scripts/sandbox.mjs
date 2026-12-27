/** Builds the sealed runtime that custom React components run in: one plain script, no modules. */
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const root = join(import.meta.dirname, '..');
const out = join(root, 'public/sandbox');
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(root, 'src/sandbox/runtime.tsx')], outfile: join(out, 'runtime.js'), bundle: true, minify: true, format: 'iife', target: 'es2022',
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none',
});
const require = createRequire(import.meta.url);
copyFileSync(join(dirname(require.resolve('@tailwindcss/browser/package.json')), 'dist/index.global.js'), join(out, 'tailwind.js'));
copyFileSync(join(root, 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'), join(out, 'geist.woff2'));
copyFileSync(join(root, 'node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2'), join(out, 'vazirmatn.woff2'));
