import { AnimatePresence, motion } from 'motion/react';
import { AudioLines, Bell, Cable, ChartNoAxesColumn, Check, ChevronLeft, ChevronRight, CircleUser, Copy, Cpu, Database, Download, ExternalLink, Keyboard, MessageSquareText, Palette, PenLine, Plus, RefreshCw, RotateCcw, Search, Trash2, Wand, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SPECS } from '../../shared/control';
import { findSettings, groupBy, pageOf, PAGES, PLACES, type Key, type PageId, type Place } from '../../shared/settings';
import { BUILTIN_STYLES, DEFAULT_SETTINGS, type Connection, type SavedPrompt, type Settings, type Style, type UiLevel } from '../../shared/types';
import { copyText } from '../genui/kit';
import { api, attempt, get, go, reloadModels, saveList, saveSettings, set, toast, useApp } from '../lib/store';
import { LiveSettings } from '../live/LiveSettings';
import { Btn, Confirm, ease, IconBtn, Logo, Modal, Switch, useMedia } from './base';
import { LEVELS } from './Composer';
import { NotifySettings } from './Notify';
import { changed, Found, Group, Line, One } from './Rows';
import { Row } from './Sidebar';
import { Thinker } from './Thinker';
import { ToolSettings } from './Tools';

/** A text field that saves itself shortly after typing stops. */
function Auto({ k, label, rows, placeholder }: { k: 'name' | 'about' | 'instructions'; label: string; rows?: number; placeholder: string }) {
  const value = useApp((x) => x.settings[k]), [v, setV] = useState(value), save = (x: string) => saveSettings({ [k]: x });
  useEffect(() => { if (v === value) return; const t = setTimeout(() => save(v), 500); return () => clearTimeout(t); }, [v]);
  const p = { value: v, placeholder, 'aria-label': label, dir: 'auto' as const, onChange: (e: any) => setV(e.target.value), onBlur: () => v !== value && save(v) };
  return <label id={`set-${k}`}><span>{label}</span>{rows ? <textarea rows={rows} {...p} /> : <input {...p} />}</label>;
}
/** A page, or some groups of it, exactly as the shared list has them. */
const Groups = ({ page, only }: { page: PageId; only?: string[] }) => <>{PAGES.find((p) => p.id === page)!.groups.filter(([t]) => !only || only.includes(t)).map(([t, items]) => <Group key={t} title={t}>{items.map((k) => typeof k === 'string' && <One key={k} k={k} />)}</Group>)}</>;
const Cards = ({ k, options }: { k: 'files' | 'ui'; options: (readonly [string, string, string])[] }) => { const v = useApp((x) => x.settings[k]); return <div className="styles three" role="radiogroup" aria-label={SPECS[k].en}>{options.map(([id, l, n]) => <button type="button" role="radio" key={id} aria-checked={v === id} className={v === id ? 'on' : ''} onClick={() => saveSettings({ [k]: id } as Partial<Settings>)}><b>{l}{v === id && <Check />}</b><small>{n}</small></button>)}</div>; };

function Look() {
  const s = useApp((x) => x.settings), dir = s.direction === 'auto' ? undefined : s.direction;
  return <><div className="preview" aria-hidden><div className={`is-${s.width} is-${s.density}`}><div className="bubble">How does this look?</div><div className="say"><Thinker mood="thinking" size={18} /><div><p dir={dir ?? 'ltr'}>Like this. Every change shows here at once.</p><p dir={dir ?? 'rtl'}>متن فارسی هم این‌طور دیده می‌شود.</p></div></div></div></div><Groups page="look" /></>;
}

