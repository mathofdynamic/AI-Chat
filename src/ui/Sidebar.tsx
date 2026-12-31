import { AnimatePresence, motion } from 'motion/react';
import { Archive, AudioLines, Blocks, CalendarClock, Files, ChevronRight, FolderInput, Folder, MoreHorizontal, NotebookPen, PanelLeft, Pencil, Pin, PinOff, Plus, Search, Settings, Sparkles, SquarePen, Trash2, Download } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { Project, Thread } from '../../shared/types';
import { api, attempt, deleteThread, go, patchThread, set, toast, useApp } from '../lib/store';
import { segments, uiText } from '../lib/segments';
import { ease, IconBtn, Item, Logo, Pop, Tip } from './base';
import { ProjectIcon } from './Project';
import { Mark, Thinker } from './Thinker';

const DAY = 86400000;
function buckets(list: Thread[]) {
  const today = new Date().setHours(0, 0, 0, 0), out = new Map<string, Thread[]>();
  for (const t of list) {
    const k = t.updated >= today ? 'Today' : t.updated >= today - DAY ? 'Yesterday' : t.updated >= today - 7 * DAY ? 'Last 7 days' : t.updated >= today - 30 * DAY ? 'Last 30 days' : new Date(t.updated).toLocaleDateString('en', { month: 'long', year: 'numeric' });
    (out.get(k) ?? out.set(k, []).get(k)!).push(t);
  }
  return [...out];
}
export async function exportThread(t: Thread) {
  const d = await attempt(() => api(`/threads/${t.id}`));
  if (!d) return;
  const by = new Map<string, any>(d.messages.map((m: any) => [m.id, m])), path: any[] = [];
  for (let m = by.get(t.leaf ?? ''); m; m = by.get(m.parentId)) path.unshift(m);
  const md = `# ${t.title || 'Conversation'}\n\n${path.map((m) => `## ${m.role === 'user' ? 'You' : m.metadata.modelName ?? 'Assistant'}\n\n${segments(m.parts.filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n\n'), false).map((s) => (s.type === 'text' ? s.text : s.type === 'ui' ? uiText(s.code) : s.type === 'file' ? `[${s.title}]` : s.type === 'edit' || s.type === 'suggest' || s.type === 'remember' || s.type === 'app' ? '' : `\`\`\`${s.type}\n${s.code}\n\`\`\``)).join('\n\n')}`).join('\n\n')}\n`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
  a.download = `${(t.title || 'conversation').replace(/[\\/:*?"<>|]/g, '')}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function ThreadMenu({ t, button, onRename }: { t: Thread; button: (o: any) => React.ReactNode; onRename?: () => void }) {
  const projects = useApp((s) => s.projects);
  return <Pop width={236} button={button}>{(close) => <>
    {onRename && <Item icon={<Pencil />} onClick={() => { close(); setTimeout(onRename, 60); }}>Rename</Item>}
    <Item icon={<Sparkles />} onClick={() => { close(); void attempt(() => api(`/threads/${t.id}/retitle`, 'POST')); toast('Finding a better name'); }}>Name it for me</Item>
    <Item icon={t.pinned ? <PinOff /> : <Pin />} onClick={() => { close(); void patchThread(t.id, { pinned: !t.pinned }); }}>{t.pinned ? 'Unpin' : 'Pin'}</Item>
    <Pop width={220} button={({ toggle, ref }) => <button type="button" className="item" ref={ref} onClick={toggle}><i><FolderInput /></i><span>Move to project</span><ChevronRight className="tick" /></button>}>{(shut) => <div className="pop-scroll">{t.projectId && <Item onClick={() => { shut(); close(); void patchThread(t.id, { projectId: null }); }}>Take out of project</Item>}{projects.map((p) => <Item key={p.id} on={p.id === t.projectId} icon={<ProjectIcon p={p} />} onClick={() => { shut(); close(); void patchThread(t.id, { projectId: p.id }); toast(`Moved to ${p.name}`); }}>{p.name}</Item>)}{!projects.length && <p className="none">No projects yet.</p>}</div>}</Pop>
    <Item icon={<Download />} onClick={() => { close(); void exportThread(t); }}>Export as Markdown</Item>
    <Item icon={<Archive />} onClick={() => { close(); void patchThread(t.id, { archived: !t.archived }); toast(t.archived ? 'Back in your list' : 'Archived', { undo: () => void patchThread(t.id, { archived: t.archived }) }); }}>{t.archived ? 'Take out of archive' : 'Archive'}</Item><hr />
    <Sure onYes={() => { close(); void deleteThread(t.id); }} /></>}</Pop>;
}
const Sure = ({ onYes }: { onYes: () => void }) => { const [ask, set] = useState(false); return <Item danger icon={<Trash2 />} onClick={() => (ask ? onYes() : set(true))}>{ask ? 'Delete for good?' : 'Delete'}</Item>; };

export function Row({ t, active }: { t: Thread; active: boolean }) {
  const live = useApp((s) => Object.values(s.live).includes(t.id) || Object.values(s.away).includes(t.id)), fresh = useApp((s) => s.notices.some((n) => n.path === `/c/${t.id}`)), [edit, setEdit] = useState<string | null>(null), done = useRef(false);
  const save = () => { if (done.current) return; done.current = true; const v = edit?.trim(); setEdit(null); if (v && v !== t.title) void patchThread(t.id, { title: v }); };
  return (
    <motion.div layout="position" transition={{ duration: 0.35, ease }} className={`row${active ? ' on' : ''}`}>
      {edit !== null ? <input autoFocus value={edit} dir="auto" aria-label="Conversation name" onFocus={(e) => { done.current = false; e.target.select(); }} onChange={(e) => setEdit(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { done.current = true; setEdit(null); } }} />
        : <a href={`/c/${t.id}`} dir="auto" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(`/c/${t.id}`); }} onDoubleClick={() => setEdit(t.title)}>{live ? <Thinker mood="writing" size={13} look="grid" /> : fresh && <i className="fresh-dot" />}<AnimatePresence mode="popLayout" initial={false}><motion.span key={t.title} initial={{ opacity: 0, filter: 'blur(4px)' }} animate={{ opacity: 1, filter: 'blur(0px)' }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>{t.title || 'New conversation'}</motion.span></AnimatePresence></a>}
      <ThreadMenu t={t} onRename={() => setEdit(t.title)} button={({ toggle, ref }) => <button type="button" ref={ref} className="more" aria-label={`Options for ${t.title || 'conversation'}`} onClick={toggle}><MoreHorizontal /></button>} />
    </motion.div>
  );
}

export function Sidebar({ rail }: { rail: boolean }) {
  const threads = useApp((s) => s.threads), projects = useApp((s) => s.projects), path = useApp((s) => s.path), name = useApp((s) => s.settings.name), notices = useApp((s) => s.notices);
  const open = path.split('/')[2], [folded, fold] = useState<string[]>([]);
  const { pinned, rest } = useMemo(() => { const l = threads.filter((t) => !t.archived && !t.temporary); return { pinned: l.filter((t) => t.pinned), rest: l.filter((t) => !t.pinned && !t.projectId) }; }, [threads]);
  const nav = [
    { icon: <SquarePen />, label: 'New chat', keys: 'Ctrl Shift O', on: path === '/', go: () => go('/') },
    { icon: <AudioLines />, label: 'Live', on: false, go: () => set({ talk: {}, drawer: false }) },
    { icon: <Search />, label: 'Search', keys: 'Ctrl K', on: false, go: () => set({ palette: true }) },
    { icon: <Files />, label: 'Files', on: path === '/files' || path.startsWith('/f/'), go: () => go('/files') },
    { icon: <CalendarClock />, label: 'Scheduled', on: path === '/schedule', fresh: notices.some((n) => n.path === '/schedule'), go: () => go('/schedule') },
    { icon: <NotebookPen />, label: 'Memory', on: path.startsWith('/memory'), go: () => go('/memory') },
    { icon: <Blocks />, label: 'Components', on: path === '/components', go: () => go('/components') },
  ];
  const link = (p: Project) => <div key={p.id}><div className={`row project${path === `/p/${p.id}` ? ' on' : ''}`}><button type="button" className="fold" aria-label={folded.includes(p.id) ? `Close ${p.name}` : `Open ${p.name}`} aria-expanded={folded.includes(p.id)} onClick={() => fold(folded.includes(p.id) ? folded.filter((f) => f !== p.id) : [...folded, p.id])}><ProjectIcon p={p} /><ChevronRight /></button><a href={`/p/${p.id}`} dir="auto" onClick={(e) => { e.preventDefault(); go(`/p/${p.id}`); }}>{p.name}</a><button type="button" className="more" aria-label={`New chat in ${p.name}`} onClick={() => go(`/p/${p.id}`)}><Plus /></button></div>
    <AnimatePresence initial={false}>{folded.includes(p.id) && <motion.div className="inside" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }}>{threads.filter((t) => t.projectId === p.id && !t.archived).slice(0, 12).map((t) => <Row key={t.id} t={t} active={t.id === open} />)}</motion.div>}</AnimatePresence></div>;
  return (
    <aside className={`sidebar${rail ? ' rail' : ''}`} aria-label="Conversations">
      <header><button type="button" className="brand" aria-label="AI Chat, new chat" onClick={() => go('/')}><Mark size={24} /><b>AI Chat</b></button>{!rail && <IconBtn label="Close sidebar (Ctrl B)" side="bottom" onClick={() => { localStorage.aichatSidebar = '0'; set({ sidebar: false, drawer: false }); }}><PanelLeft /></IconBtn>}</header>
      <nav>{nav.map((n) => { const b = <button type="button" key={n.label} className={`nav${n.on ? ' on' : ''}`} aria-label={n.label} onClick={n.go}>{n.icon}<span>{n.label}</span>{n.keys && <kbd>{n.keys}</kbd>}{n.fresh && <i className="fresh-dot" />}</button>; return rail ? <Tip key={n.label} label={n.label} side="right">{b}</Tip> : b; })}</nav>
      {!rail && <div className="lists">
        <section><h6>Projects<button type="button" aria-label="New project" onClick={() => go('/p/new')}><Plus /></button></h6>{projects.length ? projects.map(link) : <button type="button" className="hint" onClick={() => go('/p/new')}><Folder />Group chats that share files and instructions</button>}</section>
        {pinned.length > 0 && <section><h6>Pinned</h6>{pinned.map((t) => <Row key={t.id} t={t} active={t.id === open} />)}</section>}
        {buckets(rest).map(([k, l]) => <section key={k}><h6>{k}</h6>{l.map((t) => <Row key={t.id} t={t} active={t.id === open} />)}</section>)}
        {!rest.length && !pinned.length && <p className="hint still">Your conversations will appear here, named for you.</p>}
      </div>}
      <footer>{rail ? <Tip label="Settings" side="right"><button type="button" className={`nav${path.startsWith('/settings') ? ' on' : ''}`} aria-label="Settings" onClick={() => go('/settings/look')}><Settings /></button></Tip> : <button type="button" className={`nav${path.startsWith('/settings') ? ' on' : ''}`} onClick={() => go('/settings/look')}><Settings /><span dir="auto">{name || 'Settings'}</span><span className="who"><Logo id="claude" size={13} /><Logo id="codex" size={13} /></span></button>}</footer>
    </aside>
  );
}
