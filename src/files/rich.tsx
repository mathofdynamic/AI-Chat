import type { ReactNode } from 'react';

/** Text on slides is stored as plain lines with **bold**, *italic* and "- " bullets: easy for a model to write, easy to export. */
export interface Run { text: string; b?: boolean; i?: boolean }
export function runs(line: string): Run[] {
  const out: Run[] = [];
  let b = false, i = false, hold = '';
  const push = () => { if (hold) out.push({ text: hold, ...(b && { b }), ...(i && { i }) }); hold = ''; };
  for (let k = 0; k < line.length; k++) {
    if (line.startsWith('**', k) && (b || line.indexOf('**', k + 2) > 0)) { push(); b = !b; k++; continue; }
    if (line[k] === '*' && line[k + 1] !== '*' && (i ? line[k - 1] !== ' ' : /\S/.test(line[k + 1] ?? '') && line.indexOf('*', k + 1) > 0)) { push(); i = !i; continue; }
    hold += line[k];
  }
  push();
  return out;
}
export interface Line { kind: 'p' | 'ul' | 'ol'; n: number; runs: Run[] }
export function lines(text: string): Line[] { let n = 0; return text.split('\n').map((l) => { const u = l.match(/^\s*[-•]\s+(.*)$/), o = l.match(/^\s*(\d+)[.)]\s+(.*)$/); n = o ? n + 1 : 0; return u ? { kind: 'ul', n: 0, runs: runs(u[1]!) } : o ? { kind: 'ol', n, runs: runs(o[2]!) } : { kind: 'p', n: 0, runs: runs(l) }; }); }
export const Rich = ({ text, strong }: { text: string; strong?: string | undefined }): ReactNode => lines(text).map((l, i) => <div key={i} className={`rt-${l.kind}`} data-n={l.kind === 'ol' ? l.n : undefined}>{l.runs.length ? l.runs.map((r, k) => { const x = r.i ? <em>{r.text}</em> : r.text; return r.b ? <strong key={k} style={strong ? { color: strong } : undefined}>{x}</strong> : <span key={k}>{x}</span>; }) : <br />}</div>);

/** Reads an edited text box back into that form. */
export function readRich(root: HTMLElement): string {
  const line = (el: Node, b: boolean, i: boolean): string => {
    if (el.nodeType === 3) { const t = (el.nodeValue ?? '').replace(/\u200b/g, '').replace(/\u00a0/g, ' '); if (!t.trim()) return t; const [, a, core, z] = t.match(/^(\s*)([\s\S]*?)(\s*)$/)!; return `${a}${b ? '**' : ''}${i ? '*' : ''}${core}${i ? '*' : ''}${b ? '**' : ''}${z}`; }
    if (!(el instanceof HTMLElement)) return '';
    if (el.tagName === 'BR') return '';
    const w = el.style.fontWeight, B = b || /^(B|STRONG)$/.test(el.tagName) || w === 'bold' || Number(w) >= 600, I = i || /^(I|EM)$/.test(el.tagName) || el.style.fontStyle === 'italic';
    return [...el.childNodes].map((x) => line(x, B, I)).join('');
  };
  const out: string[] = [];
  const walk = (el: HTMLElement) => {
    let loose = '';
    const end = () => { if (loose) out.push(loose); loose = ''; };
    for (const x of el.childNodes) {
      if (x instanceof HTMLElement && /^(DIV|P|LI|UL|OL)$/.test(x.tagName)) { end(); if ([...x.children].some((y) => /^(DIV|P|LI|UL|OL)$/.test(y.tagName))) walk(x); else { const kind = x.className.match(/rt-(ul|ol)/)?.[1] ?? (x.tagName === 'LI' ? 'ul' : ''); out.push(`${kind === 'ul' ? '- ' : kind === 'ol' ? `${out.length + 1}. ` : ''}${line(x, false, false)}`); } } else if (x instanceof HTMLElement && x.tagName === 'BR') { out.push(loose); loose = ''; } else loose += line(x, false, false);
    }
    end();
  };
  walk(root);
  return out.join('\n').replace(/\*\*\*\*/g, '').replace(/\n+$/, '');
}
