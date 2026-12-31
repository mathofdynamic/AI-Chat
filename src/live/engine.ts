import type { PhononTTS } from 'phonon-tts';
import { VOICES_EN } from '../../shared/control';
import type { VoicePack } from '../../shared/types';
import { get } from '../lib/store';
import { arrived } from './arrivals';
import { beats, breath, type Part } from './script';

/* ---------- files ---------- */
/** Speech files come from this app's own server and stay in the browser, so the next start is quick. */
const underway = new Map<string, Promise<Blob>>();
async function grab(pack: VoicePack, name: string): Promise<ArrayBuffer> {
  const url = `/api/voice/${pack.id}/${name}?v=${pack.version}`;
  // Two conversations that start shortly after each other share one download.
  let blob = underway.get(url);
  if (!blob) { blob = fetchFile(pack, name, url).finally(() => underway.delete(url)); underway.set(url, blob); }
  return (await blob).arrayBuffer();
}
async function fetchFile(pack: VoicePack, name: string, url: string): Promise<Blob> {
  const store = 'caches' in globalThis ? await caches.open('aichat-voice').catch(() => null) : null, hit = await store?.match(url);
  if (hit) { const blob = await hit.blob(); arrived(pack, name, blob.size, false); return blob; }
  arrived(pack, name, 0, true);
  try {
    const r = await fetch(url);
    if (!r.ok || !r.body) throw new Error('A speech file could not be read. Download it again in Settings, Voice and avatar.');
    const parts: BlobPart[] = [], reader = r.body.getReader();
    let got = 0;
    for (;;) { const { value, done } = await reader.read(); if (done) break; parts.push(value as BlobPart); arrived(pack, name, got += value.length, true); }
    const blob = new Blob(parts);
    await store?.put(url, new Response(blob, { headers: { 'Content-Length': String(blob.size) } })).catch(() => {});
    arrived(pack, name, blob.size, false);
    return blob;
  } catch (e) {
    arrived(pack, name, 0, false);
    throw e instanceof TypeError ? new Error('The connection broke while the voices were on their way. End and start again: files that arrived are kept.') : e;
  }
}
async function unpack(buf: ArrayBuffer) {
  const h = new Uint8Array(buf, 0, 2);
  return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
}
const packOf = (id: VoicePack['id']) => { const p = get().voice?.packs.find((x) => x.id === id); if (!p || p.state !== 'ready') throw new Error('The speech files are not downloaded yet.'); return p; };
export const packReady = (id: VoicePack['id']) => get().voice?.packs.find((x) => x.id === id)?.state === 'ready';
/** Browsers give the microphone only to pages opened over https, or on the same computer. */
export const micAllowed = () => isSecureContext && !!navigator.mediaDevices?.getUserMedia;
export const canHear = () => typeof WebAssembly === 'object' && typeof AudioWorkletNode === 'function' && typeof DecompressionStream === 'function';

/* ---------- hearing: tinyasr in a worker, on this device ---------- */
export class Ears {
  private worker?: Worker; private loading?: Promise<void>; private mic?: { stream: MediaStream; context: AudioContext; node: AudioWorkletNode };
  private ended?: (t: string) => void; private open = false;
  level = 0; private floor = 0.004; private loud = 0;
  /** Someone has been speaking for the last moments, judged against the usual noise of this room. */
  get voiced() { return this.loud >= 5; }
  constructor(readonly lang: 'fa' | 'en', private on: { text: (t: string, settled: boolean) => void; error: (m: string) => void }) {}
  load() { return (this.loading ??= this.start().catch((e) => { this.loading = undefined; throw e; })); }
  private async start() {
    const p = packOf('stt');
    const [relaxed, plain, asr, vad] = await Promise.all([grab(p, 'tinyasr-relaxed.wasm'), grab(p, 'tinyasr.wasm'), grab(p, 'en-fa.tzf.data').then(unpack), grab(p, 'silero_vad.onnx.data').then(unpack)]);
    const wasm = WebAssembly.validate(relaxed) ? relaxed : plain;
    if (!WebAssembly.validate(wasm)) throw new Error('This browser cannot run the speech engine. A current Chrome, Edge, Firefox or Safari can.');
    const w = (this.worker = new Worker('/live/stt-worker.js'));
    await new Promise<void>((ok, no) => {
      w.onmessage = ({ data }) => (data.type === 'ready' ? ok() : data.type === 'error' && no(new Error(data.message)));
      w.onerror = (e) => no(new Error(e.message || 'Speech recognition did not start.'));
      w.postMessage({ type: 'init', wasm, asr, vad, lang: this.lang, beam: 0 }, [asr, vad]);
    });
    w.onmessage = ({ data }) => {
      if (data.type === 'partial') this.on.text(data.text, !!data.settled);
      else if (data.type === 'final') { this.ended?.(data.text); this.ended = undefined; }
      else if (data.type === 'error') this.on.error(data.message);
    };
  }
  /** `echo` turns on echo removal, which is needed when the microphone stays open while the voice speaks. */
  async listen(echo: boolean) {
    await this.load();
    if (this.mic) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: echo, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    const context = new AudioContext();
    try {
      await context.audioWorklet.addModule('/live/stt-worklet.js');
      const node = new AudioWorkletNode(context, 'stt-resampler');
      node.port.onmessage = ({ data }: { data: Float32Array }) => {
        let s = 0; for (const v of data) s += v * v;
        this.level = Math.sqrt(s / data.length);
        this.floor += (this.level - this.floor) * (this.level < this.floor ? 0.08 : 0.004);
        this.loud = this.level > Math.max(0.012, this.floor * 3.2) ? Math.min(12, this.loud + 1) : Math.max(0, this.loud - 1);
        if (this.open) this.worker?.postMessage({ type: 'audio', pcm: data }, [data.buffer]);
      };
      context.createMediaStreamSource(stream).connect(node);
      if (context.state === 'suspended') await context.resume();
      this.mic = { stream, context, node };
    } catch (e) { stream.getTracks().forEach((t) => t.stop()); void context.close(); throw e; }
    this.fresh();
  }
  /** Forgets what was said and listens for the next sentence. */
  fresh() { this.open = true; this.worker?.postMessage({ type: 'start' }); }
  /** Stops passing on sound, while the microphone stays ready. */
  hold() { this.open = false; this.level = 0; }
  finish(): Promise<string> { this.open = false; this.closeMic(); return new Promise((ok) => { this.ended = ok; this.worker?.postMessage({ type: 'stop' }); }); }
  private closeMic() { const m = this.mic; this.mic = undefined; if (!m) return; m.node.port.onmessage = null; m.stream.getTracks().forEach((t) => t.stop()); void m.context.close(); }
  close() { this.open = false; this.closeMic(); this.worker?.terminate(); this.worker = undefined; this.loading = undefined; }
}

