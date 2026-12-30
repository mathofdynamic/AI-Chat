// stt-worker.js — runs tinyasr (WebAssembly) off the main thread.
// Licensed under GPL-3.0-or-later terms where combined with tinyasr: https://github.com/dkaraush/tinyasr
// Messages in:  {type:"init", wasm, asr, vad, lang, beam}  {type:"start"}  {type:"audio", pcm}  {type:"stop"}  {type:"cancel"}
// Messages out: {type:"ready", langs}  {type:"partial", text}  {type:"final", text}  {type:"error", message}
let x = null;        // wasm exports
let models = 0;      // tinyasr_models*
let session = 0;     // tinyasr_session*
let lang = "fa";
let beam = 0;        // 0: library default (beam 4, best accuracy); 1: greedy (faster)
let committed = [];  // final words
let pending = [];    // words that may still change
let lastPartial = "";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const heap = () => new Uint8Array(x.memory.buffer);  // re-read after every call: memory can grow

function put(u8) {
  const p = x.tinyasr_alloc(u8.length);
  heap().set(u8, p);
  return p;
}

function withCString(s, f) {
  const b = encoder.encode(s + "\0");
  const p = put(b);
  try { return f(p); } finally { x.tinyasr_dealloc(p, b.length); }
}

function readCString(p) {
  if (!p) return "";
  const m = heap();
  let end = p;
  while (m[end]) end++;
  return decoder.decode(m.slice(p, end));
}

// Words carry "join": true when written without a space before them (punctuation).
function joinWords(words) {
  let text = "";
  for (const w of words) {
    if (!w.text) continue;
    text += w.join || !text ? w.text : " " + w.text;
  }
  return text.trim();
}

function applyEvents(pointer) {
  const json = readCString(pointer);
  if (!json) return;
  for (const ev of JSON.parse(json)) {
    if (ev.type === "commit") { committed.push(...ev.words); pending = []; }
    else if (ev.type === "replace") { committed = [...ev.words]; pending = []; }
    else if (ev.type === "partial") { pending = [...ev.open, ...ev.tail]; }
  }
}

function freeSession() {
  if (session) { x.tinyasr_session_free(session); session = 0; }
}

function init(m) {
  lang = m.lang || "fa";
  beam = m.beam ?? 0;
  const instance = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {
    env: { now: () => performance.now() / 1000 },
  });
  x = instance.exports;
  const asr = new Uint8Array(m.asr), vad = new Uint8Array(m.vad);
  const pa = put(asr), pv = put(vad), err = x.tinyasr_alloc(512);
  models = x.tinyasr_load(pa, asr.length, pv, vad.length, err, 512);
  x.tinyasr_dealloc(pa, asr.length);
  x.tinyasr_dealloc(pv, vad.length);
  const message = readCString(err);
  x.tinyasr_dealloc(err, 512);
  if (!models) throw new Error(message || "The speech model could not be loaded");
  const langs = [];
  for (let i = 0; i < x.tinyasr_lang_count(models); i++) langs.push(readCString(x.tinyasr_lang(models, i)));
  if (!langs.includes(lang)) throw new Error(`Model has no "${lang}" (it has: ${langs.join(", ")})`);
  postMessage({ type: "ready", langs });
}

function start() {
  freeSession();
  committed = []; pending = []; lastPartial = "";
  session = withCString(lang, p => x.tinyasr_session_new(models, p, p, x.tinyasr_clock(), beam, 0));
  if (!session) throw new Error("Could not start recognition");
}

function audio(pcm) {
  if (!session || !pcm.length) return;
  const bytes = pcm.length * 4;
  const p = x.tinyasr_alloc(bytes);
  new Float32Array(x.memory.buffer, p, pcm.length).set(pcm);
  try { applyEvents(x.tinyasr_session_push(session, p, pcm.length)); }
  finally { x.tinyasr_dealloc(p, bytes); }
  const text = joinWords([...committed, ...pending]);
  // "settled": nothing is open any more, because the end-of-turn head heard that the speaker has finished.
  const settled = committed.length > 0 && !pending.some((x) => x.text), key = `${settled}${text}`;
  if (key !== lastPartial) { lastPartial = key; postMessage({ type: "partial", text, settled }); }
}

function stop() {
  if (!session) { postMessage({ type: "final", text: "" }); return; }
  applyEvents(x.tinyasr_session_finish(session));
  freeSession();
  postMessage({ type: "final", text: joinWords(committed) });
}

self.onmessage = ({ data: m }) => {
  try {
    if (m.type === "init") init(m);
    else if (m.type === "start") start();
    else if (m.type === "audio") audio(m.pcm);
    else if (m.type === "stop") stop();
    else if (m.type === "cancel") freeSession();
  } catch (error) {
    postMessage({ type: "error", message: String(error && error.message || error) });
  }
};
