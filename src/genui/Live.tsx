import { ThemeProvider } from '@openuidev/intelligent-ui-library';
import { Renderer } from '@openuidev/react-lang';
import { AlertTriangle, Code2, Maximize2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { get, set, toast, useApp } from '../lib/store';
import { Assembling } from '../ui/Thinker';
import { copyText, isRtl, Rtl } from './kit';
import { library } from './library';

/** OpenUI's building blocks read these, so they match the app in every theme and accent. */
const theme = {
  intelligentFont: 'var(--sans)', fontBody: 'var(--sans)', fontHeading: 'var(--sans)', fontLabel: 'var(--sans)', fontNumbers: 'var(--sans)', fontCode: 'var(--mono)', intelligentMono: 'var(--mono)', intelligentCanvas: 'var(--panel)', intelligentInk: 'var(--ink)', intelligentOnInk: 'var(--canvas)', intelligentMuted: 'var(--muted)', intelligentFaint: 'var(--faint)',
  intelligentSurface: 'var(--surface)', intelligentSurfaceStrong: 'var(--line)', intelligentBorder: 'var(--line)', intelligentBorderStrong: 'var(--line2)', intelligentRangeTrack: 'var(--line)', intelligentRangeThumb: 'var(--accent)', intelligentFocus: 'var(--accent)',
  intelligentInfo: 'var(--accent-ink)', intelligentInfoSoft: 'var(--accent-soft)', intelligentSuccess: 'var(--good)', intelligentWarning: 'var(--warn-fill)', intelligentBadgeWarning: 'var(--warn)', intelligentDanger: 'var(--bad)',
  intelligentChart1: 'var(--c1)', intelligentChart2: 'var(--c2)', intelligentChart3: 'var(--c3)', intelligentChart4: 'var(--c4)', intelligentChart5: 'var(--c5)', intelligentChart6: 'var(--c6)',
  intelligentRadiusSm: '6px', intelligentRadiusMd: '8px', intelligentRadiusLg: '10px', intelligentRadiusXl: '12px',
} as const;

export function useDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const o = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    o.observe(document.documentElement, { attributeFilter: ['class'] });
    return () => o.disconnect();
  }, []);
  return dark;
}

