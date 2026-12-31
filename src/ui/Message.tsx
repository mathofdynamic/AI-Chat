import { code as codePlugin } from '@streamdown/code';
import { math } from '@streamdown/math';
import { mermaid } from '@streamdown/mermaid';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, AtSign, AudioLines, Cable, CalendarClock, BookmarkCheck, BookmarkPlus, Check, Undo2, ChevronLeft, ChevronRight, Copy, CornerDownRight, FileText, FoldVertical, GitFork, Globe, MoreHorizontal, Pencil, RotateCcw, Trash2, Volume2, VolumeX } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Streamdown } from 'streamdown';
import type { ChatMessage, MemoryItem } from '../../shared/types';
import { copyText, isRtl, rtlText } from '../genui/kit';
import { Custom, Live, Saved } from '../genui/Live';
import { readable, segments, unfeel } from '../lib/segments';
import { api, attempt, compactChat, deleteMessage, fork, get, go, saveList, saveUi, send, set, showVersion, toast, useApp } from '../lib/store';
import { Btn, ease, IconBtn, Item, Logo, Pop } from './base';
import { settled } from '../lib/uploads';
import { EFFORTS } from './Composer';
import { Editor, fromParts, toContent, uploadIds, type EditorHandle } from './Editor';
import { AppCard } from './AppCard';
import { Mouth } from '../live/engine';
import { cut } from '../live/script';
import { Guard } from './Guard';
import { Notes } from './Room';
import { Thinker, type Mood } from './Thinker';
import { EditCard, FileCard, SuggestCard } from '../files/Cards';
import { createFile } from '../files/state';
import { KindIcon } from '../files/Work';
import { readDoc } from '../../shared/files';

const plugins = { code: codePlugin, math, mermaid };
export const Prose = memo(function Prose({ text, live }: { text: string; live?: boolean }) {
  const motionOn = useApp((s) => s.settings.motion === 'full'), dir = useApp((s) => s.settings.direction);
  return <Streamdown className="prose" plugins={plugins} dir={dir} isAnimating={!!live} mode={live ? 'streaming' : 'static'} animated={motionOn && live ? { animation: 'blurIn', duration: 260, sep: 'word' } as any : false} linkSafety={{ enabled: false }} controls={{ code: true, table: true, mermaid: true } as any}>{text}</Streamdown>;
});

