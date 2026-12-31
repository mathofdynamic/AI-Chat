import { AnimatePresence, motion } from 'motion/react';
import { ArrowUp, AtSign, AudioLines, BookMarked, Check, FoldVertical, Globe, LayoutDashboard, Paperclip, Plus, Quote, MessageCircle, Search, Settings2, SlidersHorizontal, Sparkles, Square, TextCursorInput, Star, X } from 'lucide-react';
import { forwardRef, Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BUILTIN_STYLES, type Effort, type ModelInfo, type UiLevel } from '../../shared/types';
import { compactCommand, restOf } from '../../shared/room';
import { rtlText } from '../genui/kit';
import { RoomTool } from './Room';
import { Glow, useReady, useRest, useSmart } from './Smart';
import { compactChat, drafts, go, saveSettings, send, set, stop, toast, useApp } from '../lib/store';
import { ease, IconBtn, Item, Logo, Pop, Segmented, Switch, useMedia } from './base';
import { getUpload, progressOf, retryUpload, settled, useUploads } from '../lib/uploads';
import { Editor, plain, toContent, uploadIds, type EditorHandle, type Piece } from './Editor';
import { pluck } from './Weave';
import { KIND, type FileKind, type FileMeta } from '../../shared/files';
import { KindIcon } from '../files/Work';
import { importHere } from '../files/Files';
import { Dictate, type DictateHandle } from '../live/Dictate';
import { OFFICE } from '../files/import';

export const EFFORTS: Record<Effort, string> = { low: 'Light', medium: 'Normal', high: 'Deep', xhigh: 'Deeper', max: 'Maximum' };
export const LEVELS: Record<UiLevel, [string, string]> = { off: ['Text only', 'Plain written answers'], auto: ['Automatic', 'Interactive when it helps'], rich: ['Always interactive', 'Charts, tools and cards wherever possible'] };

