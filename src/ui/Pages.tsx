import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Code2, Copy, Download, EyeOff, MessageSquarePlus, Save, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findSettings, PAGES } from '../../shared/settings';
import type { SearchHit } from '../../shared/types';
import { copyText } from '../genui/kit';
import { baseGroups, groups, library } from '../genui/library';
import { Live, Sandbox } from '../genui/Live';
import { sample } from '../genui/samples';
import { sampleFa } from '../genui/samples.fa';
import { api, attempt, get, go, saveList, saveSettings, set, toast, useApp, type Artifact } from '../lib/store';
import { Btn, ease, IconBtn, Modal, Segmented, Switch, useMedia } from './base';
import { Composer, fillComposer, Tool } from './Composer';
import { Prose } from './Message';
import { loadList, useFiles } from '../files/state';
import { Starters } from './Starters';
import { Assembling } from './Thinker';
import { WeaveField } from './Weave';

/* ---------- new chat ---------- */
export function Home() {
  const name = useApp((s) => s.settings.name), [temp, setTemp] = useState(false), [peek, setPeek] = useState<string>(), cards = useApp((s) => s.settings.starters), arrived = useRef(false), h = new Date().getHours();
  const hello = useMemo(() => { const part = h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; return name ? `${part}, ${name}` : h < 5 ? 'Working late?' : 'What are we working on?'; }, [name, h]);
  useEffect(() => { arrived.current = true; }, []);
  return (
    <div className={`home${temp ? ' temp' : ''}`}><WeaveField />
      <div className="home-top"><button type="button" className={`tool${temp ? ' on' : ''}`} aria-pressed={temp} onClick={() => setTemp(!temp)}><EyeOff />Temporary chat</button></div>
      <motion.div className="home-mid" initial="a" animate="b" variants={{ b: { transition: { staggerChildren: 0.09 } } }}>
        <motion.h1 dir="auto" variants={{ a: { opacity: 0, y: 18, filter: 'blur(8px)' }, b: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, ease } } }}>{temp ? 'Off the record' : hello}</motion.h1>
        <motion.div className="home-box" variants={{ a: { opacity: 0, y: 20 }, b: { opacity: 1, y: 0, transition: { duration: 0.7, ease } } }}><Composer parentId={null} temporary={temp} autoFocus placeholder={peek} /></motion.div>
        <AnimatePresence>{cards && <motion.div key="cards" className="deal" initial={{ height: arrived.current ? 0 : 'auto' }} animate={{ height: 'auto' }} exit={{ height: 0, transition: { duration: 0.6, ease: [0.5, 0, 0.3, 1] } }} transition={{ duration: 0.6, ease }}><Starters onPeek={setPeek} /></motion.div>}</AnimatePresence>
        <Tool className={`deal-switch${cards ? ' is-out' : ''}`} icon={<ChevronDown />} label={cards ? 'Hide examples' : 'Show examples'} open={cards} aria-label={cards ? 'Hide examples' : 'Show examples'} aria-expanded={cards} onClick={() => { setPeek(undefined); saveSettings({ starters: !cards }); }} />
      </motion.div>
    </div>
  );
}

