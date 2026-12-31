import { motion } from 'motion/react';
import { Beaker, Book, Briefcase, Code, FileText, Folder, Globe, GraduationCap, Heart, Lightbulb, Megaphone, Palette, Plane, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Project, ProjectFile } from '../../shared/types';
import { readable } from '../lib/segments';
import { api, attempt, get, go, set, toast, useApp } from '../lib/store';
import { Btn, Confirm, ease, IconBtn } from './base';
import { readText } from '../lib/uploads';
import { Composer, kb } from './Composer';
import { ProjectMemory } from './Memory';
import { Row } from './Sidebar';

export const ICONS = { folder: Folder, briefcase: Briefcase, code: Code, book: Book, school: GraduationCap, idea: Lightbulb, design: Palette, travel: Plane, health: Heart, science: Beaker, marketing: Megaphone, world: Globe } as const;
export const COLORS: Record<string, string> = { blue: 'var(--c1)', orange: 'var(--c2)', teal: 'var(--c3)', violet: 'var(--c4)', gold: 'var(--c5)', pink: 'var(--c6)', grey: 'var(--muted)' };
export function ProjectIcon({ p }: { p: Pick<Project, 'icon' | 'color'> }) { const I = ICONS[p.icon as keyof typeof ICONS] ?? Folder; return <I className="project-icon" style={{ color: COLORS[p.color] }} />; }
const refresh = async () => { const b = await api('/boot'); set({ projects: b.projects, threads: b.threads }); };

function Look({ p, onChange }: { p: Pick<Project, 'icon' | 'color'>; onChange: (x: Partial<Project>) => void }) {
  return <div className="look"><div role="radiogroup" aria-label="Icon">{Object.entries(ICONS).map(([k, I]) => <button type="button" role="radio" aria-checked={p.icon === k} aria-label={k} key={k} onClick={() => onChange({ icon: k })}><I style={{ color: p.icon === k ? COLORS[p.color] : undefined }} /></button>)}</div><div role="radiogroup" aria-label="Colour">{Object.entries(COLORS).map(([k, c]) => <button type="button" role="radio" aria-checked={p.color === k} aria-label={k} key={k} className="swatch" style={{ '--sw': c } as any} onClick={() => onChange({ color: k })} />)}</div></div>;
}

export function NewProject() {
  const [p, setP] = useState({ name: '', description: '', instructions: '', icon: 'folder', color: 'blue' }), [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); const r = await attempt(() => api<Project>('/projects', 'POST', p)); setBusy(false); if (r) { await refresh(); go(`/p/${r.id}`, true); } };
  return <div className="page narrow"><header className="page-head"><h1>New project</h1><p>Chats in a project share its instructions and files, so you never explain the same thing twice.</p></header>
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (p.name.trim()) void make(); }}>
      <label><span>Name</span><input autoFocus dir="auto" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="Trip to Japan" /></label>
      <label><span>What is it about?</span><input dir="auto" value={p.description} onChange={(e) => setP({ ...p, description: e.target.value })} placeholder="Planning two weeks in April for two people" /></label>
      <label><span>Instructions for every chat</span><textarea dir="auto" rows={4} value={p.instructions} onChange={(e) => setP({ ...p, instructions: e.target.value })} placeholder="Keep the budget under $4,000. We like food and small towns more than museums." /></label>
      <div className="field"><span>Look</span><Look p={p} onChange={(x) => setP({ ...p, ...x })} /></div>
      <footer><Btn onClick={() => history.back()}>Cancel</Btn><Btn kind="main" type="submit" disabled={!p.name.trim() || busy}>Create project</Btn></footer>
    </form></div>;
}