export function ModelMenu({ up }: { up?: boolean }) {
  const models = useApp((s) => s.models), picks = useApp((s) => s.picks), effort = useApp((s) => s.effort), hidden = useApp((s) => s.settings.hiddenModels), fav = useApp((s) => s.settings.favourites);
  const [q, setQ] = useState(''), [from, setFrom] = useState('all'), [many, setMany] = useState(picks.length > 1);
  const chosen = picks.map((p) => models.find((m) => m.id === p)).filter(Boolean) as ModelInfo[], first = chosen[0];
  const efforts = (['low', 'medium', 'high', 'xhigh', 'max'] as Effort[]).filter((e) => chosen.some((m) => m.efforts.includes(e)));
  const shown = models.filter((m) => (!hidden.includes(m.id) || picks.includes(m.id)) && (from === 'all' || m.providerName === from) && `${m.name} ${m.providerName} ${m.hint}`.toLowerCase().includes(q.toLowerCase()));
  const groups = [...(fav.length && !q && from === 'all' ? [['Favourites', shown.filter((m) => fav.includes(m.id))] as const] : []), ...[...new Set(shown.map((m) => m.providerName))].map((p) => [p, shown.filter((m) => m.providerName === p && (q || from !== 'all' || !fav.includes(m.id)))] as const)].filter(([, l]) => l.length);
  const companies = [...new Set(models.map((m) => m.providerName))];
  const pick = (id: string, close: () => void) => {
    if (!many) { set({ picks: [id] }); close(); return; }
    const next = picks.includes(id) ? picks.filter((p) => p !== id) : [...picks, id];
    if (next.length > 3) toast('Compare up to 3 models at once');
    else if (next.length) set({ picks: next });
  };
  return (
    <Pop up={!!up} align="end" width={344} className="models" button={({ toggle, ref, open }) => <Tool ref={ref} className="model-btn" open={open} aria-expanded={open} aria-label={`Model: ${chosen.map((m) => m.name).join(', ') || 'none'}`} onClick={toggle}
      icon={chosen.length ? <span className="logos">{chosen.map((m) => <Logo key={m.id} id={m.id} size={17} />)}</span> : <Plus />} label={chosen.length > 1 ? `${chosen.length} models` : first ? `${first.name}${first.efforts.length ? `, ${EFFORTS[effort].toLowerCase()} thinking` : ''}` : 'Choose a model'} />}>
      {(close) => <>
        <label className="find"><Search /><input placeholder="Find a model" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {companies.length > 1 && <Segmented label="Company" value={from} onChange={setFrom} options={[{ id: 'all', label: 'All' }, ...companies.map((c) => ({ id: c, label: c }))]} />}
        <div className="pop-scroll">{groups.map(([name, list]) => <section key={name}><h6>{name}</h6>{list.map((m) => (
          <div key={m.id} className="model-row"><button type="button" className={`item${picks.includes(m.id) ? ' on' : ''}`} onClick={() => pick(m.id, close)}><i><Logo id={m.id} size={17} /></i><span>{m.name}<small>{m.hint}</small></span>{picks.includes(m.id) && <Check className="tick" />}</button>
            <button type="button" className={`star${fav.includes(m.id) ? ' on' : ''}`} aria-label={fav.includes(m.id) ? `Remove ${m.name} from favourites` : `Add ${m.name} to favourites`} onClick={() => saveSettings({ favourites: fav.includes(m.id) ? fav.filter((f) => f !== m.id) : [...fav, m.id] })}><Star /></button></div>))}</section>)}
          {!groups.length && <p className="none">No model matches “{q}”.</p>}</div>
        <footer>
          {efforts.length > 0 && <div className="effort"><div><span>Thinking</span><b>{EFFORTS[effort]}</b></div><input type="range" min={0} max={efforts.length - 1} step={1} value={Math.max(0, efforts.indexOf(effort))} aria-label="Thinking depth" aria-valuetext={EFFORTS[effort]} style={{ '--k': Math.max(0, efforts.indexOf(effort)) / Math.max(1, efforts.length - 1) } as any} onChange={(e) => set({ effort: efforts[+e.target.value]! })} /></div>}
          <label className="line"><span>Compare models<small>{many ? (picks.length > 1 ? `${picks.length} picked. Answers appear side by side.` : 'Now pick 1 or 2 more above.') : 'Ask up to 3 at once and keep the best answer'}</small></span><Switch label="Compare models" on={many} onChange={(v) => { setMany(v); if (!v) set({ picks: picks.slice(0, 1) }); }} /></label>
        </footer></>}
    </Pop>
  );
}

export const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** An icon that opens to show its name on hover, on keyboard focus, while its menu is open, and for a moment after it changes. */
export const Tool = forwardRef<HTMLButtonElement, { icon: ReactNode; label: string; on?: boolean; open?: boolean; dot?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>>(function Tool({ icon, label, on, open, dot, className = '', ...p }, ref) {
  const [flash, setFlash] = useState(false), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } setFlash(true); const t = setTimeout(() => setFlash(false), 1500); return () => clearTimeout(t); }, [label, on]);
  return <button type="button" ref={ref} className={`tool${on ? ' on' : ''}${open || flash ? ' open' : ''}${dot ? ' dot' : ''} ${className}`} {...p}>{icon}<span className="tool-label"><span dir="auto">{label}</span></span></button>;
});