/* ---------- components ---------- */
const BLURB: Record<string, string> = Object.fromEntries(Object.values(library.components as Record<string, any>).map((c) => [c.name, String(c.description).split(/(?<=[^.]{12})\. |, such as|: /)[0]!.replace(/\.$/, '')]));
const LABEL: Record<string, string> = { ApiEndpoint: 'API endpoint', ProsCons: 'Pros and cons' };
const nice = (n: string) => LABEL[n] ?? n.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/ ([A-Z])(?=[a-z])/g, (_, c) => ` ${c.toLowerCase()}`);
function Shown({ name, fa }: { name: string; fa: boolean }) {
  const ref = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(false);
  useEffect(() => { const o = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setSeen(true); o.disconnect(); } }, { rootMargin: '160px' }); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return <div ref={ref} className="demo">{seen && <Live key={String(fa)} code={fa ? sampleFa(name) : sample(name)} streaming={false} onAsk={(t) => toast(`In a chat, this would send: “${t}”`)} />}</div>;
}
export function Gallery() {
  const off = useApp((s) => s.settings.disabledComponents), mine = useApp((s) => s.components), [q, setQ] = useState(''), [tab, setTab] = useState('all'), [fa, setFa] = useState(false), [edit, setEdit] = useState<(typeof mine)[number] | null>(null);
  const total = groups.reduce((n, g) => n + g.components.length, 0), blocks = baseGroups.reduce((n, g) => n + g.components.length, 0);
  const toggle = (n: string) => saveSettings({ disabledComponents: off.includes(n) ? off.filter((x) => x !== n) : [...off, n] });
  const match = (n: string) => `${nice(n)} ${BLURB[n]}`.toLowerCase().includes(q.toLowerCase());
  const list = groups.map((g) => ({ ...g, names: (g.components as any[]).map((c) => c.name as string).filter(match) })).filter((g) => (tab === 'all' || tab === g.name) && g.names.length);
  return (
    <div className="page gallery"><header className="page-head"><h1>Components</h1><p>{total} finished components the AI can put in an answer, all live here with sample data. Switch off the ones you never want. It also builds with {blocks} smaller blocks, and writes its own React components when nothing here fits.</p></header>
      <div className="gallery-bar"><label className="find"><Search /><input placeholder="Find a component" value={q} onChange={(e) => setQ(e.target.value)} /></label><Segmented label="Group" value={tab} onChange={setTab} options={[{ id: 'all', label: 'All' }, ...groups.map((g) => ({ id: g.name, label: g.short })), { id: 'mine', label: `Yours${mine.length ? ` (${mine.length})` : ''}` }]} /><span className="gap" /><Segmented label="Sample language" value={fa ? 'fa' : 'en'} onChange={(v) => setFa(v === 'fa')} options={[{ id: 'en', label: 'English' }, { id: 'fa', label: 'فارسی' }]} /></div>
      {tab === 'mine' ? (mine.length ? <div className="gallery-grid">{mine.map((c) => <article key={c.id} className="tile"><header><div><h3>{c.name}</h3><p dir="auto">{c.description || 'No description yet'}</p></div><Switch label={`Use ${c.name}`} on={c.enabled} onChange={(enabled) => void saveList('components', '/components', 'POST', { ...c, enabled })} /></header><div className="demo"><Sandbox kind="react" code={c.code} props={c.props} /></div><footer><Btn kind="quiet" onClick={() => setEdit(c)}><Code2 />Edit</Btn><Btn kind="quiet" onClick={() => void saveList('components', `/components/${c.id}`, 'DELETE')}><Trash2 />Delete</Btn></footer></article>)}</div>
        : <div className="empty small"><h2>Nothing saved yet</h2><p>Ask for a custom component in any chat, open it, and press Save. From then on every model can use it by name.</p><Btn kind="main" onClick={() => { go('/'); setTimeout(() => fillComposer('Build me a custom component: '), 100); }}>Ask for one</Btn></div>)
        : list.map((g) => <section key={g.name}><h2>{g.short}<small>{g.names.length}</small></h2><div className="gallery-grid">{g.names.map((n) => <article key={n} className={`tile${off.includes(n) ? ' off' : ''}`}><header><div><h3>{nice(n)}</h3><p>{BLURB[n]}</p></div><Switch label={`Use ${nice(n)}`} on={!off.includes(n)} onChange={() => toggle(n)} /></header><Shown name={n} fa={fa} /><footer><Btn kind="quiet" onClick={() => { go('/'); setTimeout(() => fillComposer(`Use a ${nice(n).toLowerCase()} to show me `), 100); }}><MessageSquarePlus />Ask with this</Btn></footer></article>)}</div></section>)}
      {tab !== 'mine' && !list.length && <div className="empty small"><h2>No component matches “{q}”</h2><p>The AI can still write one for you.</p></div>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Edit component" wide>{edit && <form className="form" onSubmit={(e) => { e.preventDefault(); try { JSON.parse(edit.props); } catch { toast('Example values must be valid JSON', { tone: 'bad' }); return; } void saveList('components', '/components', 'POST', edit).then((ok) => { if (ok) { setEdit(null); toast('Saved'); } }); }}>
        <label><span>Name</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label><label><span>When should the AI use it?</span><input dir="auto" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label><label><span>Example values (JSON)</span><input className="mono" dir="ltr" value={edit.props} onChange={(e) => setEdit({ ...edit, props: e.target.value })} /></label><label><span>Code</span><textarea className="mono" dir="ltr" rows={14} spellCheck={false} value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></label><footer><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="main" type="submit">Save</Btn></footer></form>}</Modal>
    </div>
  );
}