/** An interface written by the model in openui-lang, live from its first line. */
export const Live = memo(function Live({ code, streaming, onAsk, initial, onState, onBroken }: {
  code: string; streaming: boolean; onAsk?: (text: string, form?: Record<string, unknown>) => void; initial?: Record<string, unknown>; onState?: (s: Record<string, unknown>) => void; onBroken?: (messages: string[]) => void;
}) {
  const dark = useDark(), start = useRef(initial), rtl = isRtl(code), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    // OpenUI's sliders do not know how full they are, so their fill is measured here.
    const fill = () => el.querySelectorAll<HTMLInputElement>('.openui-intelligent-slider-range').forEach((r) => r.style.setProperty('--k', String((+r.value - +r.min) / (+r.max - +r.min || 1))));
    // In right-to-left text a leading sign jumps to the other side of its number ("14-"). An invisible mark keeps it in front.
    const signs = (root: Node) => { if (el.dir !== 'rtl') return; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode() ?? (root.nodeType === 3 ? root : null); n; n = w.nextNode()) if (/^\s*[-−+][\d$€]/.test(n.nodeValue!)) n.nodeValue = `\u200e${n.nodeValue!.trimStart()}`; };
    let until = 0, wave: Element[] = [], raf = 0;
    const seen = new WeakSet<Element>();
    /** After a tab or choice changes, whatever changed comes in again, one after the other. */
    const enter = () => {
      raf = 0;
      const list = [...new Set(wave)].filter((x) => x.isConnected && !wave.some((y) => y !== x && y.contains(x))).slice(0, 40);
      wave = [];
      if (document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      list.forEach((x, i) => { if (seen.has(x)) return; seen.add(x); x.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: Math.min(i * 34, 520), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }).finished.finally(() => seen.delete(x)); });
    };
    const o = new MutationObserver((ms) => {
      fill();
      for (const m of ms) {
        m.addedNodes.forEach(signs);
        if (m.type === 'characterData') signs(m.target);
        if (performance.now() > until) continue;
        // One changed row brings its whole table or list back in, so the set reads as new.
        const from = m.target.nodeType === 1 ? (m.target as Element) : m.target.parentElement, host = from?.closest('tbody, ul, ol, dl');
        if (host && el.contains(host) && !host.closest('[role="radiogroup"], [role="tablist"], [role="listbox"]')) { wave.push(...host.children); continue; }
        const nodes = m.type === 'childList' ? [...m.addedNodes] : [m.target];
        for (const n of nodes) {
          const e = n.nodeType === 1 ? (n as Element) : n.parentElement;
          if (!e || !el.contains(e) || e.closest('.wf-chart, [role="radiogroup"], [role="tablist"], [role="listbox"], input, textarea, .wf-tabs, .wf-trip')) continue;
          wave.push(e.closest('tr, li, dl > div, .wf-metric, .wf-callout') ?? e.closest('p, h1, h2, h3, h4, h5, strong, .openui-intelligent-text, .openui-intelligent-title, .openui-intelligent-caption, .openui-intelligent-badge') ?? e);
        }
      }
      if (wave.length && !raf) raf = requestAnimationFrame(enter);
    });
    o.observe(el, { childList: true, subtree: true, characterData: true });
    const choose = (e: Event) => { if ((e.target as Element).closest('[role="radio"], [role="tab"], [role="option"], input[type="radio"], select, button')) until = performance.now() + 350; };
    const slide = () => requestAnimationFrame(fill);
    el.addEventListener('click', choose, true); el.addEventListener('change', choose, true); el.addEventListener('input', slide);
    fill(); signs(el);
    return () => { o.disconnect(); cancelAnimationFrame(raf); el.removeEventListener('click', choose, true); el.removeEventListener('change', choose, true); el.removeEventListener('input', slide); };
  }, []);
  return (
    <div ref={box} className={`live${rtl ? ' fa' : ''}`} dir={rtl ? 'rtl' : 'ltr'}><Rtl value={rtl}><ThemeProvider mode={dark ? 'dark' : 'light'} lightTheme={theme} darkTheme={theme}>
      <Renderer response={code} library={library} isStreaming={streaming} initialState={start.current} onStateUpdate={onState}
        onError={(e: any[]) => { if (!streaming) onBroken?.(e.map((x) => x.message)); }}
        onAction={(e: any) => {
          if (e.type === 'open_url') { try { const u = new URL(String(e.params?.url)); if (/^https?:|^mailto:/.test(u.protocol)) window.open(u.href, '_blank', 'noopener,noreferrer'); } catch { /* not a link */ } }
          else if (e.type === 'CopyToClipboard') void copyText(String(e.params?.text ?? '')).then((ok) => toast(ok ? 'Copied' : 'Could not copy'));
          else if (e.humanFriendlyMessage) onAsk?.(e.humanFriendlyMessage, e.formState && Object.keys(e.formState).length ? e.formState : undefined);
        }} />
    </ThemeProvider></Rtl></div>
  );
});

/** The sandbox files are fetched once and handed to every frame, so a second component starts at once. */
declare const __SANDBOX__: string;
let kit: Promise<{ scripts: string[]; fonts: ArrayBuffer[] }> | undefined;
export const sandboxKit = () => (kit ??= (async () => {
  const get = async (f: string) => { const r = await fetch(`/sandbox/${f}?v=${__SANDBOX__}`); if (!r.ok) throw new Error('The component runtime did not load. Check the connection, then open it again.'); return r; };
  const [tw, rt, ...fonts] = await Promise.all([get('tailwind.js'), get('runtime.js'), get('geist.woff2'), get('vazirmatn.woff2')]);
  return { scripts: [await tw!.text(), await rt!.text()], fonts: await Promise.all(fonts.map((f) => f.arrayBuffer())) };
})().catch((e) => { kit = undefined; throw e; }));