function About() {
  const s = useApp((x) => x.settings), mem = useApp((x) => x.memories), own = useApp((x) => x.styles), [style, setStyle] = useState<Partial<Style> | null>(null);
  return <><Group title="Introduce yourself" note="Goes along with every chat, so answers fit you."><div className="set-fields"><Auto k="name" label="What should it call you?" placeholder="Your name" /><Auto k="about" label="What should it know about you?" rows={3} placeholder="Your work, what you are learning, where you live" /><Auto k="instructions" label="How should it answer?" rows={4} placeholder="Be direct. Use metric units. Show code in TypeScript." /></div></Group>
    <Group id="style" title="Writing style" note="The default for new chats. You can change it for one message in the message box." action={<Btn onClick={() => setStyle({ name: '', description: '', instructions: '' })}><Plus />New style</Btn>}><div className="styles three">{[...BUILTIN_STYLES, ...own].map((x) => <button type="button" key={x.id} className={s.style === x.id ? 'on' : ''} aria-pressed={s.style === x.id} onClick={() => saveSettings({ style: x.id })}><b dir="auto">{x.name}{s.style === x.id && <Check />}</b><small dir="auto">{x.description}</small>{!!x.created && <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); setStyle(x); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); setStyle(x); } }}>Edit</span>}</button>)}</div></Group>
    <Group title="Memory"><One k="memory" /><One k="memoryAuto" /><Line id="notes" label={mem.length ? `${mem.length} saved ${mem.length === 1 ? 'note' : 'notes'}` : 'No notes yet'} note="See, search and change them on their own page"><Btn onClick={() => go('/memory')}>Open memory</Btn></Line></Group>
    <Modal open={!!style} onClose={() => setStyle(null)} title={style?.id ? 'Edit style' : 'New style'}>{style && <form className="form" onSubmit={(e) => { e.preventDefault(); void saveList('styles', '/styles', 'POST', style).then((ok) => ok && setStyle(null)); }}><label><span>Name</span><input autoFocus dir="auto" value={style.name} onChange={(e) => setStyle({ ...style, name: e.target.value })} /></label><label><span>In a few words</span><input dir="auto" value={style.description} onChange={(e) => setStyle({ ...style, description: e.target.value })} /></label><label><span>How should it write?</span><textarea dir="auto" rows={6} value={style.instructions} onChange={(e) => setStyle({ ...style, instructions: e.target.value })} placeholder="Describe it, or paste a sample of your own writing to follow." /></label><footer>{style.id && <Btn kind="danger" onClick={() => void saveList('styles', `/styles/${style.id}`, 'DELETE').then(() => { if (s.style === style.id) saveSettings({ style: 'normal' }); if (get().style === style.id) set({ style: 'normal' }); setStyle(null); })}>Delete</Btn>}<span className="gap" /><Btn onClick={() => setStyle(null)}>Cancel</Btn><Btn kind="main" type="submit" disabled={!style.name?.trim() || !style.instructions?.trim()}>Save</Btn></footer></form>}</Modal></>;
}

function Writing() {
  const list = useApp((x) => x.prompts), [p, setP] = useState<Partial<SavedPrompt> | null>(null);
  return <><Group title="While you write" note="A small model of the same company reads your draft before you send it. Text that looks like a password or key is never sent for this."><One k="smart" /><One k="complete" /><One k="predict" /></Group>
    <Groups page="writing" only={['Sending and speaking']} />
    <Group id="prompts" title="Saved prompts" note="Requests you often type. Write / in an empty message to use one." action={<Btn onClick={() => setP({ title: '', body: '' })}><Plus />New prompt</Btn>}>{list.length ? <div className="styles">{list.map((x) => <button type="button" key={x.id} onClick={() => setP(x)}><b dir="auto">{x.title}</b><small dir="auto">{x.body.slice(0, 140)}</small></button>)}</div> : <p className="set-note">None yet. A good first one: “Rewrite this as a friendly email:”.</p>}</Group>
    <Modal open={!!p} onClose={() => setP(null)} title={p?.id ? 'Edit prompt' : 'New prompt'}>{p && <form className="form" onSubmit={(e) => { e.preventDefault(); void saveList('prompts', '/prompts', 'POST', p).then((ok) => ok && setP(null)); }}><label><span>Name</span><input autoFocus dir="auto" value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></label><label><span>Prompt</span><textarea dir="auto" rows={7} value={p.body} onChange={(e) => setP({ ...p, body: e.target.value })} /></label><footer>{p.id && <Btn kind="danger" onClick={() => void saveList('prompts', `/prompts/${p.id}`, 'DELETE').then(() => setP(null))}>Delete</Btn>}<span className="gap" /><Btn onClick={() => setP(null)}>Cancel</Btn><Btn kind="main" type="submit" disabled={!p.title?.trim() || !p.body?.trim()}>Save</Btn></footer></form>}</Modal></>;
}

