import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, BookmarkCheck, Check, Globe, MoreHorizontal, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MEMORY_KINDS, type MemoryItem, type MemoryKind } from '../../shared/types';
import { rtlText } from '../genui/kit';
import { drafts, get, go, saveList, saveSettings, toast, useApp } from '../lib/store';
import { Btn, Confirm, ease, IconBtn, Item, Pop, Switch } from './base';
import { ProjectIcon } from './Project';

const KINDS = Object.entries(MEMORY_KINDS) as [MemoryKind, string][];
const ASK: Record<MemoryKind, string> = { you: 'Add something about you', work: 'Add something about your work', taste: 'Add how you like things' };
const day = (t: number) => new Date(t).toLocaleDateString('en', { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const same = (s: string) => s.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ');
const patch = (id: string, b: object) => saveList('memories', `/memories/${id}`, 'PATCH', b);
/** Forgets notes, with a way back. */
async function forget(some: MemoryItem[]) {
  const ids = new Set(some.map((m) => m.id)), list = get().memories.filter((m) => ids.has(m.id)); // in the order they are kept in
  if (await saveList('memories', '/memories/forget', 'POST', { ids: list.map((m) => m.id) })) toast(list.length === 1 ? 'Forgotten' : `${list.length} notes forgotten`, { undo: () => void saveList('memories', '/memories/restore', 'POST', { items: list }) });
}

/** The found words stand out, also when the note writes them with other Persian letters. */
function Found({ text, q }: { text: string; q: string }) {
  const at = q ? same(text).indexOf(q) : -1;
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<mark>{text.slice(at, at + q.length)}</mark>{text.slice(at + q.length)}</>;
}
function Field({ start, label, onSave, onClose }: { start: string; label: string; onSave: (t: string) => void; onClose: () => void }) {
  const [v, setV] = useState(start), box = useRef<HTMLTextAreaElement>(null), over = useRef(false);
  useLayoutEffect(() => { const b = box.current!; b.style.height = '0'; b.style.height = `${b.scrollHeight}px`; }, [v]);
  useEffect(() => { const b = box.current!; b.focus(); b.setSelectionRange(b.value.length, b.value.length); }, []);
  const end = (save: boolean) => { if (over.current) return; over.current = true; const t = v.replace(/\s+/g, ' ').trim(); if (save && t && t !== start) onSave(t); onClose(); };
  return <textarea ref={box} rows={1} dir="auto" className="me-field" aria-label={label} maxLength={1000} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => end(true)} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') { e.stopPropagation(); end(false); } }} />;
}
function Note({ m, q, lit }: { m: MemoryItem; q: string; lit: boolean }) {
  const [edit, setEdit] = useState(false), projects = useApp((s) => s.projects), chat = useApp((s) => s.threads.find((t) => t.id === m.threadId)), row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (lit) row.current?.scrollIntoView({ block: 'center' }); }, [lit]);
  return <motion.li ref={row} layout="position" className={`me-note${lit ? ' is-lit' : ''}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.16 } }} transition={{ duration: 0.36, ease }}>
    <div dir={rtlText(m.text) ? 'rtl' : 'ltr'}>{edit ? <Field start={m.text} label="Edit the note" onSave={(text) => void patch(m.id, { text })} onClose={() => setEdit(false)} /> : <button type="button" className="me-text" dir="auto" title="Click to edit" onClick={() => setEdit(true)}><Found text={m.text} q={q} /></button>}
      <small>{m.source === 'you' ? 'You wrote this' : chat ? <button type="button" onClick={() => go(`/c/${chat.id}`)}>From <span dir="auto">{chat.title || 'a chat'}</span></button> : 'From a deleted chat'}<span>{day(m.updated ?? m.created)}</span></small></div>
    <span className="me-do"><IconBtn label="Forget" onClick={() => void forget([m])}><Trash2 /></IconBtn>
      <Pop align="end" width={236} button={({ toggle, ref, open }) => <IconBtn label="More" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => { const put = (b: object) => { close(); void patch(m.id, b); }; return <>
        <Item icon={<Pencil />} onClick={() => { close(); setEdit(true); }}>Edit</Item>{chat && <Item icon={<ArrowUpRight />} onClick={() => { close(); go(`/c/${chat.id}`); }}>Open the chat</Item>}
        <h6>Belongs to</h6>{KINDS.map(([k, l]) => <Item key={k} on={m.kind === k} onClick={() => put({ kind: k })}>{l}</Item>)}
        {projects.length > 0 && <><h6>Used in</h6><div className="pop-scroll"><Item icon={<Globe />} on={!m.projectId} onClick={() => put({ projectId: null })}>Every chat</Item>{projects.map((p) => <Item key={p.id} icon={<ProjectIcon p={p} />} on={m.projectId === p.id} note="Only there" onClick={() => put({ projectId: p.id })}>{p.name}</Item>)}</div></>}</>; }}</Pop></span>
  </motion.li>;
}
/** A line that is always ready for one more note. */
function Add({ ask, place }: { ask: string; place: object }) {
  const [v, setV] = useState(''), save = () => { const text = v.trim(); if (text) void saveList('memories', '/memories', 'POST', { text, ...place }).then((ok) => ok && setV('')); };
  return <form className="me-add" onSubmit={(e) => { e.preventDefault(); save(); }}><Plus /><input dir="auto" aria-label={ask} placeholder={ask} maxLength={1000} value={v} onChange={(e) => setV(e.target.value)} />{v.trim() && <IconBtn label="Save" type="submit"><Check /></IconBtn>}</form>;
}

const SAMPLES = [['I’m vegetarian and I cook at home most days', 'Vegetarian, cooks at home most days'], ['From now on keep your answers short', 'Prefers short answers'], ['من معلم ریاضی‌ام و کلاس هشتم درس می‌دم', 'معلم ریاضی کلاس هشتم']] as const;

export function MemoryPage({ at }: { at?: string | undefined }) {
  const list = useApp((s) => s.memories), projects = useApp((s) => s.projects), on = useApp((s) => s.settings.memory), auto = useApp((s) => s.settings.memoryAuto), [q, setQ] = useState(''), [view, setView] = useState('all'), [sorting, setSorting] = useState(false), loose = list.some((m) => !m.kind && !m.projectId), words = same(q.trim());
  useEffect(() => { if (!loose || !on) return; let here = true; setSorting(true); void saveList('memories', '/memories/sort', 'POST').finally(() => here && setSorting(false)); return () => { here = false; }; }, [loose && on]);
  const all = useMemo(() => {
    const newest = [...list].reverse(), general = newest.filter((m) => !m.projectId);
    return [...KINDS.map(([id, name]) => ({ id: id as string, name, notes: general.filter((m) => m.kind === id), ask: ASK[id], place: { kind: id } as object, project: undefined })),
      { id: 'other', name: sorting ? 'Sorting' : 'Other', notes: general.filter((m) => !m.kind), ask: '', place: {}, project: undefined },
      ...projects.map((p) => ({ id: p.id, name: p.name, notes: newest.filter((m) => m.projectId === p.id), ask: 'Add something only this project needs', place: { projectId: p.id } as object, project: p }))].filter((g) => g.id !== 'other' || g.notes.length);
  }, [list, projects, sorting]);
  const now = all.some((g) => g.id === view) ? view : 'all', groups = all.filter((g) => now === 'all' || g.id === now).map((g) => ({ ...g, notes: words ? g.notes.filter((m) => same(m.text).includes(words)) : g.notes })).filter((g) => (words ? g.notes.length : now !== 'all' || !g.project || g.notes.length)), shown = groups.flatMap((g) => g.notes);
  const pick = (id: string, name: string, n: number, p?: (typeof projects)[number]) => <button type="button" key={id} aria-pressed={now === id} className={now === id ? 'on' : ''} onClick={() => setView(id)}>{p && <ProjectIcon p={p} />}<span><bdi>{name}</bdi></span><em>{n}</em></button>;
  const say = (text: string) => { drafts.set('new', [{ type: 'text', text }]); go('/'); };
  return <div className="page memory-page">
    <header className="page-head sc-head"><div><h1>Memory</h1><p>What the assistant knows about you. It reads these notes in every chat, with every model. Temporary chats never see them.</p></div></header>
    {!on && <div className="me-off"><span><b>Memory is off.</b> Your notes are kept, but no chat reads them or adds new ones.</span><Btn onClick={() => saveSettings({ memory: true })}>Turn on</Btn></div>}
    <div className="me-bar">{list.length > 0 && <label className="find"><Search /><input dir="auto" aria-label="Search your notes" placeholder="Search your notes" value={q} onChange={(e) => setQ(e.target.value)} />{q && <button type="button" aria-label="Clear" onClick={() => setQ('')}><X /></button>}</label>}<div className="me-set">{on && <div title="Saves lasting facts you mention. When off, it saves only what you ask it to."><span>Learn from chats</span><Switch label="Learn from chats" on={auto} onChange={(memoryAuto) => saveSettings({ memoryAuto })} /></div>}<div><span>Use memory</span><Switch label="Use memory" on={on} onChange={(memory) => saveSettings({ memory })} /></div></div></div>
    {list.length === 0 && on && <section className="me-start"><h2>Just say it in a chat. The assistant keeps what will matter later.</h2><div>{SAMPLES.map(([say1, kept], i) => <motion.button type="button" key={kept} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease, delay: i * 0.07 }} onClick={() => say(say1)}><span className="bubble" dir="auto">{say1}</span><span className="me-kept" dir="auto"><BookmarkCheck />{kept}</span></motion.button>)}</div></section>}
    <div className={`me-body${on ? '' : ' is-off'}`}>
      <nav className="me-index" aria-label="Groups">{pick('all', 'All notes', list.length)}{all.filter((g) => !g.project).map((g) => pick(g.id, g.name, g.notes.length))}{projects.length > 0 && <h6>Projects</h6>}{all.filter((g) => g.project).map((g) => pick(g.id, g.name, g.notes.length, g.project))}</nav>
      <div className="me-groups">
        {groups.map((g) => <section key={g.id} aria-label={g.name}><h2 dir="auto">{g.project && <ProjectIcon p={g.project} />}{g.id === 'other' && sorting ? <span className="shimmer">Sorting your notes</span> : g.name}{g.project && <small>Only in this project</small>}</h2>
          <ul><AnimatePresence initial={false} mode="popLayout">{g.notes.map((m) => <Note key={m.id} m={m} q={words} lit={m.id === at} />)}</AnimatePresence></ul>{!words && g.ask && <Add ask={g.ask} place={g.place} />}</section>)}
        {words && !shown.length && <p className="me-none">No note mentions “<span dir="auto">{q.trim()}</span>”.{now !== 'all' && <> <button type="button" onClick={() => setView('all')}>Search all notes</button></>}</p>}
        {shown.length > 1 && !words && <footer>{list.length > 160 && <span>{list.length} notes. The assistant stops adding at 200.</span>}<Confirm key={now} label={now === 'all' ? 'Forget everything' : 'Forget this group'} sure={`Forget all ${shown.length}?`} icon={<Trash2 />} onYes={() => void forget(shown)} /></footer>}
      </div>
    </div>
  </div>;
}

/** The notes of one project, beside its files and instructions. */
export function ProjectMemory({ id }: { id: string }) {
  const all = useApp((s) => s.memories), on = useApp((s) => s.settings.memory), list = all.filter((m) => m.projectId === id).reverse();
  return <section className="me-side"><h3>Memory{list.length > 0 && <Btn kind="quiet" onClick={() => go('/memory')}>Open</Btn>}</h3>{!on ? <p className="hint still">Memory is off. <button type="button" onClick={() => go('/memory')}>Open memory</button></p> : <>
    <ul>{list.slice(0, 5).map((m) => <li key={m.id}><button type="button" dir="auto" onClick={() => go(`/memory/${m.id}`)}>{m.text}</button><IconBtn label="Forget" onClick={() => void forget([m])}><Trash2 /></IconBtn></li>)}</ul>{list.length > 5 && <button type="button" className="me-more" onClick={() => go('/memory')}>{list.length - 5} more</button>}
    <Add ask="Only this project’s chats will know it" place={{ projectId: id }} /></>}</section>;
}