/* ---------- side canvas ---------- */
export function Canvas({ c }: { c: Artifact }) {
  const live = useRef<HTMLTextAreaElement>(null), [tab, setTab] = useState<'view' | 'code'>(c.tab === 'code' ? 'code' : 'view'), [code, setCode] = useState(c.code), [err, setErr] = useState<string | null>(null), [save, setSave] = useState<{ name: string; description: string } | null>(null), [w, setW] = useState(() => Number(localStorage.aichatCanvas) || 50);
  useEffect(() => { setCode(c.code); setErr(null); }, [c.code]);
  useEffect(() => setTab(c.tab === 'code' ? 'code' : 'view'), [c.messageId, c.index, c.tab]);
  useEffect(() => { if (c.open) live.current?.scrollTo({ top: 1e7 }); }, [code, c.open]);
  const down = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code])); a.download = `${c.title.replace(/[^\w-]+/g, '-') || 'component'}.${c.kind === 'react' ? 'tsx' : c.kind}`; a.click(); };
  const drag = (e: React.PointerEvent) => { const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); const box = el.closest('.main')!.getBoundingClientRect(); document.body.classList.add('resizing'); const move = (m: PointerEvent) => { const v = Math.min(72, Math.max(30, ((box.right - m.clientX) / box.width) * 100)); setW(v); localStorage.aichatCanvas = String(v); }; const up = () => { el.removeEventListener('pointermove', move); document.body.classList.remove('resizing'); }; el.addEventListener('pointermove', move); el.addEventListener('pointerup', up, { once: true }); };
  return (
    <motion.section className="canvas" aria-label={c.title} style={{ '--w': `${w}%` } as any} initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.45, ease } }} exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}>
      <div className="grip" onPointerDown={drag} />
      <header><b dir="auto">{c.title}</b><Segmented label="View" value={tab} onChange={setTab} options={[{ id: 'view', label: 'Preview' }, { id: 'code', label: 'Code' }]} /><span className="gap" />
        {c.kind === 'react' && !c.open && <Btn onClick={() => setSave({ name: c.title, description: '' })}><Save />Save</Btn>}<IconBtn label="Copy code" side="bottom" onClick={() => void copyText(code).then(() => toast('Code copied'))}><Copy /></IconBtn><IconBtn label="Download" side="bottom" onClick={down}><Download /></IconBtn><IconBtn label="Close" side="bottom" onClick={() => set({ canvas: null })}><X /></IconBtn></header>
      <div className="canvas-body">{tab === 'view' ? c.open ? <Assembling code={code} starting={false} fill /> : <Sandbox kind={c.kind} code={code} {...(c.props && { props: c.props })} fill onError={setErr} /> : <textarea ref={live} readOnly={c.open} className="mono" dir="ltr" spellCheck={false} aria-label="Code" value={code} onChange={(e) => setCode(e.target.value)} />}</div>
      {err && tab === 'view' && <div className="broken"><span>{err}</span></div>}
      <Modal open={!!save} onClose={() => setSave(null)} title="Save to your components">{save && <form className="form" onSubmit={(e) => { e.preventDefault(); void saveList('components', '/components', 'POST', { name: save.name.replace(/(?:^|\W+)(\w)/g, (_, x) => x.toUpperCase()), description: save.description, code, props: '{}' }).then((ok) => { if (ok) { setSave(null); toast('Saved. Every model can use it now.'); } }); }}>
        <label><span>Name</span><input autoFocus value={save.name} onChange={(e) => setSave({ ...save, name: e.target.value })} /></label><label><span>When should the AI use it?</span><input dir="auto" value={save.description} placeholder="When I ask for a focus timer" onChange={(e) => setSave({ ...save, description: e.target.value })} /></label><footer><Btn onClick={() => setSave(null)}>Cancel</Btn><Btn kind="main" type="submit" disabled={!save.name.trim()}>Save</Btn></footer></form>}</Modal>
    </motion.section>
  );
}