const page = (kind: 'react' | 'html' | 'svg', code: string) => {
  const cdn = 'https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com', free = kind === 'react' ? '' : ' https:';
  const csp = `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'${kind === 'react' ? '' : ` ${cdn}`}; style-src 'unsafe-inline'${free}; img-src data: blob:; media-src data: blob:; font-src data:${free}; form-action 'none'; base-uri 'none'`;
  const meta = `<meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="${csp}">`;
  if (kind === 'svg') return `<!doctype html>${meta}<style>html,body{margin:0;height:100%;display:grid;place-items:center;background:transparent}svg{max-width:100%;max-height:96vh;height:auto}</style>${code}`;
  if (kind === 'html') return `<!doctype html>${meta}${code.replace(/^\s*<!doctype[^>]*>/i, '')}`;
  return `<!doctype html><html><head>${meta}<style type="text/tailwindcss">@import "tailwindcss";@custom-variant dark (&:where(.dark,.dark *));@theme inline{--font-sans:"Geist","Vazirmatn",system-ui,sans-serif;--color-canvas:var(--canvas);--color-surface:var(--surface);--color-raised:var(--panel);--color-ink:var(--ink);--color-muted:var(--muted);--color-faint:var(--faint);--color-line:var(--line);--color-accent:var(--accent);--color-on-accent:var(--on-accent)}</style>
<style>html{color-scheme:light;accent-color:var(--accent)}html.dark{color-scheme:dark}body{margin:0;background:transparent;color:var(--ink);font-family:Geist,Vazirmatn,system-ui,sans-serif;-webkit-font-smoothing:antialiased}#root{padding:16px;display:flow-root}</style></head>
<body><div id="root"></div><script>addEventListener('message',function f(e){if(e.source!==parent||!e.data||e.data.type!=='load')return;removeEventListener('message',f);['Geist','Vazirmatn'].forEach(function(n,i){var x=new FontFace(n,e.data.fonts[i],{weight:'100 900'});document.fonts.add(x);x.load()});e.data.scripts.forEach(function(s){(0,eval)(s)})})</script></body></html>`;
};

/** Code written by the model, sealed off: its own origin, no storage, no requests, no access to the chat. */
export function Sandbox({ kind, code, props, onAsk, fill, fa, onError }: { kind: 'react' | 'html' | 'svg'; code: string; props?: string; onAsk?: (t: string) => void; fill?: boolean; fa?: boolean; onError?: (m: string | null) => void }) {
  const frame = useRef<HTMLIFrameElement>(null), dark = useDark(), accent = useApp((s) => s.settings.accent);
  const [height, setHeight] = useState(kind === 'react' ? 0 : 440), [up, setUp] = useState(false);
  const doc = useMemo(() => page(kind, kind === 'react' ? '' : code), [kind, kind === 'react' ? '' : code]);
  const post = (m: object) => frame.current?.contentWindow?.postMessage(m, '*');
  const paint = () => { const c = getComputedStyle(document.documentElement); post({ type: 'theme', dark, vars: Object.fromEntries(['--canvas', '--surface', '--panel', '--ink', '--muted', '--faint', '--line', '--accent', '--on-accent'].map((v) => [v, c.getPropertyValue(v)])) }); };
  const run = () => { let p = {}; try { p = props ? JSON.parse(props) : {}; } catch { /* use the defaults */ } paint(); post({ type: 'run', code, props: p }); };
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data?.aichat) return;
      if (e.data.type === 'boot') run();
      if (e.data.type === 'ready') { setTimeout(() => setUp(true), 120); onError?.(null); }
      if (e.data.type === 'size') setHeight(Math.min(1600, Math.max(60, Number(e.data.height) || 220)));
      if (e.data.type === 'error') { setUp(true); onError?.(String(e.data.message).slice(0, 600)); }
      // Only a click inside the component may speak for the user.
      if (e.data.type === 'send' && document.activeElement === frame.current) onAsk?.(String(e.data.text).slice(0, 4000));
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  });
  useEffect(() => { if (up) run(); }, [code, props]);
  useEffect(paint, [dark, accent]);
  const loaded = () => { if (kind !== 'react') { setUp(true); return; } sandboxKit().then((k) => post({ type: 'load', ...k })).catch((e) => { setUp(true); onError?.((e as Error).message); }); };
  return (
    <div className={`sandbox-box${fill ? ' fill' : ''}`} style={fill ? undefined : { height: up && height ? height : 292 }}>
      <iframe ref={frame} onLoad={loaded} title="Component made by the assistant" className={`sandbox${up ? ' up' : ''}`} sandbox="allow-scripts" referrerPolicy="no-referrer" srcDoc={doc} />
      <AnimatePresence>{!up && <motion.div className="sandbox-wait" initial={false} exit={{ opacity: 0, scale: 1.015, transition: { duration: 0.4 } }}><Assembling code={code} starting fill={!!fill} fa={!!fa} /></motion.div>}</AnimatePresence>
    </div>
  );
}

