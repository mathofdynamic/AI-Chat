import type { FileKind } from '../../shared/files';

/** Splits an answer into prose and live blocks, also while the last block is still being written. */
export type Segment =
  | { type: 'text'; text: string }
  | { type: 'ui' | 'react' | 'html' | 'svg' | 'component'; code: string; title: string; open: boolean; index: number }
  | { type: 'file' | 'edit' | 'suggest' | 'remember' | 'app'; code: string; title: string; open: boolean; index: number; kind?: FileKind; file?: string };

const FILES: Record<string, FileKind> = { document: 'doc', spreadsheet: 'sheet', presentation: 'deck' };
const KINDS: Record<string, Exclude<Segment['type'], 'text'>> = {
  document: 'file', spreadsheet: 'file', presentation: 'file', edit: 'edit', suggest: 'suggest', remember: 'remember', app: 'app',
  'openui-lang': 'ui', openui: 'ui', react: 'react', 'react-live': 'react', component: 'component', html: 'html', svg: 'svg',
};

export function segments(text: string, streaming: boolean): Segment[] {
  const out: Segment[] = [];
  const lines = text.split('\n');
  let prose: string[] = [], index = 0;
  const flush = () => { const t = prose.join('\n'); if (t.trim()) out.push({ type: 'text', text: t }); prose = []; };
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i]!.match(/^ {0,3}(`{3,})\s*([\w-]+)(.*)$/);
    const kind = m && KINDS[m[2]!.toLowerCase()];
    if (!m) { prose.push(lines[i]!); continue; }
    // Any fence is skipped as a unit, so a sample inside a normal code block is never run.
    const fence = new RegExp(`^ {0,3}\`{${m[1]!.length},}\\s*$`);
    let end = i + 1;
    while (end < lines.length && !fence.test(lines[end]!)) end++;
    const closed = end < lines.length, code = lines.slice(i + 1, end);
    if (!kind) prose.push(...lines.slice(i, closed ? end + 1 : end));
    else {
      flush();
      if (!closed && /^`{1,2}$/.test(code[code.length - 1] ?? '')) code.pop(); // half of the closing fence
      const title = m[3]!.match(/title=["“']([^"”']+)/)?.[1] ?? (kind === 'html' ? code.join('\n').match(/<title>([^<]+)/i)?.[1] : '') ?? '';
      const file = m[3]!.match(/file=["“']([a-z0-9]+)/)?.[1], what = FILES[m[2]!.toLowerCase()];
      out.push({ type: kind, code: code.join('\n'), title: title.trim(), open: !closed && streaming, index: index++, ...(what && { kind: what }), ...(file && { file }) } as Segment);
    }
    i = end;
  }
  flush();
  return out;
}

/** What "Copy" puts on the clipboard: the words, without interface code. */
export function readable(text: string) {
  return segments(text, false).map((s) => (s.type === 'text' ? s.text : s.type === 'ui' ? uiText(s.code) : s.type === 'file' ? s.title : s.type === 'edit' || s.type === 'suggest' || s.type === 'remember' || s.type === 'app' ? '' : `\`\`\`${s.type}\n${s.code}\n\`\`\``)).join('\n\n').trim();
}
/** In Live the assistant marks feelings as {{warm}} or {{0.4 0.2 0.1 soft-nod}}. They steer the avatar and are never shown. */
export const FEEL = /\{\{\s*([^{}\n]{1,60}?)\s*\}\}[ \t]?/g;
export const unfeel = (t: string) => t.replace(FEEL, '').replace(/\{\{?[^{}\n]{0,60}$/, '');
/** The words inside an interface: every string that reads like text. */
export function uiText(code: string) {
  const seen = new Set<string>();
  for (const m of code.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
    const s = m[1]!.replace(/\\n/g, '\n').replace(/\\"/g, '"');
    if (/\s|[^\x00-\x7f]/.test(s.trim()) && !/^[\d\s.,-]+$/.test(s)) seen.add(s);
  }
  return [...seen].join('\n');
}