/* ---------- search everything ---------- */
export function Palette() {
  const open = useApp((s) => s.palette), threads = useApp((s) => s.threads), projects = useApp((s) => s.projects), notes = useApp((s) => s.memories), settings = useApp((s) => s.settings), [q, setQ] = useState(''), [hits, setHits] = useState<SearchHit[]>([]), [at, setAt] = useState(0), list = useRef<HTMLDivElement>(null), files = useFiles((s) => s.list);
  useEffect(() => { if (!open) { setQ(''); setHits([]); } else void loadList(); }, [open]);
  useEffect(() => { setAt(0); if (q.trim().length < 2) { setHits([]); return; } let old = false; const t = setTimeout(() => void api(`/search?q=${encodeURIComponent(q)}`).then((h) => { if (!old) setHits(h); }).catch(() => {}), 120); return () => { old = true; clearTimeout(t); }; }, [q]);
  const ql = q.trim().toLowerCase(), has = (s: string) => s.toLowerCase().includes(ql);
  const items = useMemo(() => {
    const cmd = [['New chat', '/'], ['New project', '/p/new'], ['Files', '/files'], ['Scheduled', '/schedule'], ['Memory', '/memory'], ['Components', '/components'], ...PAGES.map((p) => [p.en, `/settings/${p.id}`] as const)] as (readonly [string, string])[];
    return [
      ...threads.filter((t) => !t.temporary && (ql ? has(t.title) : !t.archived)).slice(0, ql ? 8 : 7).map((t) => ({ k: `t${t.id}`, group: ql ? 'Conversations' : 'Recent', label: t.title || 'New conversation', note: '', to: `/c/${t.id}` })),
      ...(files ?? []).filter((f) => ql && has(f.title)).slice(0, 6).map((f) => ({ k: `f${f.id}`, group: 'Files', label: f.title, note: '', to: `/f/${f.id}` })),
      ...projects.filter((p) => ql && has(p.name)).map((p) => ({ k: `p${p.id}`, group: 'Projects', label: p.name, note: '', to: `/p/${p.id}` })),
      ...notes.filter((m) => ql && has(m.text)).slice(0, 5).map((m) => ({ k: `n${m.id}`, group: 'Memory', label: m.text, note: '', to: `/memory/${m.id}` })),
      ...findSettings(ql, settings).slice(0, 6).map((p) => ({ k: `s${p.id}`, group: 'Settings', label: p.en, note: p.pageName, to: `/settings/${p.page}/${p.id}` })),
      ...hits.map((h) => ({ k: `m${h.messageId}`, group: 'In messages', label: h.title || 'New conversation', note: h.snippet, to: `/c/${h.threadId}?m=${h.messageId}` })),
      ...cmd.filter(([l]) => !ql || has(l)).map(([label, to]) => ({ k: to, group: 'Go to', label, note: '', to })),
    ];
  }, [threads, projects, files, notes, settings, hits, ql]);
  useEffect(() => { list.current?.querySelector('.at')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const run = (i: number) => { const x = items[i]; if (!x) return; const [p, s] = x.to.split('?'); go(p!); if (s) { history.replaceState(null, '', x.to); set({ path: p! }); } };
  return <AnimatePresence>{open && <motion.div className="veil top" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.22 } }} exit={{ opacity: 0, transition: { duration: 0.13 } }} onPointerDown={(e) => e.target === e.currentTarget && set({ palette: false })}>
    <motion.div role="dialog" aria-modal aria-label="Search" className="palette glass" initial={{ opacity: 0, y: -18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.34, ease } }} exit={{ opacity: 0, y: -8, transition: { duration: 0.13 } }} onKeyDown={(e) => { if (e.key === 'Escape') set({ palette: false }); if (e.key === 'ArrowDown') { e.preventDefault(); setAt((at + 1) % items.length); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt((at + items.length - 1) % items.length); } if (e.key === 'Enter') { e.preventDefault(); run(at); } }}>
      <label className="find"><Search /><input autoFocus dir="auto" placeholder="Search conversations, messages and settings" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="pop-scroll" ref={list}>{items.map((x, i) => <div key={x.k}>{x.group !== items[i - 1]?.group && <h6>{x.group}</h6>}<button type="button" className={`item${i === at ? ' at' : ''}`} onPointerMove={() => setAt(i)} onClick={() => run(i)}><span dir="auto">{x.label}{x.note && <small dir="auto">{x.note.split(/[\u0001\u0002]/).map((s, j) => (j % 2 ? <mark key={j}>{s}</mark> : s))}</small>}</span></button></div>)}{!items.length && <p className="none">Nothing found for “{q}”.</p>}</div>
    </motion.div></motion.div>}</AnimatePresence>;
}
export { attempt, get, Prose, useMedia };
