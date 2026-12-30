/** Finds class names that are both a component of their own (".empty { … }") and a state of another one (".editor.empty"). Such pairs leak styles into each other. */
import { readFileSync } from 'node:fs';
const css = ['src/app.css', 'src/genui/genui.css', 'src/files/files.css', 'src/live/live.css', 'src/ui/more.css'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const alone = new Set(), state = new Map();
for (const m of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g)) for (const sel of m[1].split(',').map((s) => s.trim())) {
  const solo = sel.match(/^\.([\w-]+)(?::[\w-]+(?:\([^)]*\))?)*$/);
  if (solo) alone.add(solo[1]);
  for (const c of sel.matchAll(/\.([\w-]+)((?:\.[\w-]+)+)/g)) for (const x of c[2].slice(1).split('.')) state.set(x, `.${c[1]}${c[2]}`);
}
const meant = new Set(['send']); // the send button really is an icon button
const clash = [...state].filter(([x]) => alone.has(x) && !meant.has(x));
clash.forEach(([x, where]) => console.log(`"${x}" is styled on its own and as a state in ${where}`));
process.exitCode = clash.length ? 1 : 0;