function Answers() {
  const off = useApp((x) => x.settings.disabledComponents.length);
  return <><Group id="ui" title="How answers look" note="The default for new chats. You can change it for one message in the message box."><Cards k="ui" options={(Object.keys(LEVELS) as UiLevel[]).map((l) => [l, ...LEVELS[l]] as const)} /></Group>
    <Group id="files" title="Documents, spreadsheets and presentations" note="The assistant notices when you need a real file, not only an answer."><Cards k="files" options={[['auto', 'Make it for me', 'Creates the file when it is clearly needed, and suggests one when it would help'], ['ask', 'Ask me first', 'Only suggests, unless you ask for a file yourself'], ['off', 'Never', 'You can still start one from the + menu']]} /></Group>
    <Groups page="interfaces" only={['Around the answer']} />
    <Group title="Components"><Line id="disabledComponents" label="Ready-made components" note={off ? `${off} switched off` : 'All switched on'}><Btn onClick={() => go('/components')}>Open the library</Btn></Line><One k="customReact" /></Group></>;
}

const STATE: Record<Connection['state'], [string, string]> = { ready: ['Connected', 'good'], expired: ['Not connected', 'bad'], 'signed-out': ['Not signed in', 'bad'], missing: ['Not installed', ''], unknown: ['Not sure', ''] };
function CodexLogin({ onDone }: { onDone: () => void }) {
  const [l, setL] = useState<{ state: string; url?: string; code?: string; message?: string }>({ state: 'starting' });
  useEffect(() => {
    let on = true;
    const poll = async (first: boolean) => { const r = await attempt(() => api('/connections/codex/login', first ? 'POST' : 'GET')); if (!on || !r) return; setL(r); if (r.state === 'done') { toast('ChatGPT is connected'); onDone(); } else if (r.state !== 'failed') setTimeout(() => void poll(false), 1500); };
    void poll(true);
    return () => { on = false; void api('/connections/codex/login', 'DELETE').catch(() => {}); };
  }, []);
  return <div className="login">{l.state === 'waiting' ? <><ol><li>Open the sign-in page. Any device works.</li><li>Enter this code there.</li></ol><button type="button" className="code" onClick={() => void copyText(l.code!).then(() => toast('Code copied'))}>{l.code}<Copy /></button><a className="btn main" href={l.url} target="_blank" rel="noreferrer noopener">Open the sign-in page<ExternalLink /></a><p><Thinker mood="thinking" size={16} />Waiting for you to finish. This closes by itself.</p></> : l.state === 'failed' ? <p>{l.message} If your account asks for it, turn on device code sign-in under Security in ChatGPT settings, then try again.</p> : <p><Thinker mood="thinking" size={16} />Getting a code</p>}</div>;
}
interface End { id?: string; name: string; baseURL: string; apiKey: string; models: string; hasKey?: boolean }
/** The models of one service. Folded, because some services have a long list of old ones. */
function Family({ name, list, only, at }: { name: string; list: ReturnType<typeof get>['models']; only: boolean; at?: string }) {
  const hidden = useApp((x) => x.settings.hiddenModels), [open, setOpen] = useState(only || at === 'hiddenModels'), shown = list.filter((m) => !hidden.includes(m.id)).length;
  return <div className="family"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Logo id={list[0]!.id} size={18} /><b>{name}</b><small>{shown === list.length ? `All ${list.length} shown` : `${shown} of ${list.length} shown`}</small><ChevronRight className="turn" /></button>
    <AnimatePresence initial={false}>{open && <motion.div className="model-list" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.36, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.2 } }}>{list.map((m) => <label key={m.id}><span>{m.name}<small>{m.hint}</small></span><Switch label={`Show ${m.name}`} on={!hidden.includes(m.id)} onChange={(on) => saveSettings({ hiddenModels: on ? hidden.filter((h) => h !== m.id) : [...hidden, m.id] })} /></label>)}</motion.div>}</AnimatePresence></div>;
}
function Models({ at }: { at?: string }) {
  const [list, setList] = useState<Connection[] | null>(null), [login, setLogin] = useState(false), [ends, setEnds] = useState<any[]>([]), [end, setEnd] = useState<End | null>(null), models = useApp((x) => x.models);
  const load = async (fresh = false) => { const [c, e] = await Promise.all([attempt(() => api(`/connections${fresh ? '?fresh=1' : ''}`)), attempt(() => api('/endpoints')), reloadModels()]); if (c) setList(c); if (e) setEnds(e); };
  useEffect(() => { void load(); }, []);
  const families = groupBy(models, (m) => m.providerName);
  return <><Groups page="models" only={['New chats']} />
    <Group id="services" title="Services" note="AI Chat uses the apps already signed in on this computer. It never sees your passwords." action={<IconBtn label="Check again" onClick={() => void load(true)}><RefreshCw /></IconBtn>}>{!list ? <div className="loading slim"><i /><i /></div> : list.map((c) => <div className="service" key={c.id}><span className="mark"><Logo id={c.id} size={22} /></span><div><b>{c.name}</b><small>{c.detail}</small></div><em className={STATE[c.state][1]}>{STATE[c.state][0]}</em>{c.id === 'codex' && c.state !== 'missing' && <Btn kind={c.state === 'ready' ? 'plain' : 'main'} onClick={() => setLogin(true)}>{c.state === 'ready' ? 'Sign in again' : 'Sign in'}</Btn>}{c.kind === 'endpoint' && <Btn onClick={() => { const e = ends.find((x) => x.id === c.id); if (e) setEnd({ ...e, apiKey: '', models: e.models.join('\n') }); }}>Edit</Btn>}</div>)}
      {list?.some((c) => c.id === 'claude' && c.state !== 'ready') && <p className="set-note">To sign in to Claude, run <code>claude auth login</code> on the computer where AI Chat runs, then check again.</p>}
      <Line id="endpoints" label="Another service" note="Gemini, Grok, OpenRouter, Ollama or any OpenAI-compatible address. Keys stay in a private file on this computer"><Btn onClick={() => setEnd({ name: '', baseURL: '', apiKey: '', models: '' })}><Plus />Add</Btn></Line></Group>
    <Group id="hiddenModels" title="Models in the menu" note="Hide the ones you never use.">{families.map(([name, l]) => <Family key={name} name={name} list={l} only={families.length === 1} at={at} />)}</Group>
    <Modal open={login} onClose={() => { setLogin(false); void load(true); }} title="Sign in to ChatGPT">{login && <CodexLogin onDone={() => { setLogin(false); void load(true); }} />}</Modal>
    <Modal open={!!end} onClose={() => setEnd(null)} title={end?.id ? 'Edit service' : 'Add a service'}>{end && <form className="form" onSubmit={(e) => { e.preventDefault(); void attempt(() => api('/endpoints', 'POST', { ...end, models: end.models.split(/[\n,]/) })).then((ok) => { if (ok) { setEnd(null); void load(true); } }); }}><label><span>Name</span><input autoFocus value={end.name} placeholder="Ollama" onChange={(e) => setEnd({ ...end, name: e.target.value })} /></label><label><span>Address</span><input dir="ltr" value={end.baseURL} placeholder="http://localhost:11434/v1" onChange={(e) => setEnd({ ...end, baseURL: e.target.value })} /></label><label><span>API key{end.hasKey ? ' (saved, leave empty to keep it)' : ', if it needs one'}</span><input type="password" autoComplete="off" value={end.apiKey} onChange={(e) => setEnd({ ...end, apiKey: e.target.value })} /></label><label><span>Model names, one per line</span><textarea dir="ltr" rows={3} value={end.models} onChange={(e) => setEnd({ ...end, models: e.target.value })} /></label><footer>{end.id && <Btn kind="danger" onClick={() => void attempt(() => api(`/endpoints/${end.id}`, 'DELETE')).then(() => { setEnd(null); void load(true); })}>Remove</Btn>}<span className="gap" /><Btn onClick={() => setEnd(null)}>Cancel</Btn><Btn kind="main" type="submit" disabled={!end.baseURL || !end.models.trim()}>Save</Btn></footer></form>}</Modal></>;
}

