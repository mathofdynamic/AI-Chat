/** Runs inside a sealed iframe (opaque origin, no network). Compiles and mounts one component written by the model. */
import * as Lucide from 'lucide-react';
import * as Motion from 'motion/react';
import * as React from 'react';
import * as Jsx from 'react/jsx-runtime';
import * as ReactDom from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import * as Recharts from 'recharts';
import { transform } from 'sucrase';

const modules: Record<string, unknown> = {
  react: React, 'react-dom': ReactDom, 'react/jsx-runtime': Jsx, 'motion/react': Motion, 'framer-motion': Motion, recharts: Recharts, 'lucide-react': Lucide,
};
const post = (m: object) => parent.postMessage({ aichat: true, ...m }, '*');
const fail = (e: unknown) => post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
addEventListener('error', (e) => fail(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

class Guard extends React.Component<{ children: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: Error) { fail(e); }
  render() { return this.state.bad ? null : this.props.children; }
}
(window as any).chat = (window as any).weft = { send: (text: string) => post({ type: 'send', text: String(text).slice(0, 4000) }) };

let root: Root | undefined;
function run(code: string, props: object) {
  try {
    const js = transform(code, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'automatic', production: true }).code;
    const module = { exports: {} as any };
    const require = (name: string) => {
      if (name in modules) return modules[name];
      throw new Error(`"${name}" is not available here. Use react, motion/react, recharts or lucide-react.`);
    };
    new Function('require', 'module', 'exports', 'React', js)(require, module, module.exports, React);
    const App = module.exports.default ?? Object.values(module.exports).find((x) => typeof x === 'function');
    if (!App) throw new Error('The component has no default export.');
    root ??= createRoot(document.getElementById('root')!);
    root.render(<Guard key={Math.random()}><App {...props} /></Guard>);
    post({ type: 'ready' });
  } catch (e) { fail(e); }
}
addEventListener('message', (e) => {
  if (e.source !== parent) return;
  const m = e.data ?? {};
  if (m.type === 'theme') {
    document.documentElement.className = m.dark ? 'dark' : '';
    for (const [k, v] of Object.entries(m.vars ?? {})) document.documentElement.style.setProperty(k, String(v));
  }
  if (m.type === 'run') run(m.code, m.props ?? {});
});
new ResizeObserver(() => post({ type: 'size', height: Math.ceil(document.getElementById('root')!.getBoundingClientRect().height) })).observe(document.getElementById('root')!);
post({ type: 'boot' });
