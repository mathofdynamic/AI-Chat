import { ImagePlus } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { color, H, palette, themeOf, W, type DeckTheme } from '../../shared/deck';
import type { DeckData, El, Slide } from '../../shared/files';
import { Chart } from './Chart';
import { ICON } from './icons';
import { Rich } from './rich';

export const FONT: Record<string, string> = { geist: "'Geist Variable','Vazirmatn Variable',system-ui,sans-serif", inter: "'Inter Variable','Vazirmatn Variable',system-ui,sans-serif", newsreader: "'Newsreader Variable','Vazirmatn Variable',Georgia,serif" };
export const bodyFont = (t: DeckTheme) => FONT[t.head === 'inter' ? 'inter' : 'geist']!;
/** Persian text takes its digits from the app's own digit font. */
const faFont = (f: string, rtl: boolean) => (rtl ? `FaDigits, 'Vazirmatn Variable', ${f}` : f);
export const textStyle = (e: Extract<El, { type: 'text' }>, t: DeckTheme, rtl = false): CSSProperties => ({ fontSize: e.size, fontWeight: e.weight ?? 400, fontFamily: faFont((e.font === 'head' ? FONT[t.head] : bodyFont(t))!, rtl), color: color(t, e.color) ?? t.ink, lineHeight: e.lh ?? 1.3, letterSpacing: `${e.track ?? 0}em`, textAlign: e.align });
export function chartLook(t: DeckTheme, w: number, rtl = false) { return { colors: palette(t), ink: t.ink, muted: t.muted, line: t.line, bg: t.bg, size: Math.max(13, Math.min(19, w / 46)), font: faFont(bodyFont(t), rtl) }; }

export function Element({ e, t, rtl, edit, live }: { e: El; t: DeckTheme; rtl: boolean; edit?: ReactNode; live?: boolean | undefined }) {
  const c = (x?: string) => color(t, x);
  if (e.type === 'text') return <div className={`sl-text${e.font === 'head' ? ' is-head' : ''}`} dir={rtl ? 'rtl' : 'ltr'} style={{ ...textStyle(e, t, rtl), justifyContent: e.valign === 'middle' ? 'center' : e.valign === 'bottom' ? 'flex-end' : 'flex-start', ...(e.fill && { background: c(e.fill), padding: '0.35em 0.6em' }), borderRadius: e.radius }}>{edit ?? <div className="sl-words"><Rich text={e.text} strong={c(e.strong)} /></div>}</div>;
  if (e.type === 'shape') {
    if (e.shape === 'line' || e.shape === 'arrow') { const s = c(e.stroke) ?? t.ink, w = e.sw ?? 2, id = `a${e.id}`; return <svg className="sl-line" width={Math.max(1, e.w)} height={Math.max(1, e.h)} overflow="visible"><defs><marker id={id} viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" fill={s} /></marker></defs><line x1={rtl && e.shape === 'arrow' ? e.w : 0} y1={0} x2={rtl && e.shape === 'arrow' ? 0 : e.w} y2={e.h} stroke={s} strokeWidth={w} markerEnd={e.shape === 'arrow' ? `url(#${id})` : undefined} /></svg>; }
    return <div className="sl-shape" style={{ background: c(e.fill), boxShadow: e.stroke ? `inset 0 0 0 ${e.sw ?? 2}px ${c(e.stroke)}` : undefined, borderRadius: e.shape === 'ellipse' ? '50%' : e.shape === 'round' ? e.radius ?? 16 : e.radius ?? 0 }} />;
  }
  if (e.type === 'image') return e.src ? <img className="sl-img" src={e.src} alt={e.alt ?? ''} draggable={false} style={{ objectFit: e.fit ?? 'cover', borderRadius: e.radius }} /> : <div className="sl-want" style={{ borderRadius: e.radius, color: t.muted, background: t.dark ? '#ffffff0d' : '#0b0d1209' }}>{live !== undefined && <><ImagePlus /><span dir="auto">{e.alt || 'Picture'}</span></>}</div>;
  if (e.type === 'chart') return <Chart spec={e.chart} w={e.w} h={e.h} look={chartLook(t, e.w, rtl)} rtl={rtl} move={!!live} />;
  if (e.type === 'icon') { const I = ICON[e.name] ?? ICON.star!; return <I width="100%" height="100%" strokeWidth={1.7} color={c(e.color) ?? t.accent} />; }
  return edit ? <>{edit}</> : <TableEl e={e} t={t} rtl={rtl} />;
}
export function TableEl({ e, t, rtl, onCell }: { e: Extract<El, { type: 'table' }>; t: DeckTheme; rtl: boolean; onCell?: (r: number, c: number, v: string) => void }) {
  const cell = (r: number, c: number, v: string) => (onCell ? { contentEditable: 'plaintext-only' as any, suppressContentEditableWarning: true, onBlur: (x: React.FocusEvent<HTMLElement>) => { const n = x.currentTarget.innerText.trim(); if (n !== v) onCell(r, c, n); }, onPointerDown: (x: React.PointerEvent) => x.stopPropagation(), onKeyDown: (x: React.KeyboardEvent<HTMLElement>) => { x.stopPropagation(); if (x.key === 'Escape' || (x.key === 'Enter' && !x.shiftKey)) { x.preventDefault(); x.currentTarget.blur(); } } } : {});
  return <table className="sl-table" dir={rtl ? 'rtl' : 'ltr'} style={{ fontSize: e.size, fontFamily: faFont(bodyFont(t), rtl), color: t.ink, '--sl': t.line } as any}>{e.columns.length > 0 && <thead><tr>{e.columns.map((x, i) => <th key={i} style={{ color: t.muted }} dir="auto" {...cell(-1, i, x)}>{x}</th>)}</tr></thead>}<tbody>{e.rows.map((r, k) => <tr key={k}>{r.map((x, i) => <td key={i} dir="auto" style={{ fontWeight: i ? 400 : 550, textAlign: 'start' }} {...cell(k, i, x)}>{x}</td>)}</tr>)}</tbody></table>;
}
export const box = (e: El): CSSProperties => ({ left: e.x, top: e.y, width: e.w, height: e.h, opacity: e.opacity });

/** One slide at its own size (1280 by 720), scaled to the given width. */
export const SlideView = memo(function SlideView({ s, deck, width, still = true }: { s: Slide; deck: Pick<DeckData, 'theme' | 'accent' | 'dir'>; width: number; still?: boolean }) {
  const t = themeOf(deck), rtl = deck.dir === 'rtl', k = width / W, bg = color(t, s.bg) ?? t.bg;
  return <div className="sl" dir="ltr" style={{ width, height: H * k, background: bg }}><div className={`sl-in${rtl ? ' fa' : ''}${still ? '' : ' does-enter'}`} style={{ transform: `scale(${k})` }}>{s.elements.map((e, i) => <div key={e.id} className={`sl-el${e.deco ? ' is-deco' : ''}`} style={{ ...box(e), '--i': i } as any}><Element e={e} t={t} rtl={rtl} live={still ? undefined : true} /></div>)}</div></div>;
});
export function useWidth<T extends HTMLElement>() { const ref = useRef<T>(null), [w, set] = useState({ w: 0, h: 0 }); useLayoutEffect(() => { const e = ref.current; if (!e) return; const f = () => set((o) => (o.w === e.clientWidth && o.h === e.clientHeight ? o : { w: e.clientWidth, h: e.clientHeight })), o = new ResizeObserver(f); o.observe(e); f(); return () => o.disconnect(); }, []); return [ref, w.w, w.h] as const; }