function Usage() {
  const [rows, setRows] = useState<{ day: string; model: string; messages: number; input: number; output: number }[] | null>(null), models = useApp((x) => x.models), [at, setAt] = useState<number | null>(null);
  useEffect(() => { void attempt(() => api('/usage')).then((r) => setRows(r ?? [])); }, []);
  const d = useMemo(() => {
    const days = Array.from({ length: 30 }, (_, i) => { const x = new Date(); x.setDate(x.getDate() - 29 + i); return x.toLocaleDateString('en-CA'); }), by = new Map<string, { messages: number; output: number }>(), per = new Map<string, { messages: number; output: number }>();
    for (const r of rows ?? []) { for (const [m, k] of [[by, r.day], [per, r.model]] as const) { const c = m.get(k) ?? { messages: 0, output: 0 }; c.messages += r.messages; c.output += r.output; m.set(k, c); } }
    return { days: days.map((x) => ({ day: x, n: by.get(x)?.messages ?? 0 })), per: [...per].sort((a, b) => b[1].messages - a[1].messages) };
  }, [rows]);
  if (!rows) return <div className="loading slim"><i /><i /></div>;
  if (!rows.length) return <div className="empty small" id="set-days"><h2>Nothing to show yet</h2><p>Your answers per day and per model appear here after the first chat.</p></div>;
  const max = Math.max(1, ...d.days.map((x) => x.n)), most = d.per[0]?.[1].messages ?? 1, on = at === null ? null : d.days[at];
  return <><Group id="days" title={on ? `${on.n} ${on.n === 1 ? 'answer' : 'answers'} on ${new Date(`${on.day}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'long' })}` : `${d.days.reduce((s, x) => s + x.n, 0)} answers in 30 days`}><div className="usage-days" onPointerLeave={() => setAt(null)}>{d.days.map((x, i) => <button type="button" key={x.day} aria-label={`${x.day}: ${x.n}`} className={`${at === i ? 'on' : ''}${x.n ? '' : ' zero'}`} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} style={{ '--k': x.n / max, '--i': i } as any}><i>{x.n > 0 && x.n === max && <b>{x.n}</b>}</i></button>)}</div><div className="usage-axis">{[0, 10, 20, 29].map((i) => <span key={i}>{i === 29 ? 'Today' : new Date(`${d.days[i]!.day}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'short' })}</span>)}</div></Group>
    <Group title="By model" note="Counted by AI Chat. The limits of your plans are set by Claude and ChatGPT."><div className="usage-models">{d.per.map(([m, v], i) => <div key={m} style={{ '--k': v.messages / most, '--i': i } as any}><Logo id={m} size={16} /><span>{models.find((x) => x.id === m)?.name ?? m.split(':')[1]}</span><i /><b>{v.messages}</b><small>{v.output.toLocaleString('en', { notation: 'compact' })} tokens written</small></div>)}</div></Group></>;
}

