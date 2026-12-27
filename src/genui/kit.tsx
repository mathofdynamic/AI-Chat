import { defineComponent, useStateField } from '@openuidev/react-lang';
import type { CSSProperties, ReactNode } from 'react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { z } from 'zod/v4';

/** The words the components say themselves, in the language of the answer. */
const FA: Record<string, string> = {
  Day: 'روز', of: 'از', Next: 'بعدی', Back: 'قبلی', Copy: 'کپی', Copied: 'کپی شد', 'Best fit': 'بهترین گزینه', 'Move the sliders to what matters to you': 'اهمیت هر معیار را با لغزنده‌ها تنظیم کنید',
  'Quick quiz': 'آزمون کوتاه', 'Every one right.': 'همه را درست جواب دادید.', 'A solid result. Look again at the ones you missed.': 'نتیجهٔ خوبی است. آن‌هایی را که اشتباه زدید دوباره ببینید.', 'Worth another round.': 'یک دور دیگر امتحان کنید.',
  'Try again': 'دوباره', 'See result': 'دیدن نتیجه', Again: 'دوباره', 'I know it': 'بلدم', known: 'یاد گرفته', 'Click to turn': 'برای دیدن پشت کارت بزنید', 'You know the whole deck.': 'همهٔ کارت‌ها را بلدید.', 'Start over': 'از اول',
  servings: 'نفر', left: 'باقی‌مانده', over: 'بیشتر از سقف', days: 'روز', hours: 'ساعت', min: 'دقیقه', sec: 'ثانیه', Subject: 'موضوع', To: 'به', 'Copy email': 'کپی ایمیل', 'Open in mail': 'باز کردن در ایمیل', 'of the stage before': 'از مرحلهٔ قبل',
  'No term matches': 'واژه‌ای پیدا نشد', day: 'روز', night: 'شب',
  'Find a term': 'جست‌وجوی واژه', Result: 'نتیجه', For: 'موافق', Against: 'مخالف', 'Copy all': 'کپی همه', 'Copy new': 'کپی نسخهٔ جدید',
};
export const Rtl = createContext(false);
export const useT = () => { const fa = useContext(Rtl); return (s: string) => (fa ? FA[s] ?? s : s); };
export const T = ({ children }: { children: string }) => <>{useT()(children)}</>;
/** Whether an interface reads right to left. Only its human wording counts: paths, commands, ids and option names do not. */
export const isRtl = (s: string) => {
  const words = [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]!).filter((t) => /[\u0590-\u08ff\ufb1d-\ufefc]/.test(t) || (/^[A-Z\u00c0-\u00de][^{}();=<>$/\\_]*$/.test(t) && !/^\w+[+.]\w/.test(t)));
  const rtl = words.filter((t) => /[\u0590-\u08ff\ufb1d-\ufefc]/.test(t)), latin = words.length - rtl.length;
  return rtl.length > 0 && (words[0] === rtl[0] ? rtl.length >= latin * 0.34 : rtl.length > latin * 2);
};

/** Whether a message reads right to left. Code does not count. */
export const rtlText = (s: string) => { const t = s.replace(/```[\s\S]*?(```|$)/g, ''), r = t.match(/[\u0590-\u08ff\ufb1d-\ufefc]/g)?.length ?? 0; return r > 2 && r > (t.match(/[a-z]/gi)?.length ?? 0) * 0.5; };

/* While an answer streams in, any prop can still be missing or half written. These read them safely. */
export const arr = <T,>(x: T[] | undefined | null): T[] => (Array.isArray(x) ? x.filter((v) => v != null) : []);
export const num = (x: unknown, d = 0) => { const n = typeof x === 'string' ? parseFloat(x) : (x as number); return Number.isFinite(n) ? n : d; };
export const str = (x: unknown) => (x == null ? '' : String(x));
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const fmt = (n: number, digits = 1) => new Intl.NumberFormat('en', { notation: Math.abs(n) >= 100000 ? 'compact' : 'standard', maximumFractionDigits: Math.abs(n) >= 100 && Math.abs(n) < 100000 ? 0 : digits }).format(n);
export const hue = (i: number) => `var(--c${(i % 6) + 1})`;

