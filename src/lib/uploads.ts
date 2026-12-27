import { useSyncExternalStore } from 'react';
import type { FilePart } from '../../shared/types';

/** A file on its way to the server. The transfer starts when it is attached, not when the message is sent. */
export interface Upload {
  id: string; name: string; mediaType: string; size: number; preview?: string;
  state: 'preparing' | 'sending' | 'done' | 'failed'; progress: number; url?: string; error?: string;
}
const all = new Map<string, Upload>(), files = new Map<string, File>(), subs = new Set<(id: string) => void>();
let version = 0;
const change = (id: string, p: Partial<Upload>) => { const u = all.get(id); if (!u) return; all.set(id, { ...u, ...p }); version++; subs.forEach((f) => f(id)); };
export const getUpload = (id: string) => all.get(id);
export const onUpload = (f: (id: string) => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useUploads = () => useSyncExternalStore((f) => onUpload(f), () => version);

const TEXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|ya?ml|toml|xml|html?|css|scss|less|js|mjs|cjs|jsx|ts|tsx|vue|svelte|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|bash|zsh|ps1|sql|graphql|ini|conf|cfg|env|log|tex|srt|vtt|diff|patch|r|lua|pl|dart|scala|ex|exs|erl|hs|clj|dockerfile|makefile|gitignore)$/i;
export const isImage = (type: string) => /^image\/(png|jpe?g|webp|gif)$/.test(type);
const isText = (f: File) => f.type.startsWith('text/') || TEXT.test(f.name) || /json|xml|javascript/.test(f.type);

/** Reads a text file for a project. Returns a sentence when it cannot be used. */
export async function readText(f: File): Promise<{ text: string } | string> {
  if (!isText(f)) return `${f.name} is not a text file`;
  if (f.size > 1.5e6) return `${f.name} is larger than 1.5 MB`;
  const text = await f.text();
  return text.includes('\u0000') ? `${f.name} is not a text file` : { text };
}

/** Models look at pictures at about 1500 pixels, so a larger one only costs time. */
async function shrink(f: File): Promise<Blob> {
  if (f.type === 'image/gif' || f.size < 700_000) return f;
  try {
    const b = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(b.width, b.height));
    const c = document.createElement('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    b.close();
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.9));
    return out && out.type === 'image/webp' && out.size < f.size ? out : f;
  } catch { return f; }
}

/** Starts a transfer, or returns a sentence that says why the file cannot be used. */
export function startUpload(f: File): Upload | string {
  const image = isImage(f.type);
  if (!image && !isText(f)) return `${f.name} is not a text file or a picture`;
  if (f.size > (image ? 40e6 : 1.5e6)) return `${f.name} is larger than ${image ? '40' : '1.5'} MB`;
  const id = `u${Math.random().toString(36).slice(2, 12)}`;
  const u: Upload = { id, name: f.name || (image ? 'image.png' : 'text.txt'), mediaType: image ? f.type : 'text/plain', size: f.size, state: 'preparing', progress: 0, ...(image && { preview: URL.createObjectURL(f) }) };
  all.set(id, u); files.set(id, f); version++;
  void transfer(id);
  return u;
}
export function retryUpload(id: string) { if (all.get(id)?.state === 'failed') void transfer(id); }

async function transfer(id: string) {
  const f = files.get(id)!;
  change(id, { state: 'preparing', progress: 0.02, error: undefined });
  const body = isImage(f.type) ? await shrink(f) : f;
  if (!isImage(f.type) && (await f.slice(0, 4000).text()).includes('\u0000')) return change(id, { state: 'failed', error: `${f.name} is not a text file` });
  change(id, { state: 'sending', ...(isImage(f.type) && { mediaType: body.type || f.type }), size: body.size });
  const x = new XMLHttpRequest();
  x.open('POST', '/api/uploads');
  x.upload.onprogress = (e) => { if (e.lengthComputable) change(id, { progress: Math.max(0.04, Math.min(0.97, e.loaded / e.total)) }); };
  x.onload = () => {
    try { const r = JSON.parse(x.responseText); if (x.status !== 200) throw new Error(r.error); change(id, { state: 'done', progress: 1, url: r.url }); files.delete(id); } catch (e) { change(id, { state: 'failed', error: (e as Error).message || 'The upload failed' }); }
  };
  x.onerror = () => change(id, { state: 'failed', error: 'The connection was lost during the upload' });
  x.send(body);
}

/** Waits for the given files. False when one failed or the wait was cancelled. */
export function settled(ids: string[], cancelled: () => boolean) {
  return new Promise<boolean>((ok) => {
    const look = () => {
      const list = ids.map((i) => all.get(i));
      if (cancelled() || list.some((u) => !u || u.state === 'failed')) { off(); clearInterval(t); ok(false); } else if (list.every((u) => u!.state === 'done')) { off(); clearInterval(t); ok(true); }
    };
    const off = onUpload(look), t = setInterval(look, 200);
    look();
  });
}
export const progressOf = (ids: string[]) => { const l = ids.map((i) => all.get(i)).filter(Boolean) as Upload[], total = l.reduce((s, u) => s + u.size, 0) || 1; return l.reduce((s, u) => s + u.size * u.progress, 0) / total; };
export const asPart = (u: Upload): FilePart => ({ type: 'file', filename: u.name, mediaType: u.mediaType, url: u.url!, size: u.size });
/** Puts a file that is already on the server back into the message box, for editing. */
export function fromPart(p: FilePart): Upload {
  const id = `u${Math.random().toString(36).slice(2, 12)}`;
  const u: Upload = { id, name: p.filename, mediaType: p.mediaType, size: p.size, state: 'done', progress: 1, url: p.url, ...(p.mediaType.startsWith('image/') && { preview: p.url }) };
  all.set(id, u);
  return u;
}