const KEYS = [['Anywhere', [['Ctrl K', 'Search everything'], ['Ctrl Shift O', 'New chat'], ['Ctrl B', 'Show or hide the sidebar'], ['Ctrl ,', 'Settings'], ['Ctrl .', 'Stop the answer'], ['Esc', 'Close what is open']]],
  ['In the message box', [['Tab', 'Take the grey text'], ['Alt Enter', 'Take the first improvement of smart prompt'], ['/', 'Saved prompts, in an empty message'], ['@', 'Mention another chat'], ['Shift Enter', 'New line']]],
  ['In Live', [['Space', 'Interrupt the voice'], ['M', 'Microphone on or off']]]] as const;
const Keys = () => <>{KEYS.map(([t, l], i) => <Group key={t} title={t} id={i ? undefined : 'shortcuts'}>{l.map(([k, name]) => <Line key={k} label={name}><span className="kbds">{k.split(' ').map((x) => <kbd key={x}>{x}</kbd>)}</span></Line>)}</Group>)}</>;
function Data() {
  const threads = useApp((x) => x.threads), old = threads.filter((t) => t.archived);
  return <><Group title="Your data" note="Everything is stored on this computer. Messages leave it only when they go to the model you picked."><Line id="export" label="Export everything" note="Chats, projects, prompts and settings in one file"><a className="btn plain" href="/api/export" download><Download />Export</a></Line><Line id="wipe" label="Delete all chats" note="Projects, prompts and memories stay. This cannot be undone"><Confirm label="Delete all" sure={`Delete ${threads.length} chats?`} icon={<Trash2 />} onYes={() => void attempt(() => api('/threads', 'DELETE')).then((ok) => { if (ok) { set({ threads: [], messages: {} }); toast('All chats deleted'); } })} /></Line></Group>
    <Group id="archive" title="Archived chats">{old.length ? <div className="archived">{old.map((t) => <Row key={t.id} t={t} active={false} />)}</div> : <p className="set-note">Nothing archived. Archive a chat from its menu to tidy the sidebar without losing it.</p>}</Group></>;
}

const ICONS: Record<PageId, typeof Palette> = { look: Palette, assistant: CircleUser, writing: PenLine, interfaces: MessageSquareText, auto: Wand, live: AudioLines, models: Cpu, tools: Cable, notifications: Bell, usage: ChartNoAxesColumn, keys: Keyboard, data: Database };
const VIEWS: Record<PageId, (at?: string) => ReactNode> = { look: () => <Look />, assistant: () => <About />, writing: () => <Writing />, interfaces: () => <Answers />, auto: () => <Groups page="auto" />, live: () => <LiveSettings />, models: (at) => <Models at={at} />, tools: () => <ToolSettings />, notifications: () => <NotifySettings />, usage: () => <Usage />, keys: () => <Keys />, data: () => <Data /> };