/** A custom component in the conversation: a working preview, its code, and a larger view. */
export function Custom({ kind, code, title, open, props, messageId, index, fa, onAsk }: { kind: 'react' | 'html' | 'svg'; code: string; title: string; open: boolean; props?: string; messageId: string; index: number; fa?: boolean; onAsk?: (t: string, form?: Record<string, unknown>) => void }) {
  const [error, setError] = useState<string | null>(null), big = useApp((s) => s.canvas?.messageId === messageId && s.canvas.index === index);
  const name = title || (kind === 'react' ? 'Custom component' : kind === 'svg' ? 'Drawing' : 'Page');
  const item = { kind, title: name, code, messageId, index, open, ...(props && { props }) };
  const show = (tab?: 'code') => set({ work: null, canvas: { ...item, ...(tab && { tab }) } });
  // The runtime is fetched while the code is still being written, so it is there when the code is done.
  useEffect(() => { if (kind === 'react') void sandboxKit().catch(() => {}); }, [kind]);
  // An open side panel follows the code as it is written.
  useEffect(() => { const c = get().canvas; if (big && c && (c.code !== code || c.open !== open || c.title !== name)) set({ canvas: { ...c, ...item } }); }, [code, open, name, big]);
  return (
    <figure className={`custom${open ? ' making' : ''}`}>
      <figcaption><span dir="auto">{name}</span><div><button type="button" onClick={() => show('code')}><Code2 />{fa ? 'کد' : 'Code'}</button><button type="button" onClick={() => show()}><Maximize2 />{fa ? 'باز کردن' : 'Open'}</button></div></figcaption>
      {big ? <button type="button" className="away" onClick={() => set({ canvas: null })}>{fa ? 'در پنل کناری باز است. برای برگرداندن اینجا بزنید.' : 'Shown in the side panel. Click to bring it back.'}</button> : open ? <Assembling code={code} starting={false} fa={!!fa} /> : <Sandbox kind={kind} code={code} fa={!!fa} {...(props && { props })} {...(onAsk && { onAsk })} onError={setError} />}
      {error && !big && <div className="broken"><AlertTriangle /><span>{error}</span>{onAsk && <button type="button" onClick={() => onAsk(`The component “${name}” fails with this error: ${error}\nPlease fix it and send the full corrected version.`)}>Ask to fix it</button>}</div>}
    </figure>
  );
}
/** One of the user's saved components, called by name. */
export function Saved({ code, open, messageId, index, onAsk }: { code: string; open: boolean; messageId: string; index: number; onAsk?: (t: string) => void }) {
  const list = useApp((s) => s.components);
  if (open) return <figure className="custom making"><figcaption><span>Opening your component</span></figcaption></figure>;
  let call: { name?: string; props?: object } = {};
  try { call = JSON.parse(code); } catch { /* shown below */ }
  const c = list.find((x) => x.name === call.name);
  return c ? <Custom kind="react" code={c.code} title={c.name} open={false} props={JSON.stringify(call.props ?? {})} messageId={messageId} index={index} {...(onAsk && { onAsk })} /> : <div className="broken"><AlertTriangle /><span>The saved component {call.name ? `“${call.name}”` : ''} was not found. It may have been deleted.</span></div>;
}