/* ---------- speaking ---------- */
let ava: { worker: Worker; ready: Promise<void>; ask: (m: object, move?: Transferable[]) => Promise<any> } | undefined;
function loadAva() {
  if (ava) return ava.ready;
  const worker = new Worker(new URL('./ava.worker.js', import.meta.url), { type: 'module' }), open = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  let id = 0;
  worker.onmessage = ({ data }) => { const o = open.get(data.id); open.delete(data.id); if (data.error) o?.no(new Error(data.error)); else o?.ok(data); };
  const fail = (e: ErrorEvent) => { open.forEach((o) => o.no(new Error(e.message || 'The voice did not start.'))); open.clear(); };
  worker.onerror = fail;
  const ask = (m: object, move: Transferable[] = []) => new Promise<any>((ok, no) => { open.set(++id, { ok, no }); worker.postMessage({ ...m, id }, move); });
  const ready = (async () => {
    const p = packOf('fa'), files = Object.fromEntries(await Promise.all(p.files.map(async (f) => [f, await grab(p, f)] as const)));
    await ask({ type: 'load', files }, Object.values(files));
  })().catch((e) => { worker.terminate(); ava = undefined; throw e; });
  ava = { worker, ready, ask };
  return ready;
}
let phonon: { voice: string; tts: Promise<PhononTTS> } | undefined;
function loadPhonon(voice: string) {
  if (phonon?.voice === voice) return phonon.tts;
  void phonon?.tts.then((t) => t.dispose()).catch(() => {});
  const p = packOf('en'), url = (n: string) => new URL(`/api/voice/en/${n}?v=${p.version}`, location.href).href;
  const tts = import('phonon-tts').then(({ PhononTTS }) => PhononTTS.load({
    lang: 'en', model: { weights: { q8: url('model.q8.gguf') }, tokenizer: url('tokenizer.json'), config: url('config.json') }, conditions: { voice_name: VOICES_EN.find((v) => v[0] === voice)?.[3] ?? VOICES_EN[0][3] },
    onProgress: ({ file, loaded, total, cached }: { file: string; loaded: number; total: number | null; cached: boolean }) => arrived(p, file.split('/').pop()!.split('?')[0]!, loaded, !cached && loaded !== total),
  } as any));
  phonon = { voice, tts };
  tts.catch(() => { if (phonon?.tts === tts) phonon = undefined; });
  return tts;
}
const persian = (t: string) => /[\u0600-\u06ff]/.test(t);
const usesPhonon = (text: string, lang: 'fa' | 'en') => lang === 'en' && !persian(text) && packReady('en');

/** Loads the voices one language needs. */
export async function loadVoice(lang: 'fa' | 'en') {
  if (lang === 'en' && packReady('en')) await loadPhonon(get().settings.voiceEn);
  else await loadAva();
}
async function wave(text: string, lang: 'fa' | 'en'): Promise<Float32Array> {
  const s = get().settings;
  if (usesPhonon(text, lang)) return (await loadPhonon(s.voiceEn)).synth(text);
  await loadAva();
  return (await ava!.ask({ type: 'speak', text, voice: persian(text) ? s.voiceFa : 'en_f2', speed: s.voiceSpeed })).audio;
}
export function closeVoices() { ava?.worker.terminate(); ava = undefined; void phonon?.tts.then((t) => t.dispose()).catch(() => {}); phonon = undefined; }