const textOf = (m: ChatMessage) => m.parts.filter((p) => p.type === 'text').map((p) => p.text).join('\n\n');
const secs = (ms: number) => { const s = Math.max(1, Math.round(ms / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };

function Seconds({ from }: { from: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  return <span className="secs">{secs(Date.now() - from)}</span>;
}
const toolLine = (p: any): { verb: string; done: string; what: string; url?: string; tool?: boolean } => {
  const name = String(p.toolName ?? p.type.replace(/^tool-/, '')), i = p.input ?? {};
  if (/fetch/i.test(name) && !name.includes('__')) { let host = String(i.url ?? ''); try { host = new URL(host).hostname.replace(/^www\./, ''); } catch { /* still typing */ } return { verb: 'Reading', done: 'Read', what: host, url: i.url }; }
  if (/search/i.test(name) && !name.includes('__')) return { verb: 'Searching for', done: 'Searched for', what: i.query ?? i.action?.query ?? '' };
  // Tools of connected services: "mcp__tools__board__list_tasks", or found through a search first.
  const full = /use_tool$/.test(name) ? String(i.name ?? '') : name.replace(/^mcp__tools__/, ''), at = full.indexOf('__');
  if (/find_tools$/.test(name)) return { verb: 'Looking for a tool to', done: 'Looked for a tool to', what: i.query ?? '', tool: true };
  if (at > 0) { const s = get().servers.find((x) => x.id === full.slice(0, at)), t = s?.tools.find((x) => x.name.replace(/[^\w-]/g, '_') === full.slice(at + 2)); return { verb: `${s?.name ?? full.slice(0, at)}:`, done: `${s?.name ?? full.slice(0, at)}:`, what: t?.title ?? full.slice(at + 2).replace(/_/g, ' '), tool: true }; }
  return { verb: 'Using', done: 'Used', what: name.replace(/_/g, ' '), tool: true };
};
const doneTool = (p: any) => /^output/.test(p.state ?? '');

/** What happened before the answer: thoughts and searches, folded once the answer starts. */
function Work({ m, live, writing, fa }: { m: ChatMessage; live: boolean; writing: boolean; fa: boolean }) {
  const pref = useApp((s) => s.settings.reasoning), [user, setUser] = useState<boolean | null>(null), body = useRef<HTMLDivElement>(null);
  const steps = m.parts.filter((p) => (p.type === 'reasoning' && p.text?.trim()) || p.type === 'dynamic-tool' || p.type.startsWith('tool-'));
  const active = live && !writing, open = user ?? (pref === 'open' ? true : pref === 'closed' ? false : active);
  const last = steps[steps.length - 1], tool = last && last.type !== 'reasoning' && !doneTool(last) ? toolLine(last) : null, searches = steps.filter((p) => p.type !== 'reasoning').length, used = steps.some((p) => p.type !== 'reasoning' && toolLine(p).tool);
  useEffect(() => { if (active) body.current?.scrollTo({ top: 1e6, behavior: 'smooth' }); }, [last?.text, steps.length]);
  if (!steps.length && !active) return null;
  const mood: Mood = tool ? 'searching' : 'thinking', took = (m.metadata.firstTokenAt ?? m.metadata.finishedAt ?? Date.now()) - (m.metadata.startedAt ?? m.created);
  return (
    <div className={`work${active ? ' active' : ''}`}>
      <button type="button" className="work-head" aria-expanded={open} disabled={!steps.length} onClick={() => setUser(!open)}>
        {active ? <><Thinker mood={mood} size={20} /><span className="shimmer" dir="auto">{m.metadata.room === 'now' ? (fa ? 'در حال خلاصه کردن بخش‌های قدیمی گفت‌وگو' : 'Summarising the older part of this chat first') : tool ? (fa ? (tool.tool ? `${tool.verb} ${tool.what}` : `در حال جست‌وجو: ${tool.what}`) : `${tool.verb} ${tool.what}`) : fa ? 'در حال فکر کردن' : 'Thinking'}</span><Seconds from={m.metadata.startedAt ?? m.created} /></> : <span>{fa ? `${Math.max(1, Math.round(took / 1000))} ثانیه فکر کرد${searches ? ` و ${searches} بار ${used ? 'از ابزارها کمک گرفت' : 'جست‌وجو کرد'}` : ''}` : searches ? `Worked for ${secs(took)}, ${searches} ${used ? (searches === 1 ? 'step' : 'steps') : searches === 1 ? 'lookup' : 'lookups'}` : `Thought for ${secs(took)}`}</span>}
        {steps.length > 0 && <ChevronRight className="turn" />}
      </button>
      <AnimatePresence initial={false}>{open && steps.length > 0 && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.42, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.26, ease } }} style={{ overflow: 'hidden' }}>
        <div ref={body} className="work-body">{steps.map((p, i) => {
          if (p.type === 'reasoning') return <div key={i} className="thought"><i /><Prose text={p.text.trim()} /></div>;
          const l = toolLine(p); return <div key={i} className={`lookup${doneTool(p) ? '' : ' now'}`}>{l.tool ? <Cable /> : <Globe />}<span dir="auto">{doneTool(p) ? l.done : l.verb} {l.url && /^https?:/.test(l.url) ? <a href={l.url} target="_blank" rel="noreferrer noopener">{l.what}</a> : <b>{l.what}</b>}{p.state === 'output-error' && ' (failed)'}</span></div>;
        })}</div></motion.div>}</AnimatePresence>
    </div>
  );
}