export interface ComposerProps { threadId?: string; projectId?: string | null; temporary?: boolean; parentId: string | null; running?: string[]; quote?: string | null; clearQuote?: () => void; autoFocus?: boolean; placeholder?: string; rtl?: boolean; /** The message the user will most likely send next. */ ghost?: string; stamp?: string }
export function Composer({ threadId, projectId, temporary, parentId, running = [], quote, clearQuote, autoFocus, placeholder, rtl, ghost, stamp }: ComposerProps) {
  const key = threadId ?? projectId ?? 'new', editor = useRef<EditorHandle>(null), file = useRef<HTMLInputElement>(null), mic = useRef<DictateHandle>(null), cancel = useRef(false);
  const [pieces, setPieces] = useState<Piece[]>(() => drafts.get(key) ?? []), [busy, setBusy] = useState<'' | 'files' | 'sending'>(''), [drag, setDrag] = useState(false), [at, setAt] = useState(0), [make, setMake] = useState<FileKind | null>(null), [works, setWorks] = useState<FileMeta[]>([]), [opening, setOpening] = useState(0), [who, setWho] = useState<string | null>(null);
  const sendKey = useApp((s) => s.settings.sendKey), search = useApp((s) => s.search), ui = useApp((s) => s.ui), style = useApp((s) => s.style), own = useApp((s) => s.styles), prompts = useApp((s) => s.prompts), dir = useApp((s) => s.settings.direction);
  const smartOn = useApp((s) => s.settings.smart), restOn = useApp((s) => s.settings.complete);
  const phone = useMedia('(max-width: 720px)'), styles = useMemo(() => [...BUILTIN_STYLES, ...own], [own]);
  const canSearch = useApp((s) => s.models.some((m) => s.picks.includes(m.id) && m.search)), model = useApp((s) => (s.picks.length > 1 ? `${s.picks.length} models` : s.models.find((m) => m.id === s.picks[0])?.name));
  useUploads();
  const text = plain(pieces), ids = uploadIds(pieces), pending = ids.filter((i) => getUpload(i)?.state !== 'done'), progress = progressOf(ids);
  const slash = ids.length ? undefined : text.match(/^\/(\S*)$/)?.[1], found: { id: string; title: string; note: string; command?: boolean; run: () => void }[] = slash === undefined ? [] : [
    ...(threadId && 'compact summarise summarize خلاصه'.split(' ').some((w) => w.startsWith(slash.toLowerCase())) ? [{ id: '/compact', title: '/compact', note: 'Replace the older part of this chat by a summary', command: true, run: () => { editor.current?.write([]); void compactChat(threadId); } }] : []),
    ...prompts.filter((p) => p.title.toLowerCase().includes(slash.toLowerCase())).slice(0, 7).map((p) => ({ id: p.id, title: p.title, note: p.body.slice(0, 80), run: () => use(p.body) }))];
  const [gone, setGone] = useState(''), typed = text.replace(/\n$/, ''), rest = ghost && ghost !== gone && !running.length && !busy && !make && !quote && !works.length && !typed.includes('\n') && pieces.every((p) => p.type === 'text') ? restOf(ghost, typed) : '';
  const layer = useRef<HTMLDivElement>(null), box = () => editor.current?.box() ?? null, still = !!busy || running.length > 0 || who !== null || slash !== undefined;
  const smart = useSmart(box, layer, text, { id: key, ...(threadId && { threadId }), off: still }), more = useRest(box, text, { ...(threadId && { threadId }), off: still || smart.busy || !!rest });
  useReady(text);
  const ending = rest || more.rest, simple = pieces.every((p) => p.type === 'text') && !typed.includes('\n');
  const takeGhost = () => editor.current?.complete(ending);

  const threads = useApp((s) => s.threads), projects = useApp((s) => s.projects);
  const chats = useMemo(() => { if (who === null) return []; const q = who.trim().toLowerCase(), l = threads.filter((t) => t.id !== threadId && !t.archived && !t.temporary && t.title); return [...l.filter((t) => t.title.toLowerCase().startsWith(q)), ...l.filter((t) => !t.title.toLowerCase().startsWith(q) && t.title.toLowerCase().includes(q))].slice(0, 7); }, [who, threads, threadId]);
  const pickChat = (i: number) => { const t = chats[i]; if (t) editor.current?.mention({ id: t.id, title: t.title }); setWho(null); };
  useEffect(() => { if (autoFocus && !phone) editor.current?.focus(); }, [key, autoFocus]);
  useEffect(() => { if (quote) editor.current?.focus(); }, [quote]);
  useEffect(() => {
    let last = '';
    const fill = (e: Event) => {
      const box = editor.current, before = box?.read() ?? [], text = (e as CustomEvent<string>).detail, own = uploadIds(before).length > 0 || !['', last.trim(), text.trim()].includes(plain(before).trim());
      box?.text(text); last = text;
      if (own) toast('Your message was replaced', { undo: () => editor.current?.write(before) });
    };
    addEventListener('composer-fill', fill);
    return () => removeEventListener('composer-fill', fill);
  }, []);

  // Word, Excel and PowerPoint files become files of the app, attached to this message. Everything else goes into the text.
  const take = (list: Iterable<File>, at?: { x: number; y: number }) => { const l = [...list], office = l.filter((f) => OFFICE.test(f.name) && !/\.(csv|tsv)$/i.test(f.name)), rest = l.filter((f) => !office.includes(f)); if (rest.length) editor.current?.addFiles(rest, at); for (const f of office) { setOpening((n) => n + 1); void importHere(f, projectId ?? null).then((m) => { if (m) setWorks((w) => [...w, m]); setOpening((n) => n - 1); }); } };
  const submit = async () => {
    await mic.current?.finish(); // the last spoken words belong to the message
    const now = editor.current!.read(), files = uploadIds(now);
    if ((!plain(now).trim() && now.every((p) => p.type === 'text')) || busy || running.length || opening) return;
    const command = threadId && now.every((p) => p.type === 'text') ? compactCommand(plain(now)) : null;
    if (command) { drafts.delete(key); editor.current!.write([]); void compactChat(threadId!, command.keep); return; }
    cancel.current = false;
    if (files.some((i) => getUpload(i)?.state !== 'done')) {
      files.forEach(retryUpload);
      setBusy('files');
      const ok = await settled(files, () => cancel.current);
      if (!ok) { setBusy(''); if (!cancel.current) toast('A file did not arrive, so nothing was sent. Click the file to try again.', { tone: 'bad' }); return; }
    }
    setBusy('sending'); pluck(1);
    const t = await send({ ...(threadId && { threadId }), projectId: projectId ?? null, temporary: !!temporary, parentId, content: toContent(now), ...((quote || works.length > 0) && { extraParts: [...(quote ? [{ type: 'data-quote', data: { text: quote } }] : []), ...works.map((w) => ({ type: 'data-work', data: { id: w.id, title: w.title, kind: w.kind } }))] }), ...(make && { make }) });
    setBusy('');
    if (!t) return;
    drafts.delete(key); editor.current?.write([]); clearQuote?.(); setMake(null); setWorks([]);
    if (!threadId) go(`/c/${t.id}`);
  };
  const use = (body: string) => editor.current?.text(body);
  const ready = pieces.some((p) => p.type !== 'text' || p.text.trim());
  const ask = placeholder ?? (make ? { doc: 'What should the document be about?', sheet: 'What should the spreadsheet work out or keep track of?', deck: 'What is the presentation about, and who will see it?' }[make] : rtl ? `پاسخ به ${model ?? 'دستیار'}` : threadId ? `Reply to ${model ?? 'the assistant'}` : `Ask ${model ?? 'anything'}`);
  return (
    <div className={`composer${drag ? ' drag' : ''}${busy ? ' busy' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }} onDropCapture={(e) => { setDrag(false); if ([...e.dataTransfer.files].some((f) => OFFICE.test(f.name) && !/\.(csv|tsv)$/i.test(f.name))) { e.preventDefault(); e.stopPropagation(); take(e.dataTransfer.files, { x: e.clientX, y: e.clientY }); } }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); take(e.dataTransfer.files); } }}>
      <AnimatePresence>{found.length > 0 && <motion.div className="slash glass" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>{found.map((p, i) => <Fragment key={p.id}>{(!i || found[i - 1]!.command !== p.command) && <h6>{p.command ? 'Commands' : 'Saved prompts'}</h6>}<Item className={`item${i === at ? ' at' : ''}`} icon={p.command ? <FoldVertical /> : <BookMarked />} note={p.note} onPointerEnter={() => setAt(i)} onClick={p.run}>{p.title}</Item></Fragment>)}</motion.div>}</AnimatePresence>
      <AnimatePresence>{who !== null && (chats.length > 0 || !who) && <motion.div className="slash glass" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}><h6>Mention a chat. The assistant can read it, ask it and wait for it.</h6>{chats.map((t, i) => <Item key={t.id} className={`item${i === at ? ' at' : ''}`} icon={<MessageCircle />} note={projects.find((p) => p.id === t.projectId)?.name} onPointerEnter={() => setAt(i)} onPointerDown={(e) => e.preventDefault()} onClick={() => pickChat(i)}>{t.title}</Item>)}{!chats.length && <p className="none">Your other chats will be listed here.</p>}</motion.div>}</AnimatePresence>
      <AnimatePresence initial={false}>{quote && <motion.div className="chips" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }}><div className="chip quote"><Quote /><span dir="auto">{quote}</span><button type="button" aria-label="Remove quote" onClick={clearQuote}><X /></button></div></motion.div>}</AnimatePresence>
      <AnimatePresence initial={false}>{(make || works.length > 0 || opening > 0) && <motion.div className="chips" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease }}>{make && <div className="chip file"><KindIcon kind={make} /><span>New {KIND[make].name.toLowerCase()}</span><button type="button" aria-label="Do not make a file" onClick={() => setMake(null)}><X /></button></div>}{works.map((w) => <div key={w.id} className="chip file"><KindIcon kind={w.kind} /><span dir="auto">{w.title}</span><button type="button" aria-label={`Remove ${w.title}`} onClick={() => setWorks(works.filter((x) => x.id !== w.id))}><X /></button></div>)}{opening > 0 && <div className="chip file"><span className="shimmer">Opening the file</span></div>}</motion.div>}</AnimatePresence>
      <Editor ref={editor} label="Message" placeholder={ask} dir={dir} rtl={!!rtl} locked={!!busy} initial={pieces} ghost={ending && who === null ? { ...(simple && { typed }), rest: ending, dir: rest ? (rtlText(ghost!) ? 'rtl' : 'ltr') : dir } : null} onTake={takeGhost} onAt={(q) => { setWho((old) => { if (old !== q) setAt(0); return q; }); }} onChange={(p) => { setPieces(p); drafts.set(key, p); setAt(0); pluck(0.5); }}
        onKeyDown={(e) => {
          if (chats.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : chats.length - 1)) % chats.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pickChat(at); return; }
          }
          if (who !== null && e.key === 'Escape') { e.stopPropagation(); setWho(null); return; }
          if (e.key === 'Escape' && mic.current?.cancel()) { e.stopPropagation(); return; }
          if (found.length) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); found[at]?.run(); return; }
          }
          if (e.key === 'Enter' && e.altKey && smart.first()) { e.preventDefault(); return; }
          if (ending && e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); takeGhost(); return; }
          if (ending && e.key === 'Escape') { e.stopPropagation(); if (rest) setGone(ghost!); else more.hide(); return; }
          if (e.key === 'Enter' && !e.shiftKey && (e.ctrlKey || e.metaKey || (sendKey === 'enter' && !phone))) { e.preventDefault(); void submit(); }
        }}><Glow box={box} layer={layer} smart={smart} text={text} /></Editor>
      <div className="tools">
        <input ref={file} type="file" multiple hidden onChange={(e) => { take([...e.target.files!]); e.target.value = ''; }} />
        <Pop up width={290} button={({ toggle, ref, open }) => <Tool ref={ref} icon={<Plus />} label="Add" open={open} aria-label="Add files and more" aria-expanded={open} onClick={toggle} />}>{(close) => <>
          <Item icon={<Paperclip />} note="Pictures, text, Word, Excel, PowerPoint" onClick={() => { close(); file.current?.click(); }}>Add files or pictures</Item>
          <Item icon={<AtSign />} note="Or type @ in your message" onClick={() => { close(); setTimeout(() => { editor.current?.focus(); editor.current?.insert('@'); }, 60); }}>Mention a chat</Item>
          <h6>Make</h6>{(['doc', 'sheet', 'deck'] as FileKind[]).map((k) => <Item key={k} icon={<KindIcon kind={k} />} on={make === k} onClick={() => { close(); setMake(make === k ? null : k); setTimeout(() => editor.current?.focus(), 60); }}>{KIND[k].name}</Item>)}<hr />
          <Item icon={<BookMarked />} note={prompts.length ? 'Or type / in an empty message' : 'Save the ones you use often'} onClick={() => { close(); if (prompts.length) use('/'); else go('/settings/prompts'); }}>Saved prompts</Item>
          <Item icon={<Settings2 />} onClick={() => { close(); go('/settings/assistant'); }}>Your instructions</Item><hr />
          <label className="item"><i><Sparkles /></i><span>Smart prompt<small>Lights up what could be clearer</small></span><Switch label="Smart prompt" on={smartOn} onChange={(smart) => saveSettings({ smart })} /></label>
          <label className="item"><i><TextCursorInput /></i><span>Finish my sentences<small>Tab takes the grey text</small></span><Switch label="Finish my sentences" on={restOn} onChange={(complete) => saveSettings({ complete })} /></label></>}</Pop>
        <Tool icon={<Globe />} label={search ? 'Search on' : 'Search'} on={search} aria-label="Search the web" aria-pressed={search} disabled={!canSearch} onClick={() => set({ search: !search })} />
        <Pop up width={270} button={({ toggle, ref, open }) => <Tool ref={ref} icon={<LayoutDashboard />} label={ui === 'rich' ? 'Always interactive' : ui === 'auto' ? 'Interactive' : 'Text only'} on={ui !== 'off'} open={open} aria-expanded={open} aria-label={`Interactive answers: ${LEVELS[ui][0]}`} onClick={toggle} />}>{(close) => <><h6>How answers look</h6>{(Object.keys(LEVELS) as UiLevel[]).map((l) => <Item key={l} on={l === ui} note={LEVELS[l][1]} onClick={() => { set({ ui: l }); close(); }}>{LEVELS[l][0]}</Item>)}<hr /><Item onClick={() => { close(); go('/components'); }}>See all components</Item></>}</Pop>
        <Pop up width={270} button={({ toggle, ref, open }) => <Tool ref={ref} icon={<SlidersHorizontal />} label={style === 'normal' ? 'Style' : styles.find((s) => s.id === style)?.name ?? 'Style'} on={style !== 'normal'} open={open} aria-expanded={open} aria-label="Writing style" onClick={toggle} />}>{(close) => <><h6>Writing style</h6><div className="pop-scroll">{styles.map((s) => <Item key={s.id} on={s.id === style} note={s.description} onClick={() => { set({ style: s.id }); close(); }}>{s.name}</Item>)}</div><hr /><Item onClick={() => { close(); go('/settings/assistant'); }}>Create a style</Item></>}</Pop>
        <span className="gap" />
        <AnimatePresence>{busy === 'files' && <motion.span className="waiting" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.28, ease }}>Uploading {Math.round(progress * 100)}%, then it sends</motion.span>}</AnimatePresence>
        <Dictate ref={mic} onWords={(t, final) => editor.current?.spoken(t, final)} />
        {threadId && !!stamp && <RoomTool threadId={threadId} stamp={stamp} />}
        <ModelMenu up />
        {busy ? <IconBtn label={busy === 'files' ? 'Cancel sending' : 'Sending'} className={`send is-busy ${busy === 'sending' ? 'is-sending' : ''}`} style={{ '--p': busy === 'files' ? progress : 0.25 } as any} onClick={() => { cancel.current = true; }}><svg viewBox="0 0 36 36" className="send-ring"><circle cx="18" cy="18" r="13" /><circle className="v" cx="18" cy="18" r="13" pathLength={1} /></svg>{busy === 'files' && <X />}</IconBtn>
          : running.length ? <IconBtn label="Stop" className="send stop" onClick={() => void stop(running)}><Square /></IconBtn>
          : !ready ? <IconBtn label="Talk live" className="send is-live" onClick={() => set({ talk: { ...(threadId && { threadId }), projectId: projectId ?? null } })}><AudioLines /></IconBtn>
          : <IconBtn label={pending.length ? 'Send when the upload is done' : sendKey === 'enter' ? 'Send' : 'Send (Ctrl + Enter)'} className="send" onClick={() => void submit()}><ArrowUp /></IconBtn>}
      </div>
      {drag && <div className="dropping"><Paperclip />Drop it in the text, exactly where you want it</div>}
    </div>
  );
}
export const fillComposer = (text: string) => dispatchEvent(new CustomEvent('composer-fill', { detail: text }));