export const tone = z.enum(['neutral', 'info', 'success', 'warning', 'danger']).optional();
export const toneColor = (t?: string) => ({ info: 'var(--accent)', success: 'var(--good)', warning: 'var(--warn)', danger: 'var(--bad)' })[t ?? ''] ?? 'var(--muted)';

/** Component state that is saved with the conversation, and that the model can read later. */
export function useKept<T>(key: string, initial: T): [T, (v: T) => void] {
  const f = useStateField<T>(key);
  const v = f.value as T | undefined | null;
  return [v ?? initial, f.setValue as (v: T) => void];
}

/** Smoothly counts to a number, from the last one shown. */
export function useCount(target: number, ms = 900) {
  const [v, set] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced') { set(target); from.current = target; return; }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = clamp((t - t0) / ms, 0, 1), e = 1 - (1 - k) ** 4;
      from.current = a + (target - a) * e;
      set(from.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function useWidth<T extends HTMLElement>(fallback = 600): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, set] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => e && set(e.contentRect.width));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, w];
}

export const vars = (o: Record<string, string | number>) => o as CSSProperties;

export function Panel({ title, note, children, className = '', aside }: { title?: ReactNode; note?: ReactNode; children?: ReactNode; className?: string; aside?: ReactNode }) {
  return (
    <section className={`wf-panel ${className}`}>
      {(title || aside) && (
        <header className="wf-head">
          <div>{title && <h4 dir="auto">{title}</h4>}{note && <p dir="auto">{note}</p>}</div>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

export const Tick = ({ on = true }: { on?: boolean }) => (
  <svg className={`wf-tick${on ? ' on' : ''}`} viewBox="0 0 20 20" aria-hidden><rect x="1.5" y="1.5" width="17" height="17" rx="5.5" /><path d="M6 10.4l2.7 2.7L14.2 7.4" /></svg>
);
export const Mark = ({ kind }: { kind: 'plus' | 'minus' | 'check' | 'cross' | 'chevron' | 'copy' | 'arrow' | 'next' | 'prev' | 'flip' | 'x' }) => {
  const d = {
    plus: 'M10 5v10M5 10h10', minus: 'M5 10h10', check: 'M5 10.5l3.4 3.4L15 7', cross: 'M6 6l8 8M14 6l-8 8', x: 'M6 6l8 8M14 6l-8 8', chevron: 'M7 5l5 5-5 5',
    copy: 'M7.5 7.5V5.2c0-.7.5-1.2 1.2-1.2h6.1c.7 0 1.2.5 1.2 1.2v6.1c0 .7-.5 1.2-1.2 1.2h-2.3M5.2 7.5h6.1c.7 0 1.2.5 1.2 1.2v6.1c0 .7-.5 1.2-1.2 1.2H5.2c-.7 0-1.2-.5-1.2-1.2V8.700c0-.7.5-1.200 1.200-1.200z',
    arrow: 'M6 14l8-8M7.500 6H14v6.500', next: 'M5 10h10M11 6l4 4-4 4', prev: 'M15 10H5M9 6l-4 4 4 4', flip: 'M4.500 8a6 6 0 0 1 11-1.500M15.500 12a6 6 0 0 1-11 1.500M15.800 3.500v3.200h-3.200M4.200 16.500v-3.200h3.200',
  }[kind];
  return <svg className={`wf-i${/chevron|arrow|next|prev/.test(kind) ? ' turns' : ''}`} viewBox="0 0 20 20" aria-hidden><path d={d} /></svg>;
};

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* plain http: use the older way */ }
  const a = document.createElement('textarea');
  a.value = text;
  a.style.cssText = 'position:fixed;opacity:0';
  document.body.append(a);
  a.select();
  const ok = document.execCommand('copy');
  a.remove();
  return ok;
}
export function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, set] = useState(false);
  return (
    <button type="button" className="wf-btn ghost" onClick={async () => { if (await copyText(text)) { set(true); setTimeout(() => set(false), 1600); } }}>
      <Mark kind={done ? 'check' : 'copy'} /><T>{done ? 'Copied' : label}</T>
    </button>
  );
}

export { defineComponent, z };