function Versions({ m, all }: { m: ChatMessage; all: ChatMessage[] }) {
  const i = all.findIndex((x) => x.id === m.id);
  if (all.length < 2) return null;
  return <div className="versions"><button type="button" aria-label="Previous version" disabled={i <= 0} onClick={() => showVersion(m.threadId, all[i - 1]!)}><ChevronLeft /></button><span>{i + 1} / {all.length}</span><button type="button" aria-label="Next version" disabled={i >= all.length - 1} onClick={() => showVersion(m.threadId, all[i + 1]!)}><ChevronRight /></button></div>;
}
function CopyBtn({ text }: { text: () => string }) {
  const [ok, set] = useState(false);
  return <IconBtn label={ok ? 'Copied' : 'Copy'} side="bottom" onClick={async () => { if (await copyText(text())) { set(true); setTimeout(() => set(false), 1500); } }}>{ok ? <Check /> : <Copy />}</IconBtn>;
}
function Speak({ text }: { text: () => string }) {
  const [on, set] = useState(false), mouth = useRef<Mouth | null>(null), own = useApp((s) => !!s.voice?.packs.some((p) => p.id === 'fa' && p.state === 'ready'));
  useEffect(() => () => { mouth.current?.close(); if (on) speechSynthesis?.cancel(); }, []);
  if (!own && !('speechSynthesis' in window)) return null;
  return <IconBtn label={on ? 'Stop reading' : 'Read aloud'} side="bottom" onClick={() => {
    globalThis.speechSynthesis?.cancel(); mouth.current?.close(); mouth.current = null;
    if (on) { set(false); return; }
    // The voices from Live read much better than the browser's, which often knows no Persian at all.
    if (own) { const t = text(), m = (mouth.current = new Mouth(/[\u0600-\u06ff]/.test(t) ? 'fa' : 'en', { start: () => {}, quiet: () => { if (mouth.current === m) { m.close(); mouth.current = null; set(false); } }, error: (e) => toast(e, { tone: 'bad' }) })); void m.context.resume(); const { parts } = cut(t, 0, true); if (!parts.length) return; set(true); parts.forEach((p) => m.say(p)); return; }
    const t = text().replace(/```[\s\S]*?```/g, '').replace(/[#*_`>|]/g, ''), u = new SpeechSynthesisUtterance(t);
    u.lang = /[\u0600-\u06ff]/.test(t) ? 'fa-IR' : 'en-US'; u.onend = u.onerror = () => set(false);
    speechSynthesis.speak(u); set(true);
  }}>{on ? <VolumeX /> : <Volume2 />}</IconBtn>;
}

/** A picture at full size, over the blurred page. */
function Lightbox({ src, name, onClose }: { src: string | null; name: string; onClose: () => void }) {
  useEffect(() => { if (!src) return; const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [src]);
  return createPortal(<AnimatePresence>{src && <motion.div className="veil lightbox" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.25 } }} exit={{ opacity: 0, transition: { duration: 0.15 } }} onClick={onClose}><motion.img src={src} alt={name} initial={{ scale: 0.94, y: 14 }} animate={{ scale: 1, y: 0, transition: { duration: 0.4, ease } }} exit={{ scale: 0.97 }} /></motion.div>}</AnimatePresence>, document.body);
}
export const UserMessage = memo(function UserMessage({ m, versions, busy }: { m: ChatMessage; versions: ChatMessage[]; busy: boolean }) {
  const [edit, setEdit] = useState(false), [sending, setSending] = useState(false), [zoom, setZoom] = useState<{ src: string; name: string } | null>(null), editor = useRef<EditorHandle>(null), dir = useApp((s) => s.settings.direction);
  const body = m.parts.filter((p) => p.type === 'text' || p.type === 'file' || p.type === 'data-file' || p.type === 'data-chat'), text = body.filter((p) => p.type === 'text').map((p) => p.text).join(''), quote = m.parts.find((p) => p.type === 'data-quote'), form = m.parts.find((p) => p.type === 'data-form'), works = m.parts.filter((p) => p.type === 'data-work');
  const pictures = !text.trim() && body.every((p) => p.type === 'file' && p.mediaType.startsWith('image/'));
  const from = m.parts.find((p) => p.type === 'data-from'), plan = m.parts.find((p) => p.type === 'data-schedule');
  const save = async () => {
    const now = editor.current!.read();
    if (sending || now.every((p) => p.type === 'text' && !p.text.trim())) return;
    setSending(true);
    if (await settled(uploadIds(now), () => false)) { setEdit(false); await send({ threadId: m.threadId, parentId: m.parentId, content: toContent(now), extraParts: [quote, form, ...works].filter(Boolean) }); } else toast('A file did not arrive. Click it to try again.', { tone: 'bad' });
    setSending(false);
  };
  const part = (p: any, i: number) => {
    if (p.type === 'text') return <span key={i}>{p.text}</span>;
    if (p.type === 'data-chat') return <button type="button" key={i} className="att att-chat" title={p.data.title} onClick={() => go(`/c/${p.data.id}`)}><span className="att-at">@</span><span className="att-name" dir="auto">{p.data.title}</span></button>;
    const name = p.type === 'file' ? p.filename ?? 'Picture' : p.data.name, image = p.type === 'file' && p.mediaType.startsWith('image/');
    return <button type="button" key={i} dir="ltr" className={`att${pictures ? ' large' : ''}`} title={name} disabled={!image} onClick={() => setZoom({ src: p.url, name })}>{pictures ? <img src={p.url} alt={name} /> : <><span className="att-pic">{image ? <img src={p.url} alt="" /> : <FileText />}</span><span className="att-name">{name}</span></>}</button>;
  };
  // Results of actions belong to the card above, which already shows them.
  if (m.parts.some((p) => p.type === 'data-results')) return null;
  return (
    <motion.article className={`msg user${from ? ' is-from' : ''}`} data-id={m.id} initial={Date.now() - m.created < 3000 ? { opacity: 0, y: 26 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
      {works.map((w) => <button type="button" key={w.data.id} className="fc-chip" onClick={() => set({ work: { id: w.data.id }, canvas: null })}><KindIcon kind={w.data.kind} /><span dir="auto">{w.data.title}</span></button>)}
      {plan && <button type="button" className="from-plan" onClick={() => go('/schedule')}><CalendarClock /><b dir="auto">{plan.data.title}</b><span>{new Date(m.created).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></button>}
      {from && <button type="button" className="from-chat" disabled={!!from.data.outside} onClick={() => go(`/c/${from.data.id}`)}>{from.data.outside ? <Cable /> : <AtSign />}<span>{from.data.outside ? 'From' : 'From the chat'}</span><b dir="auto">{from.data.title}</b></button>}
      {quote && <blockquote dir="auto"><CornerDownRight />{quote.data.text}</blockquote>}
      {edit ? <div className="editing"><Editor ref={editor} label="Edit message" placeholder="" dir={dir} initial={fromParts(body)} locked={sending} onChange={() => {}} onKeyDown={(e) => { if (e.key === 'Escape') setEdit(false); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } }} /><footer><small>The old version stays. Switch with the arrows.</small><Btn onClick={() => setEdit(false)}>Cancel</Btn><Btn kind="main" disabled={sending} onClick={() => void save()}>Send</Btn></footer></div>
        : body.length > 0 && <div className={`bubble${pictures ? ' pictures' : ''}`} dir={dir}>{body.map(part)}</div>}
      {form && <details className="values"><summary>Sent with your choices</summary><pre dir="auto">{Object.entries(form.data).map(([k, v]) => `${k.replace(/^\$/, '')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n')}</pre></details>}
      <div className="acts"><Versions m={m} all={versions} /><CopyBtn text={() => text} />{!from && !plan && <IconBtn label="Edit" side="bottom" disabled={busy} onClick={() => { setEdit(true); setTimeout(() => editor.current?.focus(), 40); }}><Pencil /></IconBtn>}</div>
      <Lightbox src={zoom?.src ?? null} name={zoom?.name ?? ''} onClose={() => setZoom(null)} />
    </motion.article>
  );
});

function Trouble({ m, retry }: { m: ChatMessage; retry: () => void }) {
  const { errorKind: k, error, model = '' } = m.metadata, gpt = model.startsWith('codex');
  return <div className="trouble"><AlertTriangle /><div><b>{k === 'auth' ? `${gpt ? 'ChatGPT' : 'Claude'} needs you to sign in again` : k === 'limit' ? 'This plan has reached its limit for now' : k === 'full' ? 'This chat is too long for the model' : 'The answer did not arrive'}</b><p dir="auto">{k === 'auth' ? 'Your message is saved. Sign in, then try again.' : k === 'limit' ? `${error}. Switch to another model to go on.` : k === 'full' ? 'Summarise the older part and try again, or pick a model that holds more. If your last message is very long, shorten it.' : error}</p><div>{k === 'auth' && <Btn kind="main" onClick={() => go('/settings/models')}>Sign in</Btn>}{k === 'full' && <Btn kind="main" onClick={() => void compactChat(m.threadId).then((c) => c && retry())}><FoldVertical />Summarise and try again</Btn>}<Btn onClick={retry}><RotateCcw />Try again</Btn></div></div></div>;
}

const DID = { saved: ['Remembered', 'به خاطر سپرده شد'], changed: ['Updated in memory', 'در حافظه به‌روز شد'], forgot: ['Forgotten', 'فراموش شد'] } as const;
/** What this answer put into memory. Nothing is saved without showing here. */
function Remembered({ m, fa }: { m: ChatMessage; fa: boolean }) {
  const list = m.metadata.memory ?? [], [all, setAll] = useState(false), shown = all ? list : list.slice(0, 3);
  if (!list.length) return null;
  return <motion.ul className="kept" dir={fa ? 'rtl' : 'ltr'} initial={Date.now() - (m.metadata.finishedAt ?? 0) < 5000 ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>{shown.map((n, i) => <li key={i} className={n.undone ? 'is-back' : ''}><BookmarkCheck /><span>{n.undone ? (fa ? 'برگردانده شد' : 'Taken back') : n.projectId && n.did === 'saved' ? (fa ? 'فقط برای این پروژه به خاطر سپرده شد' : 'Remembered for this project') : DID[n.did][fa ? 1 : 0]}</span><button type="button" className="kept-text" dir="auto" title={fa ? 'دیدن حافظه' : 'See your memory'} onClick={() => go(n.did === 'forgot' || n.undone ? '/memory' : `/memory/${n.id}`)}>{n.text}</button>{!n.undone && <button type="button" onClick={() => void attempt(() => api<MemoryItem[]>(`/messages/${m.id}/memory/${i}/undo`, 'POST'))}><Undo2 />{fa ? 'برگرداندن' : 'Undo'}</button>}</li>)}{list.length > shown.length && <li><button type="button" onClick={() => setAll(true)}>{fa ? `${list.length - 3} مورد دیگر` : `${list.length - 3} more`}</button></li>}</motion.ul>;
}

export const Answer = memo(function Answer({ m, versions, live, last, column, picked, onPick, noted }: { m: ChatMessage; versions: ChatMessage[]; live: boolean; last: boolean; column?: boolean; picked?: boolean; onPick?: () => void; noted?: boolean }) {
  const models = useApp((s) => s.models), hidden = useApp((s) => s.settings.hiddenModels), showMeta = useApp((s) => s.settings.showMeta), temp = useApp((s) => !!s.threads.find((t) => t.id === m.threadId)?.temporary);
  const text = m.metadata.live ? unfeel(textOf(m)) : textOf(m), parts = useMemo(() => segments(text, live), [text, live]), writing = !!text.trim(), meta = m.metadata;
  const retry = (model = meta.model!) => void send({ threadId: m.threadId, parentId: m.parentId, models: [model], ...(meta.make && { make: meta.make }) });
  const ask = (t: string, form?: Record<string, unknown>) => { if (live) return; void send({ threadId: m.threadId, parentId: m.id, text: t, ...(form && { extraParts: [{ type: 'data-form', data: form }] }) }); };
  const asked = useApp((s) => s.messages[m.threadId]?.find((x) => x.id === m.parentId)), fa = rtlText(text) || (!text.trim() && !!asked && rtlText(textOf(asked))) || (!rtlText(text) && parts.every((s) => s.type !== 'text') && isRtl(text));
  const open = parts[parts.length - 1], building = live && open && open.type !== 'text' && open.open, making = building && open.type !== 'ui', offers = parts.filter((s) => s.type !== 'remember' && s.type !== 'app').length, carried = m.metadata.app_done;
  return (
    <article className={`msg answer${fa ? ' fa-text fa' : ''}${column ? ' col' : ''}${picked ? ' picked' : ''}`} data-id={m.id} dir={fa ? 'rtl' : 'ltr'} onClick={onPick}>
      {column && <header className="col-head"><Logo id={meta.model ?? ''} size={15} /><b>{meta.modelName}</b>{picked && <em>Chat continues from here</em>}</header>}
      <Work m={m} live={live} writing={writing} fa={fa} />
      <div className="answer-body">{parts.map((s, i) => <Guard small key={i}>{(() => {
        if (s.type === 'text') return <Prose key={i} text={s.text} live={live && i === parts.length - 1} />;
        if (s.type === 'ui') return <Live key={i} code={s.code} streaming={s.open} onAsk={ask} {...(meta.ui?.[s.index] && { initial: meta.ui[s.index] })} onState={(v) => { if (!live) saveUi(m, s.index, v); }} />;
        if (s.type === 'file') return <FileCard key={i} s={s as any} m={m} live={live} fa={fa} />;
        if (s.type === 'remember') return null;
        if (s.type === 'app') return parts.findIndex((x) => x.type === 'app') === i ? <AppCard key={i} m={m} live={live} fa={fa} /> : null;
        if (s.type === 'edit') return <EditCard key={i} s={s as any} m={m} live={live} fa={fa} />;
        if (s.type === 'suggest') return <SuggestCard key={i} s={s as any} m={m} live={live || i < offers - 1} last={last} onMake={(kind, t) => void send({ threadId: m.threadId, parentId: m.id, text: t, make: kind })} />;
        if (s.type === 'component') return <Saved key={i} index={s.index} code={s.code} open={s.open} messageId={m.id} onAsk={ask} />;
        return <Custom key={i} kind={s.type as 'react'} code={s.code} title={s.title} open={s.open} index={s.index} fa={fa} messageId={m.id} onAsk={ask} />;
      })()}</Guard>)}</div>
      {!live && !!meta.app?.length && !parts.some((s) => s.type === 'app') && <AppCard m={m} live={live} fa={fa} />}
      {!live && <Remembered m={m} fa={fa} />}
      {live && writing && !making && <div className="writing"><Thinker mood="writing" size={17} /><span>{fa ? (building ? 'در حال ساخت رابط' : 'در حال نوشتن') : building ? 'Building the interface' : 'Writing'}</span></div>}
      {!live && meta.status === 'error' && <Trouble m={m} retry={() => retry()} />}
      {!live && meta.status === 'stopped' && <p className="stopped">Stopped. <button type="button" onClick={() => retry()}>Answer again</button></p>}
      {!live && meta.status !== 'error' && !(carried && !last) && <div className="acts">
        <Versions m={m} all={versions} /><CopyBtn text={() => readable(text)} /><Speak text={() => readable(text)} />
        <Pop width={290} button={({ toggle, ref }) => <IconBtn label="Answer again" side="bottom" onClick={toggle} ><span ref={ref} className="anchor"><RotateCcw /></span></IconBtn>}>{(close) => <><Item icon={<RotateCcw />} onClick={() => { close(); retry(); }}>Same model again</Item><h6>Or with another model</h6><div className="pop-scroll">{models.filter((x) => x.id !== meta.model && !hidden.includes(x.id)).map((x) => <Item key={x.id} icon={<Logo id={x.id} size={16} />} onClick={() => { close(); retry(x.id); }}>{x.name}</Item>)}</div></>}</Pop>
        {!temp && <IconBtn label="Branch into a new chat" side="bottom" onClick={() => void fork(m.threadId, m.id)}><GitFork /></IconBtn>}
        <Pop width={230} button={({ toggle, ref }) => <IconBtn label="More" side="bottom" onClick={toggle}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => <>
          <Item icon={<FileText />} onClick={() => { close(); const words = parts.filter((p) => p.type === 'text').map((p) => (p as any).text).join('\n\n') || readable(text), first = words.match(/^#+\s+(.+)$/m)?.[1] ?? (asked ? textOf(asked).slice(0, 70) : ''); void createFile({ title: first || 'From a chat', data: readDoc(words) }).then((f) => f && set({ work: { id: f.id }, canvas: null })); }}>Open as a document</Item>
          <Item icon={<Copy />} onClick={() => { close(); void copyText(text).then(() => toast('Copied with all code')); }}>Copy source</Item>
          <Item icon={<BookmarkPlus />} onClick={() => { close(); const t = String(getSelection() ?? '').trim() || prompt('What should the assistant remember in every chat?'); if (t) void saveList('memories', '/memories', 'POST', { text: t }).then((ok) => ok && toast('Remembered')); }}>Remember something</Item>
          <Item icon={<Trash2 />} danger onClick={() => { close(); void deleteMessage(m); }}>Delete this answer</Item></>}</Pop>
        {showMeta && <small className="meta" dir="ltr">{meta.live && <><AudioLines className="meta-live" /></>}{!column && <><Logo id={meta.model ?? ''} size={12} />{meta.modelName}</>}{meta.effort && <span>{EFFORTS[meta.effort]} thinking</span>}{meta.finishedAt && meta.startedAt && <span>{secs(meta.finishedAt - meta.startedAt)}</span>}{!!meta.output && <span>{meta.output.toLocaleString('en')} tokens</span>}</small>}
      </div>}
      {last && !live && !column && !!meta.followups?.length && <div className="followups">{meta.followups.map((f, i) => <motion.button type="button" key={f} dir="auto" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, ease, delay: i * 0.07 }} onClick={() => ask(f)}><CornerDownRight />{f}</motion.button>)}</div>}
      {noted && meta.compact && <Notes m={m} busy={live} />}
    </article>
  );
});
