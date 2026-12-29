/** Presentations: looks, and the layouts that turn "what a slide says" into placed, editable elements. */
import type { ChartSpec, DeckData, El, Slide } from './files';

export const W = 1280, H = 720;
export interface DeckTheme { id: string; name: string; head: 'geist' | 'newsreader' | 'inter'; dark: boolean; cover: 'rings' | 'orbit' | 'frame' | 'flood' | 'mosaic' | 'bars'; bg: string; surface: string; ink: string; muted: string; line: string; accent: string; onAccent: string }
export const THEMES: DeckTheme[] = [
  { id: 'ink', name: 'Ink', head: 'geist', dark: false, cover: 'rings', bg: '#ffffff', surface: '#f2f4f8', ink: '#0b0d12', muted: '#565d6b', line: '#dde1e8', accent: '#2563ff', onAccent: '#ffffff' },
  { id: 'night', name: 'Night', head: 'geist', dark: true, cover: 'orbit', bg: '#0b0d12', surface: '#171a21', ink: '#f3f5f9', muted: '#a3abba', line: '#2b303b', accent: '#5f8dff', onAccent: '#0b0d12' },
  { id: 'paper', name: 'Paper', head: 'newsreader', dark: false, cover: 'frame', bg: '#faf8f3', surface: '#efece3', ink: '#1d201b', muted: '#62665c', line: '#d9d5c8', accent: '#1f6b4a', onAccent: '#ffffff' },
  { id: 'signal', name: 'Signal', head: 'inter', dark: false, cover: 'flood', bg: '#ffffff', surface: '#f6f3f1', ink: '#17110e', muted: '#665d58', line: '#e6dfdb', accent: '#e5391b', onAccent: '#ffffff' },
  { id: 'slate', name: 'Slate', head: 'inter', dark: false, cover: 'mosaic', bg: '#eef2f5', surface: '#ffffff', ink: '#0f1f2a', muted: '#526470', line: '#d2dbe2', accent: '#0b6e86', onAccent: '#ffffff' },
  { id: 'volt', name: 'Volt', head: 'geist', dark: true, cover: 'bars', bg: '#10130f', surface: '#1b2019', ink: '#f2f6ee', muted: '#a5ae9d', line: '#2f362b', accent: '#c4f04d', onAccent: '#10130f' },
];
export const themeOf = (d: Pick<DeckData, 'theme' | 'accent'>): DeckTheme => {
  const t = THEMES.find((x) => x.id === d.theme) ?? THEMES[0]!;
  return d.accent ? { ...t, accent: d.accent, onAccent: light(d.accent) ? '#0b0d12' : '#ffffff' } : t;
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0) as [number, number, number];
export const light = (h: string) => { const [r, g, b] = rgb(h).map((v) => (v / 255) ** 2.2) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36; };
export const mix = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v * k + y[i]! * (1 - k)).toString(16).padStart(2, '0')).join('')}`; };
/** Colours are stored by role, so a deck can change its look without touching a slide. */
export const ROLES = ['ink', 'muted', 'accent', 'onAccent', 'bg', 'surface', 'line', 'soft', 'deep'] as const;
export function color(t: DeckTheme, c?: string): string | undefined {
  if (!c || c === 'none') return undefined;
  if (c[0] === '#') return /^#[0-9a-f]{3}$/i.test(c) ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c.slice(0, 7);
  if (c === 'soft') return mix(t.accent, t.bg, t.dark ? 0.2 : 0.11);
  if (c === 'deep') return mix(t.accent, '#000000', 0.82);
  return (t as any)[c] ?? t.ink;
}
/** Series colours: the accent first, then neutrals and hues that stay apart from it. */
export const palette = (t: DeckTheme) => [t.accent, t.dark ? '#e7ab4c' : '#d9730d', t.dark ? '#3fc3aa' : '#0d9b86', t.dark ? '#a58af5' : '#7a52e0', t.dark ? '#ef8bbb' : '#c2367e', mix(t.ink, t.bg, 0.45)];

/* ---------- how much room words take ---------- */
const wide = (s: string) => [...s].reduce((n, c) => n + (/[\u3000-\u9fff\uac00-\ud7af]/.test(c) ? 1 : /[A-Z0-9%$MW@]/.test(c) ? 0.65 : /[il.,:;'|! ]/.test(c) ? 0.29 : /[\u0590-\u08ff]/.test(c) ? 0.47 : 0.535), 0);
export const bare = (s: string) => s.replace(/\*\*|__|(?<!\*)\*(?!\*)/g, '');
/** `bold` is true for headlines, or a number for a headline font that runs narrower. */
export function textLines(text: string, size: number, w: number, bold: boolean | number = false) {
  // Measured against the real fonts: heavy headlines are set tighter, which makes Latin ones a little narrower.
  const k = bold && !/[\u0590-\u08ff]/.test(text) ? (typeof bold === 'number' ? bold : 0.97) : 1.01;
  let n = 0;
  for (const p of bare(text).split('\n')) {
    let used = 0, lines = 1;
    for (const word of p.split(/\s+/)) { const x = (wide(word) + 0.29) * size * k; if (used && used + x - 0.29 * size > w) { lines++; used = 0; } used += x; }
    n += lines;
  }
  return n;
}
export const textHeight = (text: string, size: number, w: number, lh = 1.3, bold: boolean | number = false) => textLines(text, size, w, bold) * size * lh;
/** The largest size at which the words fit. */
export function fitSize(text: string, w: number, h: number, max: number, min: number, lh = 1.3, bold: boolean | number = false) {
  const long = Math.max(0, ...bare(text).split(/\s+/).map(wide));
  for (let s = max; s > min; s -= s > 40 ? 2 : 1) if (long * s <= w && textHeight(text, s, w, lh, bold) <= h) return s;
  return min;
}

/* ---------- layouts ---------- */
export const ICONS = ['activity', 'alarm', 'anchor', 'award', 'bank', 'battery', 'bell', 'book', 'brain', 'briefcase', 'building', 'bulb', 'calendar', 'camera', 'car', 'cart', 'chart', 'chat', 'check', 'clock', 'cloud', 'code', 'coffee', 'compass', 'cpu', 'database', 'dollar', 'eye', 'factory', 'file', 'flag', 'flame', 'flask', 'gift', 'globe', 'graduation', 'hand', 'heart', 'home', 'key', 'layers', 'leaf', 'link', 'lock', 'mail', 'map', 'megaphone', 'mic', 'money', 'mountain', 'music', 'palette', 'phone', 'pin', 'plane', 'puzzle', 'recycle', 'repeat', 'rocket', 'scale', 'search', 'settings', 'shield', 'ship', 'sparkles', 'sprout', 'star', 'stethoscope', 'sun', 'target', 'tool', 'train', 'trend', 'trophy', 'truck', 'user', 'users', 'utensils', 'wallet', 'water', 'wifi', 'zap'];
export const LAYOUTS = ['title', 'section', 'statement', 'bullets', 'columns', 'cards', 'numbers', 'chart', 'table', 'image', 'full', 'quote', 'timeline', 'steps', 'compare', 'agenda', 'closing', 'free'];
export interface Point { title?: string; text?: string; icon?: string; value?: string }
export interface SlideIdea {
  layout?: string; kicker?: string; title?: string; subtitle?: string; text?: string; points?: (string | Point)[]; chart?: ChartSpec; table?: { columns: string[]; rows: (string | number)[][] };
  image?: string; picture?: string; quote?: string; by?: string; notes?: string; elements?: Partial<El>[]; bg?: string; meta?: string;
}
type T = Extract<El, { type: 'text' }>;
const s = (x: unknown): string => (x == null ? '' : typeof x === 'object' ? '' : String(x));
const list = (x: unknown): Point[] => (Array.isArray(x) ? x : []).filter((p) => p != null && p !== '').map((p) => {
  if (typeof p !== 'object') { const m = s(p).match(/^\*\*(.+?)\*\*[:.\s–—-]*(.*)$/s); return m ? { title: m[1]!, text: m[2]! } : { text: s(p) }; }
  return { title: s(p.title ?? p.name ?? p.label ?? p.heading), text: s(p.text ?? p.description ?? p.detail ?? (Array.isArray(p.points) ? p.points.map((q: unknown) => `- ${s(q)}`).join('\n') : '')), icon: s(p.icon), value: s(p.value ?? p.date ?? p.when) };
});

export function layout(idea: SlideIdea, theme: DeckTheme, rtl: boolean, index: number, mint: () => string): Slide {
  const out: El[] = [], M = 84, CW = W - M * 2;
  const put = (e: Record<string, unknown>) => { out.push({ id: mint(), ...e } as unknown as El); return out[out.length - 1]!; };
  const text = (x: number, y: number, w: number, h: number, t: string, o: Partial<T> = {}) => (t.trim() ? put({ type: 'text', x, y, w, h, text: t.trim(), size: 20, color: 'ink', align: 'start', valign: 'top', ...o }) : undefined);
  const shape = (kind: string, x: number, y: number, w: number, h: number, o: Record<string, unknown> = {}) => put({ type: 'shape', shape: kind, x, y, w, h, ...o });
  const picture = (x: number, y: number, w: number, h: number, radius = 14) => put({ type: 'image', x, y, w, h, fit: 'cover', radius, ...(idea.image && { src: idea.image }), alt: s(idea.picture) || s(idea.title) });
  const kind = LAYOUTS.includes(s(idea.layout)) ? s(idea.layout) : idea.chart ? 'chart' : idea.table ? 'table' : idea.quote ? 'quote' : idea.elements ? 'free' : idea.points ? 'bullets' : index === 0 ? 'title' : 'statement';
  const pts = list(idea.points), title = s(idea.title), serif = theme.head === 'newsreader', hw = serif ? 500 : 650, hb = serif ? 0.88 : true, track = serif ? -0.015 : -0.03;
  const head = (w = CW, x = M, max = 42) => {
    let y = 62;
    if (idea.kicker) { text(x, y, w, 26, s(idea.kicker), { size: 17, weight: 600, color: 'accent' }); y += 32; }
    if (!title) return y + 20;
    const size = fitSize(title, w, max * 2.3, max, 26, 1.12, hb), h = textHeight(title, size, w, 1.12, hb);
    text(x, y, w, Math.ceil(h) + 4, title, { size, weight: hw, font: 'head', lh: 1.12, track });
    y += h;
    if (idea.subtitle) { const ss = 20, sh = textHeight(s(idea.subtitle), ss, w, 1.4); text(x, y + 10, w, sh + 4, s(idea.subtitle), { size: ss, color: 'muted', lh: 1.4 }); y += sh + 10; }
    return Math.max(y + 34, 158);
  };
  const cover = (flood: boolean) => {
    const c = flood ? 'onAccent' : 'accent';
    if (theme.cover === 'rings') { for (let i = 0; i < 5; i++) shape('ellipse', 830 + i * 42, 60 + i * 42, 600 - i * 84, 600 - i * 84, { stroke: c, sw: 1.5, opacity: 0.28 + i * 0.14, deco: true }); shape('ellipse', 1067, 297, 126, 126, { fill: c, deco: true }); }
    if (theme.cover === 'orbit') { shape('ellipse', 760, -60, 840, 840, { stroke: flood ? c : 'line', sw: 1.5, deco: true }); shape('ellipse', 900, 80, 560, 560, { stroke: flood ? c : 'line', sw: 1.5, deco: true }); shape('ellipse', 1040, 220, 280, 280, { fill: c, deco: true }); shape('ellipse', 886, 214, 44, 44, { fill: flood ? c : 'ink', deco: true }); shape('ellipse', 1000, -2, 22, 22, { fill: c, opacity: 0.7, deco: true }); }
    if (theme.cover === 'frame') { shape('rect', 36, 36, W - 72, H - 72, { stroke: flood ? c : 'ink', sw: 1.5, opacity: 0.75, deco: true }); shape('rect', 46, 46, W - 92, H - 92, { stroke: flood ? c : 'ink', sw: 0.75, opacity: 0.4, deco: true }); }
    if (theme.cover === 'flood') { shape('ellipse', 800, 170, 760, 760, { fill: 'deep', opacity: 0.55, deco: true }); shape('ellipse', 1010, -120, 330, 330, { fill: 'onAccent', opacity: 0.16, deco: true }); }
    if (theme.cover === 'mosaic') { const k = [[0, 0, 1], [1, 0, 0.35], [2, 1, 0.8], [1, 2, 0.18], [2, 3, 0.45], [0, 3, 0.65], [2, 0, 0.12], [0, 2, 0.28], [1, 3, 0.9], [2, 2, 0.24]] as const; for (const [cx, cy, o] of k) shape(cx === 2 && cy === 1 ? 'ellipse' : 'rect', 740 + cx * 180, cy * 180, 180, 180, { fill: c, opacity: o, deco: true }); }
    if (theme.cover === 'bars') { [0.28, 0.46, 0.38, 0.62, 0.8, 0.7, 1].forEach((k, i) => shape('rect', 760 + i * 75, H - 640 * k, 58, 640 * k, { fill: c, opacity: 0.25 + k * 0.75, deco: true })); }
  };
  let bg = 'bg';

  if (kind === 'title') {
    const flood = theme.cover === 'flood', ink = flood ? 'onAccent' : 'ink', framed = theme.cover === 'frame', w = framed ? 960 : 640, x = framed ? 160 : M, a = framed ? 'center' : 'start';
    if (flood) bg = 'accent';
    if (idea.image) { bg = 'bg'; picture(W / 2 + 60, 0, W / 2 - 60, H, 0); } else cover(false);
    const col = idea.image ? 'ink' : ink, tw = idea.image ? 540 : w;
    const size = fitSize(title, tw, 300, 78, 40, 1.04, hb), th = textHeight(title, size, tw, 1.04, hb), sub = s(idea.subtitle), subh = sub ? textHeight(sub, 24, tw, 1.4) + 24 : 0, y = Math.max(110, (H - th - subh) / 2 - 10);
    if (idea.kicker) text(x, y - 46, tw, 30, s(idea.kicker), { size: 19, weight: 600, color: flood && !idea.image ? 'onAccent' : 'accent', align: a });
    text(x, y, tw, th + 8, title, { size, weight: hw, font: 'head', color: col, lh: 1.04, track: track - 0.01, align: a });
    text(x, y + th + 24, tw, subh, sub, { size: 24, color: flood && !idea.image ? 'onAccent' : 'muted', lh: 1.4, align: a });
    text(x, H - 104, tw, 30, s(idea.meta || idea.by), { size: 17, color: flood && !idea.image ? 'onAccent' : 'muted', align: a });
  } else if (kind === 'section' || kind === 'closing') {
    bg = 'accent';
    if (theme.cover !== 'flood') cover(true); else shape('ellipse', 800, 170, 760, 760, { fill: 'deep', opacity: 0.55, deco: true });
    const framed = theme.cover === 'frame', x = framed ? 160 : M, w = framed ? 960 : 640, a = framed ? 'center' : 'start', size = fitSize(title, w, 270, kind === 'closing' ? 74 : 68, 36, 1.06, hb), th = textHeight(title, size, w, 1.06, hb), sub = [s(idea.subtitle || idea.text), ...pts.map((p) => [p.title, p.text].filter(Boolean).join(': '))].filter(Boolean).join('\n'), y = Math.max(100, (H - th - (sub ? 90 : 0)) / 2);
    text(x, y - 48, w, 30, s(idea.kicker), { size: 19, weight: 600, color: 'onAccent', align: a });
    text(x, y, w, th + 8, title, { size, weight: hw, font: 'head', color: 'onAccent', lh: 1.06, track, align: a });
    text(x, y + th + 22, w, Math.max(60, textHeight(sub, 23, w, 1.45)), sub, { size: 23, color: 'onAccent', lh: 1.45, align: a });
    text(x, H - 104, w, 30, s(idea.meta || idea.by), { size: 17, color: 'onAccent', align: a });
  } else if (kind === 'statement') {
    const t = title || s(idea.text), rest = title ? s(idea.text || idea.subtitle) : s(idea.subtitle), size = fitSize(t, 1010, 330, 68, 34, 1.12, hb), th = textHeight(t, size, 1010, 1.12, hb), rh = rest ? textHeight(rest, 24, 860, 1.45) + 30 : 0, y = (H - th - rh) / 2;
    text(M, y - 48, 900, 30, s(idea.kicker), { size: 18, weight: 600, color: 'accent' });
    text(M, y, 1010, th + 8, t, { size, weight: hw, font: 'head', lh: 1.12, track });
    text(M, y + th + 30, 860, rh, rest, { size: 24, color: 'muted', lh: 1.45 });
  } else if (kind === 'bullets') {
    const pic = !!(idea.image || idea.picture), lw = pic ? 560 : 400, items = pts.length ? pts : list(s(idea.text).split('\n'));
    if (pic) {
      picture(W / 2 + 90, 0, W / 2 - 90, H, 0);
      const top = head(lw), h = H - 70 - top, each = h / Math.max(1, items.length), body = items.map((p) => (p.title ? `**${p.title}**${p.text ? `\n${p.text}` : ''}` : p.text!)), fs = Math.min(23, ...body.map((b) => fitSize(b, lw, each - 14, 23, 13, 1.38)));
      let y = top; const hs = body.map((b) => textHeight(b, fs, lw, 1.38)), gap = Math.min(30, Math.max(8, (h - hs.reduce((a, b) => a + b, 0)) / Math.max(1, items.length)));
      body.forEach((b, i) => { text(M, y, lw, hs[i]! + 6, b, { size: fs, lh: 1.38, color: items[i]!.title ? 'muted' : 'ink', strong: 'ink' } as any); y += hs[i]! + gap; });
    } else {
      const tw = lw, ts = fitSize(title, tw, 330, 46, 26, 1.1, hb); let ty = 84;
      if (idea.kicker) { text(M, ty, tw, 26, s(idea.kicker), { size: 17, weight: 600, color: 'accent' }); ty += 36; }
      const th = textHeight(title, ts, tw, 1.1, hb); text(M, ty, tw, th + 6, title, { size: ts, weight: hw, font: 'head', lh: 1.1, track });
      text(M, ty + th + 18, tw - 30, 200, s(idea.subtitle || (pts.length ? idea.text : '')), { size: 19, color: 'muted', lh: 1.45 });
      const x = 560, w = W - M - x, avail = H - 84 * 2, n = Math.max(1, items.length), pad = Math.min(24, (avail / n) * 0.18), body = items.map((p) => (p.title ? `**${p.title}**${p.text ? `\n${p.text}` : ''}` : p.text!)), fs = Math.min(27, ...body.map((b) => fitSize(b, w, avail / n - pad * 2, 27, 13, 1.36)));
      const hs = body.map((b) => textHeight(b, fs, w, 1.36)), slack = Math.max(0, avail - hs.reduce((a, b) => a + b + pad * 2, 0)), grow = Math.min(22, slack / n / 2), total = hs.reduce((a, b) => a + b + (pad + grow) * 2, 0);
      let y = Math.max(84 - pad, (H - total) / 2);
      body.forEach((b, i) => { if (i) shape('line', x, y, w, 0, { stroke: 'line', sw: 1.5, deco: true }); text(x, y + pad + grow, w, hs[i]! + 6, b, { size: fs, lh: 1.36, color: items[i]!.title ? 'muted' : 'ink', strong: 'ink' } as any); y += hs[i]! + (pad + grow) * 2; });
    }
  } else if (kind === 'columns') {
    const top = head(), n = Math.min(4, Math.max(1, pts.length)), gap = 48, w = (CW - gap * (n - 1)) / n, h = H - 70 - top, ts = Math.min(26, ...pts.map((p) => fitSize(p.title ?? '', w, 66, 26, 17, 1.2, hb))), th = Math.max(0, ...pts.map((p) => (p.title ? textHeight(p.title, ts, w, 1.2, hb) : 0))), icons = pts.some((p) => p.icon), fs = Math.min(24, ...pts.map((p) => fitSize(p.text ?? '', w, h - th - (icons ? 90 : 30), 24, 13, 1.48))), tall = (icons ? 60 : 0) + th + 12 + Math.max(0, ...pts.map((p) => textHeight(p.text ?? '', fs, w, 1.48))), y0 = top + Math.max(0, (h - tall) * 0.42);
    pts.slice(0, 4).forEach((p, i) => { const x = M + i * (w + gap); let y = y0; if (icons) { if (p.icon) put({ type: 'icon', name: p.icon, x, y, w: 44, h: 44, color: 'accent' }); y += 60; } text(x, y, w, th + 6, p.title ?? '', { size: ts, weight: 600, font: 'head', lh: 1.2, track: -0.01 }); text(x, y + th + 12, w, Math.max(30, H - 60 - y - th), p.text ?? '', { size: fs, color: 'muted', lh: 1.48 }); });
  } else if (kind === 'cards') {
    const top = head(), items = pts.slice(0, 8), n = Math.max(1, items.length), cols = n <= 3 ? n : n === 4 ? 2 : n <= 6 ? 3 : 4, rows = Math.ceil(n / cols), gap = 20, w = (CW - gap * (cols - 1)) / cols, h = Math.min(rows === 1 ? 360 : 260, (H - 64 - top - gap * (rows - 1)) / rows), t0 = top + Math.max(0, (H - 64 - top - h * rows - gap * (rows - 1)) * 0.4), pad = 26, inner = w - pad * 2, icon = items.some((p) => p.icon) && h > 150, side = rows > 1 && cols <= 2 && icon, tx = side ? 66 : 0, iy = icon && !side ? 58 : 0;
    const ts = Math.min(23, ...items.map((p) => fitSize(p.title ?? '', inner - tx, 58, 23, 15, 1.2, hb))), th = Math.max(0, ...items.map((p) => (p.title ? textHeight(p.title, ts, inner - tx, 1.2, hb) : 0))), fs = Math.min(22, ...items.map((p) => fitSize(p.text ?? '', inner - tx, h - pad * 2 - iy - th - 12, 22, 12, 1.42)));
    items.forEach((p, i) => { const last = Math.floor(i / cols) === rows - 1, short = last ? n - (rows - 1) * cols : cols, ww = (CW - gap * (short - 1)) / short, x = M + (i % cols) * ((last ? ww : w) + gap), y = t0 + Math.floor(i / cols) * (h + gap), iw = (last ? ww : w) - pad * 2; shape('round', x, y, last ? ww : w, h, { fill: 'surface', radius: 16 }); if (icon) put({ type: 'icon', name: p.icon || 'check', x: x + pad, y: y + pad, w: 38, h: 38, color: 'accent' }); text(x + pad + tx, y + pad + iy, iw - tx, th + 6, p.title ?? '', { size: ts, weight: 600, font: 'head', lh: 1.2, track: -0.01 }); text(x + pad + tx, y + pad + iy + (p.title ? th + 10 : 0), iw - tx, h - pad * 2 - iy - th - 8, p.text ?? '', { size: fs, color: 'muted', lh: 1.42 }); });
  } else if (kind === 'numbers') {
    const top = head(), items = pts.slice(0, 4), n = Math.max(1, items.length), gap = 40, w = (CW - gap * (n - 1)) / n, vs = Math.min(104, ...items.map((p) => fitSize(p.value || p.title || '', w, 120, 104, 34, 1, hb))), y = top + (H - 70 - top) / 2 - vs * 0.9;
    items.forEach((p, i) => { const x = M + i * (w + gap), v = p.value || p.title || '', label = p.value ? p.title ?? '' : ''; text(x, y, w, vs * 1.12, v, { size: vs, weight: hw, font: 'head', color: i === 0 ? 'accent' : 'ink', lh: 1, track: -0.045 }); let ly = y + vs * 1.12 + 16; if (label) { const lh = textHeight(label, 21, w, 1.25, hb); text(x, ly, w, lh + 4, label, { size: 21, weight: 600, lh: 1.25 }); ly += lh + 8; } text(x, ly, w, H - 50 - ly, p.text ?? '', { size: fitSize(p.text ?? '', w, H - 60 - ly, 20, 13, 1.42), color: 'muted', lh: 1.42 }); });
  } else if (kind === 'chart' && idea.chart) {
    const top = head(), side = s(idea.text) || pts.map((p) => (p.title ? `**${p.title}**\n${p.text}` : p.text)).join('\n\n'), w = side ? 770 : CW, h = H - 62 - top;
    put({ type: 'chart', x: M, y: top, w, h, chart: idea.chart });
    if (side) text(M + w + 50, top, CW - w - 50, h, side, { size: fitSize(side, CW - w - 50, h, 23, 13, 1.45), color: 'muted', strong: 'ink', lh: 1.45, valign: 'middle' } as any);
  } else if (kind === 'table' && idea.table) {
    const top = head(), n = (idea.table.rows?.length ?? 0) + 1, room = H - 64 - top, rh = Math.min(76, room / n), y = top + (room - rh * n) * 0.3;
    put({ type: 'table', x: M, y, w: CW, h: rh * n, columns: (idea.table.columns ?? []).map(s), rows: (idea.table.rows ?? []).map((r) => (Array.isArray(r) ? r.map(s) : [])), size: Math.max(12, Math.min(25, rh * 0.36)) });
  } else if (kind === 'image') {
    picture(W / 2 + 20, 48, W / 2 - 20 - 48, H - 96, 18);
    const w = 500, body = s(idea.text) || pts.map((p) => (p.title ? `**${p.title}**: ${p.text}` : `- ${p.text}`)).join('\n'), ts = fitSize(title, w, 230, 50, 28, 1.1, hb), th = textHeight(title, ts, w, 1.1, hb), sub = s(idea.subtitle), sh = sub ? textHeight(sub, 21, w, 1.4) + 14 : 0, bs = fitSize(body, w, H - 200 - th - sh, 21, 13, 1.5), bh = body ? textHeight(body, bs, w, 1.5) + 24 : 0;
    let y = Math.max(96, (H - th - sh - bh) / 2);
    if (idea.kicker) text(M, y - 40, w, 26, s(idea.kicker), { size: 17, weight: 600, color: 'accent' });
    text(M, y, w, th + 6, title, { size: ts, weight: hw, font: 'head', lh: 1.1, track }); y += th; if (sub) { text(M, y + 14, w, sh, sub, { size: 21, lh: 1.4 }); y += sh; } text(M, y + 24, w, bh, body, { size: bs, color: 'muted', lh: 1.5 });
  } else if (kind === 'full') {
    picture(0, 0, W, H, 0); shape('rect', 0, 0, W, H, { fill: '#000000', opacity: 0.5, deco: true });
    const ts = fitSize(title, 900, 260, 72, 34, 1.06, hb), th = textHeight(title, ts, 900, 1.06, hb), sub = s(idea.subtitle || idea.text), sh = sub ? textHeight(sub, 23, 780, 1.4) + 18 : 0, y = H - 80 - th - sh;
    text(M, y, 900, th + 6, title, { size: ts, weight: hw, font: 'head', color: '#ffffff', lh: 1.06, track }); text(M, y + th + 18, 780, sh, sub, { size: 23, color: '#ffffff', lh: 1.4 });
  } else if (kind === 'quote') {
    const q = s(idea.quote) || s(idea.text) || title, w = 1000, size = fitSize(q, w, 340, 54, 26, 1.24), h = textHeight(q, size, w, 1.24), y = (H - h) / 2 - 10;
    text(M - 6, y - 122, 200, 116, rtl ? '»' : '“', { size: 116, font: 'head', weight: 600, color: 'accent', lh: 1 });
    text(M, y, w, h + 8, q, { size, font: 'head', weight: serif ? 400 : 500, lh: 1.24, track: -0.02 }); text(M, y + h + 28, w, 34, s(idea.by), { size: 20, color: 'muted' });
  } else if (kind === 'timeline') {
    const top = head(), items = pts.slice(0, 6), n = Math.max(1, items.length), gap = 26, w = (CW - gap * (n - 1)) / n, y = top + Math.min(130, (H - top) * 0.24);
    if (n > 1) shape('line', M + 9, y + 9, (w + gap) * (n - 1), 0, { stroke: 'accent', sw: 2, opacity: 0.45, deco: true });
    const ts = Math.min(23, ...items.map((p) => fitSize(p.title ?? '', w, 84, 23, 14, 1.2, hb))), th = Math.max(0, ...items.map((p) => (p.title ? textHeight(p.title, ts, w, 1.2, hb) : 0))), fs = Math.min(20, ...items.map((p) => fitSize(p.text ?? '', w, H - 60 - y - 84 - th, 20, 12, 1.42)));
    items.forEach((p, i) => { const x = M + i * (w + gap); shape('ellipse', x, y, 18, 18, { fill: 'accent', deco: true }); text(x, y + 38, w, 26, p.value ?? '', { size: 17, weight: 600, color: 'accent' }); text(x, y + 68, w, th + 6, p.title ?? '', { size: ts, weight: 600, font: 'head', lh: 1.2 }); text(x, y + 78 + th, w, H - 50 - y - 78 - th, p.text ?? '', { size: fs, color: 'muted', lh: 1.42 }); });
  } else if (kind === 'steps') {
    const top = head(), items = pts.slice(0, 5), n = Math.max(1, items.length), gap = 14, w = (CW - gap * (n - 1)) / n, room = H - 60 - top, drop = n > 1 ? Math.min(46, (room * 0.34) / (n - 1)) : 0, pad = 22, ts = Math.min(27, ...items.map((p) => fitSize(p.title ?? '', w - pad * 2, 80, 27, 14, 1.2, hb))), fs = Math.min(23, ...items.map((p, i) => fitSize(p.text ?? '', w - pad * 2, room - drop * (n - 1 - i) - 170, 23, 11, 1.4)));
    items.forEach((p, i) => { const x = M + i * (w + gap), y = top + drop * (n - 1 - i), on = i === n - 1, c = on ? 'onAccent' : 'ink', th = p.title ? textHeight(p.title, ts, w - pad * 2, 1.2, hb) : 0; shape('round', x, y, w, H - 60 - y, { fill: on ? 'accent' : 'surface', radius: 16 }); text(x + pad, y + 20, 80, 46, String(i + 1), { size: 36, weight: hw, font: 'head', color: on ? 'onAccent' : 'accent', lh: 1.1 }); text(x + pad, y + 76, w - pad * 2, th + 6, p.title ?? '', { size: ts, weight: 600, font: 'head', color: c, lh: 1.2 }); text(x + pad, y + 86 + th, w - pad * 2, H - 80 - y - 86 - th, p.text ?? '', { size: fs, color: on ? 'onAccent' : 'muted', lh: 1.4 }); });
  } else if (kind === 'compare') {
    const top = head(), items = pts.slice(0, 2), gap = 22, w = (CW - gap) / 2, room = H - 62 - top, pad = 38, fs = Math.min(27, ...items.map((p) => fitSize(p.text ?? '', w - pad * 2, room - 130, 27, 13, 1.5))), h = Math.min(room, Math.max(300, 138 + Math.max(0, ...items.map((p) => textHeight(p.text ?? '', fs, w - pad * 2, 1.5)))));
    const y0 = top + (room - h) * 0.4;
    items.forEach((p, i) => { const x = M + i * (w + gap), on = i === 1; shape('round', x, y0, w, h, { fill: on ? 'accent' : 'surface', radius: 18 }); text(x + pad, y0 + 32, w - pad * 2, 44, p.title ?? '', { size: fitSize(p.title ?? '', w - pad * 2, 40, 29, 17, 1.2, hb), weight: hw, font: 'head', color: on ? 'onAccent' : 'ink', lh: 1.2, track: -0.02 }); text(x + pad, y0 + 90, w - pad * 2, h - 110, p.text ?? '', { size: fs, color: on ? 'onAccent' : 'muted', lh: 1.5 }); });
  } else if (kind === 'agenda') {
    const tw = 380, ts = fitSize(title, tw, 200, 52, 30, 1.08, hb); text(M, 84, tw, textHeight(title, ts, tw, 1.08, hb) + 6, title, { size: ts, weight: hw, font: 'head', lh: 1.08, track }); text(M, 100 + textHeight(title, ts, tw, 1.08, hb), tw, 120, s(idea.subtitle), { size: 19, color: 'muted', lh: 1.45 });
    const n = Math.max(1, pts.length), x = 560, w = W - M - x, each = Math.min(104, (H - 150) / n), y0 = (H - each * n) / 2, fs = Math.min(26, each * 0.32);
    pts.forEach((p, i) => { const y = y0 + i * each; if (i) shape('line', x, y, w, 0, { stroke: 'line', sw: 1.5, deco: true }); text(x, y, 60, each, String(i + 1), { size: fs, weight: 600, font: 'head', color: 'accent', valign: 'middle' }); text(x + 66, y, w - 66 - (p.value ? 130 : 0), each, p.title && p.text ? `${p.title}\n${p.text}` : p.title || p.text || '', { size: p.title && p.text ? Math.min(fs, each * 0.25) : fs, lh: 1.32, weight: 500, valign: 'middle' }); text(W - M - 120, y, 120, each, p.value ?? '', { size: Math.min(18, fs), color: 'muted', align: 'end', valign: 'middle' }); });
  } else if (kind === 'free' || idea.elements) { head(); if (!idea.elements) text(M, 180, CW, 460, s(idea.text), { size: 22, lh: 1.5 }); } else { const top = head(); text(M, top, CW, H - 60 - top, s(idea.text) || pts.map((p) => `- ${[p.title, p.text].filter(Boolean).join(': ')}`).join('\n'), { size: 22, lh: 1.5 }); }
  if (rtl) for (const e of out) e.x = W - e.x - e.w;
  for (const e of idea.elements ?? []) { const c = cleanEl(e, mint); if (c) out.push(c); }
  const back = ROLES.includes(idea.bg as any) || /^#[0-9a-f]{6}$/i.test(s(idea.bg)) ? s(idea.bg) : bg;
  return { id: mint(), layout: kind, bg: back, elements: out.map((e) => ({ ...e, x: Math.round(e.x), y: Math.round(e.y), w: Math.round(e.w), h: Math.round(e.h) })), ...(idea.notes && { notes: s(idea.notes) }) };
}

const n0 = (x: unknown, d: number) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : d);
/** Accepts an element written by a model or a browser only when it is complete and sane. */
export function cleanEl(e: any, mint: () => string): El | null {
  if (!e || typeof e !== 'object') return null;
  const type = ['text', 'shape', 'image', 'chart', 'table', 'icon'].includes(e.type) ? e.type : e.text ? 'text' : null;
  if (!type || (type === 'chart' && !e.chart) || (type === 'table' && !Array.isArray(e.rows))) return null;
  const base = { ...e, type, id: s(e.id) || mint(), x: n0(e.x, 84), y: n0(e.y, 84), w: Math.max(type === 'shape' ? 0 : 8, n0(e.w, 400)), h: Math.max(type === 'shape' ? 0 : 8, n0(e.h, 80)) };
  if (type === 'text') return { ...base, text: s(e.text), size: Math.min(300, Math.max(8, n0(e.size, 20))), color: e.color ?? 'ink', align: ['start', 'center', 'end'].includes(e.align) ? e.align : e.align === 'left' ? 'start' : e.align === 'right' ? 'end' : 'start', valign: ['top', 'middle', 'bottom'].includes(e.valign) ? e.valign : 'top' };
  if (type === 'shape') return { ...base, shape: ['rect', 'round', 'ellipse', 'line', 'arrow'].includes(e.shape) ? e.shape : 'rect', ...(!e.fill && !e.stroke && (e.shape === 'line' || e.shape === 'arrow' ? { stroke: 'ink', sw: 2 } : { fill: 'surface' })) };
  if (type === 'icon') return { ...base, name: ICONS.includes(e.name) ? e.name : 'star', color: e.color ?? 'accent' };
  if (type === 'table') return { ...base, columns: (e.columns ?? []).map(s), rows: e.rows.map((r: unknown) => (Array.isArray(r) ? r.map(s) : [])), size: n0(e.size, 16) };
  return base;
}