export const RATE = 24000;
export interface Spoken extends Part { start: number; end: number; beats: { at: number; size: number }[]; /** The message it belongs to. */ from?: string }
/** Says sentences one after another and knows, at every moment, which one is heard and how loud it is. */
export class Mouth {
  readonly context = new AudioContext();
  private meter = this.context.createAnalyser(); private volume = this.context.createGain(); private data = new Float32Array(1024);
  private turn = 0; private line: Promise<void> = Promise.resolve(); private waiting = 0; private until = 0; private gap = 0;
  private playing: { node: AudioBufferSourceNode; part: Spoken }[] = [];
  /** Everything said since the last fresh start, oldest first. */
  told: Spoken[] = [];
  constructor(private lang: 'fa' | 'en', private on: { start: (p: Spoken) => void; quiet: () => void; error: (m: string) => void }) {
    this.meter.fftSize = 1024;
    this.volume.connect(this.meter).connect(this.context.destination);
  }
  get now() { return this.context.currentTime; }
  /** Speaking, or about to. */
  get busy() { return this.waiting > 0 || this.playing.length > 0; }
  /** Quieter while the user may be starting to speak, so they never have to shout over it. */
  duck(on: boolean) { this.volume.gain.setTargetAtTime(on ? 0.2 : 1, this.now, on ? 0.04 : 0.18); }
  say(p: Part, from?: string) {
    const turn = this.turn;
    this.waiting++;
    // The next sentence is prepared while the current one is heard.
    this.line = this.line.then(async () => {
      if (turn !== this.turn) return;
      try {
        const w = p.text ? await wave(p.text, this.lang) : new Float32Array(240);
        if (turn === this.turn && w.length) this.play({ ...p, start: 0, end: 0, beats: p.text ? beats(w, RATE) : [], ...(from && { from }) }, w, turn);
      } catch (e) { if (turn === this.turn) this.on.error((e as Error).message); }
    }).finally(() => { if (turn === this.turn) { this.waiting--; this.check(); } });
  }
  private play(part: Spoken, w: Float32Array, turn: number) {
    const buffer = this.context.createBuffer(1, w.length, RATE), node = this.context.createBufferSource();
    buffer.getChannelData(0).set(w);
    node.buffer = buffer;
    node.connect(this.volume);
    // Pauses follow the sentence before: longer after a question, short after a comma, and where a gesture asks for one.
    const start = Math.max(this.now + 0.03, this.until + this.gap) + (part.pause ?? 0) + (part.gesture === 'gap' ? 0.3 : 0);
    part.start = start; part.end = start + buffer.duration; part.beats = part.beats.map((b) => ({ ...b, at: b.at + start }));
    this.until = part.end; this.gap = breath(part.text) + (part.gesture === 'hold' ? 0.5 : 0);
    this.playing.push({ node, part });
    this.told.push(part);
    node.start(start);
    setTimeout(() => { if (turn === this.turn) this.on.start(part); }, Math.max(0, (start - this.now) * 1000));
    node.onended = () => { this.playing = this.playing.filter((x) => x.node !== node); if (turn === this.turn) this.check(); };
  }
  private check() { if (!this.busy) this.on.quiet(); }
  /** What the user really heard of one message, down to the word. */
  heard(from: string): string {
    return this.told.filter((p) => p.from === from && p.start < this.now).map((p) => (p.end <= this.now ? p.text : p.text.split(' ').slice(0, Math.ceil(p.text.split(' ').length * ((this.now - p.start) / (p.end - p.start)))).join(' '))).join(' ').trim();
  }
  /** The loudness of this moment, from 0 to 1. */
  level() {
    if (!this.playing.length) return 0;
    this.meter.getFloatTimeDomainData(this.data);
    let s = 0; for (const v of this.data) s += v * v;
    return Math.min(1, Math.sqrt(s / this.data.length) * 5.5);
  }
  hush() {
    this.turn++; this.waiting = 0; this.until = 0; this.gap = 0;
    // A short fade instead of a click.
    const old = this.playing; this.playing = [];
    this.volume.gain.cancelScheduledValues(this.now); this.volume.gain.setTargetAtTime(0, this.now, 0.03);
    old.forEach((p) => { p.node.onended = null; try { p.node.stop(this.now + 0.12); } catch { /* not started yet */ } });
    setTimeout(() => this.context.state !== 'closed' && this.volume.gain.setValueAtTime(1, this.now), 140);
  }
  close() { this.turn++; this.playing.forEach((p) => { p.node.onended = null; try { p.node.stop(); } catch { /* not started yet */ } }); this.playing = []; void this.context.close(); }
}