export function ProjectView({ id }: { id: string }) {
  const notes = useApp((s) => s.memories.filter((m) => m.projectId === id).length);
  const p = useApp((s) => s.projects.find((x) => x.id === id)), all = useApp((s) => s.threads);
  const [files, setFiles] = useState<ProjectFile[]>([]), [previews, setPreviews] = useState<Record<string, string>>({}), [draft, setDraft] = useState<Project>(), pick = useRef<HTMLInputElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { setDraft(p); void attempt(() => api(`/projects/${id}/files`)).then((f) => f && setFiles(f)); void api(`/projects/${id}/previews`).then((r: Record<string, string>) => setPreviews(Object.fromEntries(Object.entries(r).map(([k, t]) => [k, readable(t).replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').slice(0, 150)])))).catch(() => {}); }, [id, !!p]);
  if (!p || !draft) return <div className="empty"><h2>This project is gone</h2><Btn kind="main" onClick={() => go('/')}>Go home</Btn></div>;
  const edit = (x: Partial<Project>) => {
    const next = { ...draft, ...x };
    setDraft(next); clearTimeout(timer.current);
    timer.current = setTimeout(() => { void attempt(() => api(`/projects/${id}`, 'PATCH', { name: next.name.trim() || 'Untitled project', description: next.description, instructions: next.instructions, icon: next.icon, color: next.color })); set({ projects: get().projects.map((q) => (q.id === id ? { ...q, ...next } : q)) }); }, 450);
  };
  const upload = async (list: Iterable<File>) => { for (const f of list) { const r = await readText(f); if (typeof r === 'string') { toast(r, { tone: 'bad' }); continue; } const l = await attempt(() => api(`/projects/${id}/files`, 'POST', { name: f.name, content: r.text })); if (l) setFiles(l); } };
  const threads = all.filter((t) => t.projectId === id && !t.archived);
  return (
    <motion.div className="page project-page" key={id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
      <div className="project-main">
        <header className="project-head"><ProjectIcon p={draft} /><input className="title" aria-label="Project name" dir="auto" value={draft.name} onChange={(e) => edit({ name: e.target.value })} /></header>
        <Composer projectId={id} parentId={null} autoFocus />
        <section className="project-threads"><h3>Conversations</h3>{threads.length ? threads.map((t) => <div key={t.id} className="wide-row"><div className="wide-text"><Row t={t} active={false} />{previews[t.id] && <p dir="auto">{previews[t.id]}</p>}</div><time>{new Date(t.updated).toLocaleDateString('en', { day: 'numeric', month: 'short' })}</time></div>) : <p className="hint still">Start the first one above. It will use the files and instructions beside it.</p>}</section>
      </div>
      <aside className="project-side">
        <section><h3>Instructions</h3><textarea dir="auto" rows={6} aria-label="Project instructions" value={draft.instructions} onChange={(e) => edit({ instructions: e.target.value })} placeholder="How should answers in this project behave? Tone, limits, facts to respect." /></section>
        <section onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files); }}><h3>Files<Btn kind="quiet" onClick={() => pick.current?.click()}><Upload />Add</Btn></h3><input ref={pick} type="file" hidden multiple onChange={(e) => { void upload([...e.target.files!]); e.target.value = ''; }} />
          {files.length ? <ul className="file-list">{files.map((f) => <li key={f.id}><FileText /><span dir="auto">{f.name}<small>{kb(f.size)}</small></span><IconBtn label="Remove" onClick={() => void attempt(() => api(`/projects/${id}/files/${f.id}`, 'DELETE')).then((l) => l && setFiles(l))}><Trash2 /></IconBtn></li>)}</ul> : <button type="button" className="drop" onClick={() => pick.current?.click()}><Upload /><span>Drop text files here<small>Notes, documents, code or data that every chat may use</small></span></button>}</section>
        <ProjectMemory id={id} />
        <section><h3>Look</h3><Look p={draft} onChange={edit} /></section>
        <Confirm label="Delete project" sure={notes ? `Delete it and its ${notes === 1 ? 'note' : `${notes} notes`}?` : 'Delete? Chats are kept'} icon={<Trash2 />} onYes={() => void attempt(() => api(`/projects/${id}`, 'DELETE')).then(async (ok) => { if (ok) { await refresh(); go('/'); toast('Project deleted. Its chats are in your main list.'); } })} />
      </aside>
    </motion.div>
  );
}