/** Everything that matches, ready to change right here. */
function Results({ q, found }: { q: string; found: Place[] }) {
  if (!found.length) return <div className="set-none"><h2>Nothing found for “{q.trim()}”</h2><p>Try another word, in English or Persian. You can also ask in any chat, such as “make the text bigger”.</p></div>;
  return <>{groupBy(found, (p) => p.page).map(([page, l]) => <Group key={page} title={l[0]!.pageName} action={<button type="button" className="set-open" onClick={() => go(`/settings/${page}`)}>Open page<ChevronRight /></button>}>{l.map((p) => <Found key={p.id} page={p.page} id={p.id} k={p.key} label={p.en} />)}</Group>)}</>;
}
/** Back to how the page came, with a way to undo it. */
function ResetPage({ id }: { id: PageId }) {
  const s = useApp((x) => x.settings), keys = PLACES.flatMap((p) => (p.page === id && p.key && changed(p.key, s) ? [p.key] : []));
  if (keys.length < 2) return null; // a single one has its own button
  const pick = (from: Settings) => Object.fromEntries(keys.map((k: Key) => [k, from[k]])) as Partial<Settings>;
  return <Btn kind="quiet" className="set-reset" onClick={() => { const old = pick(s); saveSettings(pick(DEFAULT_SETTINGS)); toast(`${keys.length} settings are back to the default`, { undo: () => saveSettings(old) }); }}><RotateCcw />Reset {keys.length} changes</Btn>;
}

export function SettingsView({ tab, at }: { tab?: string; at?: string }) {
  const narrow = useMedia('(max-width: 860px)'), s = useApp((x) => x.settings), [q, setQ] = useState(''), nav = useRef<HTMLElement>(null), page = pageOf(tab) ?? (narrow ? undefined : PAGES[0]), spot = at ?? (tab !== page?.id ? tab : undefined);
  const found = useMemo(() => findSettings(q, s), [q, s]), looking = !!q.trim();
  useEffect(() => { nav.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }, [page]);
  useEffect(() => { // arriving from a search: go to the row and point at it, also when it loads a little later
    if (!spot || !page) return;
    let tries = 0, t: ReturnType<typeof setTimeout>;
    const look = () => {
      const el = document.getElementById(`set-${spot}`);
      if (!el) { if (tries++ < 40) t = setTimeout(look, 100); return; }
      el.scrollIntoView({ block: el.offsetHeight > 200 ? 'start' : 'center' }); el.classList.add('is-lit');
      t = setTimeout(() => el.classList.remove('is-lit'), 2600);
    };
    look();
    return () => clearTimeout(t);
  }, [spot, page]);
  const results = <Results q={q} found={found} />;
  return <div className="settings">
    {(!narrow || !page) && <nav ref={nav} aria-label="Settings"><h1>Settings</h1>
      <label className="find"><Search /><input dir="auto" placeholder="Search settings" aria-label="Search settings" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); } if (e.key === 'Enter' && found[0]) go(`/settings/${found[0].page}/${found[0].id}`); }} />{q && <button type="button" aria-label="Clear" onClick={() => setQ('')}><X /></button>}</label>
      {narrow && looking ? <div className="set-hits">{results}</div> : groupBy(PAGES, (p) => p.area).map(([area, l]) => <section key={area}><h6>{area}</h6>{l.map((p) => { const I = ICONS[p.id], on = !looking && p.id === page?.id; return <button type="button" key={p.id} className={`nav${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => { setQ(''); go(`/settings/${p.id}`, !narrow); }}><I /><span>{p.en}{narrow && <small>{p.note}</small>}</span>{narrow && <ChevronRight />}</button>; })}</section>)}</nav>}
    {page && <motion.div key={looking ? 'found' : page.id} className="settings-body" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>{looking ? <>{found.length > 0 && <header className="set-head"><h2>{found.length} {found.length === 1 ? 'setting' : 'settings'} found</h2></header>}{results}</> : <><header className="set-head">{narrow && <IconBtn label="All settings" onClick={() => go('/settings')}><ChevronLeft /></IconBtn>}<div><h2>{page.en}</h2><p>{page.note}</p></div><ResetPage id={page.id} /></header>{VIEWS[page.id](spot)}</>}</motion.div>}</div>;
}
