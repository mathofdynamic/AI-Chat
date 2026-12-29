import { AnimatePresence, motion } from 'motion/react';
import { FolderInput, MessagesSquare, MoreHorizontal, Search, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { KIND, type FileKind } from '../../shared/files';
import { go, api, attempt, set, toast, useApp } from '../lib/store';
import { Btn, ease, IconBtn, Item, Pop, Segmented } from '../ui/base';
import { fillComposer } from '../ui/Composer';
import { createFile, loadList, pickFile, removeFile, useFiles, type Listed } from './state';
import { useWidth } from './Slide';
import { Thumb } from './Thumb';
import { ago, DownloadItems, KindIcon } from './Work';
import { CAN_OPEN, openFile } from './import';

export async function importHere(f: File | undefined, projectId: string | null = null) { if (!f) return undefined; toast(`Opening ${f.name}`); try { const r = await openFile(f); return await createFile({ ...r, projectId }); } catch (e) { toast((e as Error).message, { tone: 'bad' }); return undefined; } }
const START: { kind: FileKind; name: string; ask: string }[] = [{ kind: 'doc', name: 'Document', ask: 'Write a document about ' }, { kind: 'sheet', name: 'Spreadsheet', ask: 'Make a spreadsheet to ' }, { kind: 'deck', name: 'Presentation', ask: 'Make a presentation about ' }];

export function FilesPage() {
  const list = useFiles((s) => s.list), [q, setQ] = useState(''), [kind, setKind] = useState<'all' | FileKind>('all'), [over, setOver] = useState(false);
  useEffect(() => { void loadList(); }, []);
  const shown = useMemo(() => (list ?? []).filter((f) => (kind === 'all' || f.kind === kind) && f.title.toLowerCase().includes(q.toLowerCase())), [list, q, kind]);
  const take = async (f?: File) => { const m = await importHere(f); if (m) go(`/f/${m.id}`); }, blank = async (k: FileKind) => { const m = await createFile({ kind: k, title: '' }); if (m) go(`/f/${m.id}`); };
  return <div className={`page files-page${over ? ' is-over' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}>
    <header className="page-head"><h1>Files</h1><p>Documents, spreadsheets and presentations from your chats. Everything stays editable, and any part can be changed by leaving a comment.</p></header>
    <div className="fp-new">{START.map((s, i) => <motion.article key={s.kind} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease, delay: i * 0.06 }}><i className={`fo-art fo-${s.kind}`} aria-hidden><u /><u /><u /></i><div><b>{s.name}</b><span><Btn className="slim" onClick={() => { go('/'); setTimeout(() => fillComposer(s.ask), 120); }}>Ask the AI</Btn><Btn kind="quiet" onClick={() => void blank(s.kind)}>Start empty</Btn></span></div></motion.article>)}</div>
    <div className="gallery-bar"><label className="find"><Search /><input placeholder="Find a file" value={q} onChange={(e) => setQ(e.target.value)} /></label><Segmented label="Kind" value={kind} onChange={setKind} options={[{ id: 'all', label: 'All' }, { id: 'doc', label: 'Documents' }, { id: 'sheet', label: 'Spreadsheets' }, { id: 'deck', label: 'Presentations' }]} /><span className="gap" /><Btn onClick={() => void pickFile(CAN_OPEN).then(take)}><Upload />Open from computer</Btn></div>
    {!list ? <div className="loading"><i /><i /><i /></div> : shown.length ? <div className="fp-grid"><AnimatePresence mode="popLayout" initial>{shown.map((f, i) => <Tile key={f.id} f={f} i={i} />)}</AnimatePresence></div>
      : <div className="empty small"><h2>{q || kind !== 'all' ? 'Nothing matches' : 'No files yet'}</h2><p>{q || kind !== 'all' ? 'Try another word or kind.' : 'Tell the AI what you need, such as a proposal, a budget or slides for Monday, and the file appears here. You can also drop a Word, Excel or PowerPoint file on this page.'}</p></div>}
  </div>;
}
function Tile({ f, i }: { f: Listed; i: number }) {
  const projects = useApp((s) => s.projects), project = projects.find((p) => p.id === f.projectId), [pic, w] = useWidth<HTMLSpanElement>();
  return <motion.article layout className={`fp-tile k-${f.kind}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.45, ease, delay: Math.min(i, 10) * 0.035 } }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}>
    <button type="button" className="fp-open" aria-label={`Open ${f.title}`} onClick={() => go(`/f/${f.id}`)}><span ref={pic} className="fp-pic">{w > 0 && <Thumb data={f.preview} width={w - (f.kind === 'deck' ? 24 : 40)} />}</span></button>
    <footer><KindIcon kind={f.kind} /><div><b dir="auto">{f.title}</b><small>{ago(f.updated)}{project && `, ${project.name}`}{f.open > 0 && `, ${f.open} open ${f.open === 1 ? 'comment' : 'comments'}`}</small></div>
      <Pop align="end" width={270} button={({ toggle, ref, open }) => <IconBtn label="More" aria-expanded={open} onClick={toggle}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => <><DownloadItems id={f.id} close={close} /><hr />{f.threadId && <Item icon={<MessagesSquare />} onClick={() => { close(); go(`/c/${f.threadId}`); set({ work: { id: f.id } }); }}>Open its chat</Item>}{projects.length > 0 && <Pop width={220} button={({ toggle, ref }) => <button type="button" className="item" ref={ref} onClick={toggle}><i><FolderInput /></i><span>Move to project</span></button>}>{(shut) => <>{[{ id: null as string | null, name: 'No project' }, ...projects].map((p) => <Item key={p.id ?? 'none'} on={p.id === f.projectId} onClick={() => { shut(); close(); void attempt(() => api(`/files/${f.id}`, 'PATCH', { projectId: p.id })); }}>{p.name}</Item>)}</>}</Pop>}<Sure onYes={() => { close(); void removeFile(f.id); }} /></>}</Pop></footer></motion.article>;
}
const Sure = ({ onYes }: { onYes: () => void }) => { const [ask, setAsk] = useState(false); return <Item danger icon={<Trash2 />} onClick={() => (ask ? onYes() : setAsk(true))}>{ask ? 'Delete for good?' : 'Delete'}</Item>; };
export { KIND };
