import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { AppEvent, VoicePack } from '../shared/types';
import { DATA_DIR } from './db';

/**
 * The speech files for Live. They are downloaded once to this computer, checked against known hashes,
 * and then served to the browser, where the models really run. Speech never leaves the user's devices.
 */
interface File { name: string; url: string; size: number; sha: string }
interface Pack { id: VoicePack['id']; version: string; gated?: string; files: File[] }
const ASR = 'https://raw.githubusercontent.com/dkaraush/tinyasr/5ee3fa3c24119d34ef9789da3b27111e1c1d40c8';
const AVA = 'https://raw.githubusercontent.com/mallahyari/tiny-ava/188fd27c7df8a3672f06ccc172885916256b87e6/demo/assets';
const PHONON = 'https://huggingface.co/gradium/phonon-4.5m-en-9voices';
const PHONON_AT = `${PHONON}/resolve/2a60927c28589173ebd782be326de5a531dfc9e0`;
export const PACKS: Pack[] = [
  // The .data names stay: download managers grab .gz files and the page would get nothing.
  { id: 'stt', version: '1', files: [
    { name: 'tinyasr.wasm', url: `${ASR}/web/tinyasr.wasm`, size: 753167, sha: 'ef3850040ecbe7a8bddca33b6329f5614d516246224b0dbefcd0df827918c3cf' },
    { name: 'tinyasr-relaxed.wasm', url: `${ASR}/web/tinyasr-relaxed.wasm`, size: 752804, sha: '1ba95803c4a957b3af683220f527506dcb4eb73cc696824ec12f636d325a68c7' },
    { name: 'en-fa.tzf.data', url: `${ASR}/models/en-fa.tzf.gz`, size: 30111631, sha: '026ec5da9f9eede7619f2c18e1fe2766a389dd6368f998572d2edc7cb9e36411' },
    { name: 'silero_vad.onnx.data', url: `${ASR}/models/silero_vad.onnx.gz`, size: 1936861, sha: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13' },
  ] },
  { id: 'fa', version: '1', files: [
    { name: 'g2p_encoder.data', url: `${AVA}/g2p/g2p_encoder.onnx`, size: 3459754, sha: 'aa22db88525e657f1c1d44ba55ebb1e7e08d8693dcc6a5a22a5c053b518a600f' },
    { name: 'g2p_decoder.data', url: `${AVA}/g2p/g2p_decoder.onnx`, size: 5305604, sha: '8d6635098a78d9c3c6af4fb0d01f7b6a5f3d4396fc10b0e61959b384c237a4bc' },
    { name: 'lexicon_en.data', url: `${AVA}/lexicon_en.tsv`, size: 3454357, sha: '3fc930345c6b3cabc533981c4b212fa309eec83913fcdbd42919338270d64b06' },
    { name: 'tiny-ava-v2.data', url: `${AVA}/tiny-ava-v2.onnx`, size: 36034045, sha: 'ee49d4f51882cd7acbcd28ce7ace570e47897018d03db410b6b883bcc818bed2' },
  ] },
  { id: 'en', version: '1', gated: PHONON, files: [
    { name: 'config.json', url: `${PHONON_AT}/config.json`, size: 2723, sha: '5a272b623849c3cb522360ba466711f378b3f0f2182e34730c56a2a0fdde69c1' },
    { name: 'tokenizer.json', url: `${PHONON_AT}/tokenizer.json`, size: 277967, sha: '691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936' },
    { name: 'model.q8.gguf', url: `${PHONON_AT}/model.q8.gguf`, size: 11505152, sha: '655374cc3af17bd2f1e1e49960ae68900ed7dc146114ca2674ca84b1f6ee505c' },
  ] },
];
const DIR = join(DATA_DIR, 'voice');
const place = (p: Pack, f: File) => join(DIR, p.id, f.name);
const has = (p: Pack, f: File) => { try { return statSync(place(p, f)).size === f.size; } catch { return false; } };
const now = new Map<VoicePack['id'], { got: number; error?: string; abort?: AbortController }>();
let emit: (e: AppEvent) => void = () => {};
export const onVoiceEvent = (f: typeof emit) => { emit = f; };

export const packs = (): VoicePack[] => PACKS.map((p) => {
  const size = p.files.reduce((s, f) => s + f.size, 0), n = now.get(p.id), ready = !n?.abort && p.files.every((f) => has(p, f));
  return { id: p.id, size, version: p.version, files: p.files.map((f) => f.name), got: ready ? size : n?.got ?? 0, state: ready ? 'ready' : n?.abort ? 'loading' : n?.error ? 'failed' : 'none', ...(n?.error && !ready && { error: n.error }), ...(p.gated && { gated: p.gated }) };
});
let told = 0;
const tell = (force = false) => { if (force || Date.now() - told > 200) { told = Date.now(); emit({ type: 'voice', packs: packs() }); } };

/** Starts a download. The key is used for this download only and is never stored. */
export function fetchPack(id: string, key?: string) {
  const p = PACKS.find((x) => x.id === id);
  if (!p || now.get(p.id)?.abort || p.files.every((f) => has(p, f))) return;
  const abort = new AbortController(), state: { got: number; error?: string; abort?: AbortController } = { got: 0, abort };
  now.set(p.id, state);
  tell(true);
  void (async () => {
    mkdirSync(join(DIR, p.id), { recursive: true, mode: 0o700 });
    for (const f of p.files) {
      if (has(p, f)) { state.got += f.size; tell(); continue; }
      const r = await fetch(f.url, { signal: abort.signal, ...(p.gated && key && { headers: { Authorization: `Bearer ${key}` } }) }).catch((e) => { throw abort.signal.aborted ? e : new Error('The download page cannot be reached. Check the internet connection.'); });
      if (r.status === 401 || r.status === 403) throw new Error(key ? 'This key was not accepted. Accept the terms on the voice’s page with the same account, and use a key of the type Read.' : 'This voice needs a key from Hugging Face.');
      if (!r.ok || !r.body) throw new Error(`The download failed (${r.status}). Try again in a moment.`);
      const temp = `${place(p, f)}.part`, hash = createHash('sha256'), out = await open(temp, 'w', 0o600);
      try { for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) { hash.update(chunk); await out.write(chunk); state.got += chunk.length; tell(); } } finally { await out.close(); }
      if (hash.digest('hex') !== f.sha) { rmSync(temp, { force: true }); throw new Error('A file arrived damaged, so it was thrown away. Try again.'); }
      renameSync(temp, place(p, f));
    }
    now.delete(p.id);
  })().catch((e) => { const stopped = abort.signal.aborted; if (stopped) now.delete(p.id); else { console.error('[voice]', p.id, String(e.message).slice(0, 200)); now.set(p.id, { got: 0, error: e.message }); } }).finally(() => tell(true));
}
export const stopPack = (id: string) => now.get(id as VoicePack['id'])?.abort?.abort();
export function removePack(id: string) { const p = PACKS.find((x) => x.id === id); if (!p) return; stopPack(id); rmSync(join(DIR, p.id), { recursive: true, force: true }); now.delete(p.id); tell(true); }
export function voiceFile(id: string, name: string) {
  const p = PACKS.find((x) => x.id === id), f = p?.files.find((x) => x.name === name);
  return p && f && has(p, f) ? { size: f.size, stream: () => createReadStream(place(p, f)) } : undefined;
}

/**
 * Browsers give a page the microphone only over https or on the same computer. When Tailscale already
 * serves this app over https, the page can offer that address.
 */
let secure: { at: number; url: string | null } | undefined;
export async function secureAddress(port: number): Promise<string | null> {
  if (process.env.AICHAT_SECURE_URL) return process.env.AICHAT_SECURE_URL.replace(/\/$/, '');
  if (secure && Date.now() - secure.at < 60_000) return secure.url;
  let url: string | null = null;
  try {
    const { stdout } = await promisify(execFile)('tailscale', ['serve', 'status', '--json'], { timeout: 4000 });
    for (const [host, web] of Object.entries((JSON.parse(stdout).Web ?? {}) as Record<string, { Handlers?: Record<string, { Proxy?: string }> }>)) if (new RegExp(`^(https?://)?(127\\.0\\.0\\.1|localhost):${port}/?$`).test(web.Handlers?.['/']?.Proxy ?? '')) { url = `https://${host.replace(/:443$/, '')}`; break; }
  } catch { /* no Tailscale here */ }
  secure = { at: Date.now(), url };
  return url;
}
