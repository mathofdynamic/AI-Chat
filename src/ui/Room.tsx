import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, FoldVertical, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Room } from '../../shared/room';
import type { ChatMessage } from '../../shared/types';
import { api, attempt, compactChat, saveSettings, undoCompact, useApp } from '../lib/store';
import { rtlText } from '../genui/kit';
import { Tool } from './Composer';
import { Btn, ease, Pop, Switch } from './base';
import { Prose } from './Message';

export const short = (n: number) => (n >= 999_500 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);

/** How full the chat is, and the way to make room. */
export function RoomTool({ threadId, stamp }: { threadId: string; /** Changes when the chat does. */ stamp: string }) {
  const model = useApp((s) => s.picks[0]), name = useApp((s) => s.models.find((m) => m.id === s.picks[0])?.name ?? 'The model'), auto = useApp((s) => s.settings.compact), at = useApp((s) => s.settings.compactAt), busy = useApp((s) => !!s.compacting[threadId]);
  const [r, setR] = useState<Room | null>(null), [keep, setKeep] = useState('');
  useEffect(() => { let on = true; void api<Room>(`/threads/${threadId}/room${model ? `?model=${encodeURIComponent(model)}` : ''}`).then((x) => on && setR(x)).catch(() => {}); return () => { on = false; }; }, [threadId, model, auto, at, busy, stamp]);
  if (!r) return null;
  const k = Math.min(1, r.used / r.limit), pct = Math.max(1, Math.round(k * 100)), parts = [['talk', 'Conversation', r.talk], ['files', 'Files', r.files], ['app', 'Instructions and memory', r.app]] as const;
  return (
    <Pop up align="end" width={320} className="room" button={({ toggle, ref, open }) => <Tool ref={ref} className={`room-btn${busy ? ' is-busy' : ''}${k > 0.8 ? ' is-near' : ''}`} open={open} aria-expanded={open} aria-label={busy ? 'Summarising the older part' : `This chat is ${pct}% full`} onClick={toggle}
      icon={<svg viewBox="0 0 20 20" className="room-ring"><circle cx="10" cy="10" r="7.200" /><circle className="v" cx="10" cy="10" r="7.200" pathLength={1} style={{ strokeDasharray: `${busy ? 0.3 : Math.max(0.03, k)} 2` }} /></svg>} label={busy ? 'Summarising' : `${pct}% full`} />}>
      {(close) => <>
        <header><b>{short(r.used)}</b><span>of {short(r.limit)} tokens</span><em>{pct}%</em></header>
        <div className="room-bar" aria-hidden>{parts.map(([id, , n]) => n > 0 && <i key={id} className={`is-${id}`} style={{ width: `${Math.min(100, (n / Math.max(r.limit, r.used)) * 100)}%` }} />)}</div>
        <ul>{parts.map(([id, label, n]) => (n > 0 || id === 'talk') && <li key={id}><i className={`is-${id}`} />{label}<span>{short(n)}</span></li>)}</ul>
        <p>{auto ? `The whole chat is sent with every message. At ${short(r.limit)} the older part is replaced by a summary.` : `The whole chat is sent with every message. When ${name} is full, it cannot answer until you summarise.`} {auto && r.window > r.limit * 1.3 && `${name} could hold ${short(r.window)}, but long chats use up your plan faster.`}</p>
        {busy ? <div className="room-do"><span className="shimmer">Writing the summary</span><Btn onClick={() => void attempt(() => api(`/threads/${threadId}/compact/stop`, 'POST'))}>Stop</Btn></div>
          : r.can ? <form className="room-do" onSubmit={(e) => { e.preventDefault(); close(); void compactChat(threadId, keep.trim()); setKeep(''); }}><input dir="auto" aria-label="What the summary must keep" placeholder="Keep in particular (optional)" value={keep} onChange={(e) => setKeep(e.target.value)} /><Btn kind="main" type="submit"><FoldVertical />Summarise now</Btn></form>
          : <p className="room-none">There is nothing to summarise at the moment.</p>}
        <label className="line"><span>Summarise by itself</span><Switch label="Summarise by itself" on={auto} onChange={(compact) => saveSettings({ compact })} /></label>
      </>}
    </Pop>
  );
}

/** The line in the chat above which the assistant only knows the notes. */
export function Notes({ m, busy }: { m: ChatMessage; busy: boolean }) {
  const c = m.metadata.compact!, writing = useApp((s) => !!s.compacting[m.threadId]), [open, setOpen] = useState(false);
  return <motion.section className="notes" aria-label="Summary of the older part" initial={Date.now() - c.at < 5000 ? { opacity: 0, y: 14 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
    <div className="notes-line"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><FoldVertical /><span>{c.count} {c.count === 1 ? 'message' : 'messages'} summarised</span>{c.after < c.before * 0.9 && <small>{short(c.before)} to {short(c.after)}</small>}<ChevronRight className="turn" /></button></div>
    <AnimatePresence initial={false}>{open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.42, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.26, ease } }} style={{ overflow: 'hidden' }}>
      <div className="notes-body"><p className="notes-say">The assistant reads these notes instead of the messages above. You still have every message, but pictures and attachments from there are known only as described here.</p><div dir={rtlText(c.text) ? 'rtl' : 'ltr'}><Prose text={c.text} /></div><footer><Btn disabled={busy || writing} onClick={() => void undoCompact(m)}><Undo2 />Use the full messages again</Btn></footer></div></motion.div>}</AnimatePresence>
  </motion.section>;
}
