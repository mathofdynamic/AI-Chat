import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ArrowUpRight, Blocks, BookMarked, Cable, CalendarClock, Check, ChevronRight, CircleAlert, Eye, FileText, Folder, Hourglass, MessageCircle, MessagesSquare, Minus, Settings2, SlidersHorizontal, Trash2, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { sayRule } from '../../shared/schedule';
import { sayValue, type ActionKind, type ActionNote } from '../../shared/control';
import { BUILTIN_STYLES, type ChatMessage } from '../../shared/types';
import { api, attempt, get, go, set, toast, useApp } from '../lib/store';
import { Btn, ease } from './base';
import { Prose } from './Message';
import { Thinker } from './Thinker';

const ICON: Record<ActionKind, ReactNode> = { set: <Settings2 />, chat: <MessageCircle />, delete: <Trash2 />, project: <Folder />, prompt: <BookMarked />, style: <SlidersHorizontal />, component: <Blocks />, file: <FileText />, schedule: <CalendarClock />, tool: <Cable />, open: <ArrowUpRight />, look: <Eye />, read: <Eye />, ask: <MessagesSquare />, wait: <Hourglass />, start: <MessagesSquare /> };
const TALK = new Set<ActionKind>(['ask', 'read', 'wait', 'start']);
const UNDO = new Set<ActionKind>(['set', 'chat', 'project', 'prompt', 'style', 'component', 'file', 'schedule']);
const WHAT: Record<string, [string, string]> = { chat: ['Delete the chat', 'حذف گفت‌وگوی'], project: ['Delete the project', 'حذف پروژهٔ'], file: ['Delete the file', 'حذف فایل'], prompt: ['Delete the prompt', 'حذف پرامپت'], style: ['Delete the style', 'حذف سبک'], component: ['Delete the component', 'حذف کامپوننت'], schedule: ['Delete the scheduled task', 'حذف زمان‌بندی'] };
const plain = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const label = (k: string) => { const t = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return t[0]?.toUpperCase() + t.slice(1); };

/** One line in words. Settings show what was and what will be. */
function say(n: ActionNote, fa: boolean): ReactNode {
  if (n.do === 'set' && n.data) { const s = get(), by = { models: s.models, styles: [...BUILTIN_STYLES, ...s.styles] }; n = { ...n, from: sayValue(n.data.key, n.before, by, fa), to: sayValue(n.data.key, n.data.value, by, fa) }; }
  const name = <b dir="auto">{fa ? n.labelFa ?? n.label : n.label}</b>, busy = n.state === 'running', done = n.state === 'done';
  switch (n.do) {
    case 'set': return n.data?.key === 'accent' ? <>{name}<span className="ac-swap"><i style={{ background: n.from }} /><ArrowRight /><i style={{ background: n.to }} /></span></> : (n.to?.length ?? 0) > 60 ? <>{name}<small className="ac-long" dir="auto">{n.to}</small></> : <>{name}<span className="ac-swap"><s dir="auto">{n.from}</s><ArrowRight /><em dir="auto">{n.to}</em></span></>;
    case 'delete': return <>{WHAT[n.to ?? 'chat']?.[fa ? 1 : 0]} {name}<small>{fa ? 'برگشت ندارد' : 'This cannot be undone'}</small></>;
    case 'open': return <>{fa ? 'رفتن به' : 'Go to'} {name}</>;
    case 'look': return <>{busy ? (fa ? 'در حال دیدن' : 'Looking at') : fa ? 'دید:' : 'Looked at'} {name}</>;
    case 'read': return <>{fa ? (done ? 'خواند:' : 'خواندن') : done ? 'Read' : busy ? 'Reading' : 'Read'} {name}</>;
    case 'wait': return <>{fa ? (done ? 'تمام شد:' : 'منتظر') : done ? 'Finished:' : busy ? 'Waiting for' : 'Wait for'} {name}</>;
    case 'ask': return <>{fa ? (done ? 'جواب گرفت از' : busy ? 'منتظر جواب' : 'پرسیدن از') : done ? 'Answer from' : busy ? 'Waiting for' : 'Ask'} {name}</>;
    case 'start': return <>{fa ? (done ? 'کار تمام شد در' : busy ? 'در حال کار در' : 'گفت‌وگوی تازه:') : done ? 'Finished in' : busy ? 'Working in' : 'New chat'} {name}</>;
    case 'tool': return <><b dir="auto">{n.about ?? n.label}</b><small>{busy ? (fa ? 'در حال انجام: ' : 'Working: ') : ''}<bdi>{n.to}</bdi>{n.about ? <>{fa ? '، ' : ', '}<bdi>{n.label}</bdi></> : null}</small></>;
    case 'schedule': return <>{name}<small>{fa && n.data?.rule ? sayRule(n.data.rule, true) : n.to}</small></>;
    default: return <>{name}{n.to && <small className={n.to.length > 60 ? 'ac-long' : ''} dir="auto">{n.to}</small>}</>;
  }
}

function Line({ m, n, i, fa, pick }: { m: ChatMessage; n: ActionNote; i: number; fa: boolean; pick?: { on: boolean; toggle: () => void } | undefined }) {
  const [open, setOpen] = useState(false), args = n.do === 'tool' ? Object.entries(n.data?.args ?? {}).filter(([, v]) => v !== null && v !== '') : [], more = (TALK.has(n.do) || n.do === 'schedule' || n.do === 'tool') && !!(n.text || n.reply || args.length), exists = useApp((s) => !!n.chat && s.threads.some((t) => t.id === n.chat!.id));
  const state = n.state === 'running' ? <Thinker mood="writing" size={15} /> : n.state === 'done' && n.do !== 'open' ? <Check className="ac-ok" /> : n.state === 'failed' ? <CircleAlert className="ac-bad" /> : n.state === 'declined' || n.state === 'undone' ? <Minus /> : null;
  return (
    <li className={`is-${n.state}${n.danger ? ' is-danger' : ''}`}>
      <div className="ac-row">
        {pick ? <button type="button" role="checkbox" aria-checked={pick.on} aria-label={`${n.label}`} className={`ac-pick${pick.on ? ' on' : ''}`} onClick={pick.toggle}><Check /></button> : <i className="ac-icon">{state ?? ICON[n.do]}</i>}
        <div className="ac-say">{say(n, fa)}{n.state === 'failed' && <small className="ac-why" dir="auto">{n.error}</small>}{n.state === 'declined' && <small>{fa ? 'انجام نشد' : 'Not done'}</small>}{n.state === 'undone' && <small>{fa ? 'برگردانده شد' : 'Taken back'}</small>}</div>
        {n.do === 'open' && n.path && n.state === 'done' && <Btn className="slim" onClick={() => go(n.path!)}>{fa ? 'باز کن' : 'Open'}<ArrowUpRight /></Btn>}
        {exists && n.do !== 'delete' && n.state !== 'waiting' && <button type="button" className="ac-link" aria-label={`${fa ? 'باز کردن' : 'Open'} ${n.label}`} onClick={() => go(`/c/${n.chat!.id}`)}><ArrowUpRight /></button>}
        {n.state === 'done' && UNDO.has(n.do) && <button type="button" className="ac-undo" onClick={() => void attempt(() => api(`/messages/${m.id}/app/${i}/undo`, 'POST'))}><Undo2 />{fa ? 'برگرداندن' : 'Undo'}</button>}
        {more && <button type="button" className="ac-more" aria-expanded={open || n.state === 'waiting'} aria-label={fa ? 'جزئیات' : 'Details'} onClick={() => setOpen(!open)}><ChevronRight className="turn" /></button>}
      </div>
      <AnimatePresence initial={false}>{more && (open || n.state === 'waiting') && <motion.div className="ac-talk" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.34, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.2 } }}>
        {args.length > 0 && <dl className="ac-args">{args.map(([k, v]) => [<dt key={k}>{label(k)}</dt>, <dd key={`${k}-v`}><bdi>{plain(v)}</bdi></dd>])}</dl>}
        {n.do === 'tool' && n.state === 'waiting' && !n.danger && <button type="button" className="ac-always" onClick={() => void always(m, n, i)}>{fa ? 'از این پس بدون پرسیدن انجام بده' : 'Do this without asking from now on'}</button>}
        {n.text && <blockquote dir="auto">{n.text}</blockquote>}{n.reply && <div className="ac-reply" dir="auto"><Prose text={n.reply} /></div>}</motion.div>}</AnimatePresence>
    </li>
  );
}

/** Approves this step, and the same tool in the future. */
async function always(m: ChatMessage, n: ActionNote, i: number) {
  const servers = await attempt(() => api(`/tools/servers/${n.data.server}/rule`, 'POST', { tool: n.data.tool, rule: 'auto' }));
  if (!servers) return;
  set({ servers });
  const same = m.metadata.app!.flatMap((x, j) => (x.state === 'waiting' && x.do === 'tool' && x.data?.server === n.data.server && x.data?.tool === n.data.tool ? [j] : []));
  if (m.metadata.app!.every((x, j) => x.state !== 'waiting' || same.includes(j))) await attempt(() => api(`/messages/${m.id}/app`, 'POST', { yes: same.length ? same : [i] }));
  else toast('From now on it runs without asking. The rest of this card still waits for you');
}

/** What an answer does in the app. Changes sit here until the user says yes. */
export function AppCard({ m, live, fa }: { m: ChatMessage; live: boolean; fa: boolean }) {
  const notes = m.metadata.app, [off, setOff] = useState<number[]>([]), [sent, setSent] = useState(false);
  if (live && !notes) return <div className="fc-line"><Thinker mood="writing" size={15} /><span className="shimmer">{fa ? 'در حال آماده کردن' : 'Getting it ready'}</span></div>;
  if (!notes?.length) return null;
  const waiting = notes.flatMap((n, i) => (n.state === 'waiting' ? [i] : [])), yes = waiting.filter((i) => !off.includes(i)), running = notes.some((n) => n.state === 'running'), danger = yes.some((i) => notes[i]!.danger);
  const answer = async (list: number[]) => { setSent(true); await attempt(() => api(`/messages/${m.id}/app`, 'POST', { yes: list })); setSent(false); };
  return (
    <motion.section className={`ac${waiting.length ? ' is-asking' : ''}`} dir={fa ? 'rtl' : 'ltr'} aria-label={fa ? 'کارهای دستیار در برنامه' : 'What the assistant does in the app'} initial={Date.now() - (m.metadata.finishedAt ?? 0) < 6000 ? { opacity: 0, y: 12 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
      <ul>{notes.map((n, i) => <Line key={i} m={m} n={n} i={i} fa={fa} pick={waiting.length > 1 && n.state === 'waiting' ? { on: !off.includes(i), toggle: () => setOff(off.includes(i) ? off.filter((x) => x !== i) : [...off, i]) } : undefined} />)}</ul>
      <AnimatePresence initial={false}>{waiting.length > 0 && <motion.footer exit={{ height: 0, opacity: 0, transition: { duration: 0.25, ease } }}>
        <span>{notes.some((n) => n.state === 'waiting' && TALK.has(n.do)) ? (fa ? 'پس از تأیید، در این گفت‌وگو دوباره پرسیده نمی‌شود' : 'Approve once, and it may keep talking to that chat from here') : fa ? 'تا تأیید نکنید چیزی عوض نمی‌شود' : 'Nothing changes until you approve'}</span>
        <Btn className="slim" disabled={sent} onClick={() => void answer([])}>{fa ? 'نه' : 'Not now'}</Btn>
        <Btn kind={danger ? 'danger' : 'main'} className="slim" disabled={sent || !yes.length} onClick={() => void answer(yes)}>{danger && yes.some((i) => notes[i]!.do === 'delete') ? (fa ? 'حذف کن' : 'Delete') : fa ? 'تأیید' : 'Approve'}{waiting.length > 1 && yes.length < waiting.length && yes.length > 0 ? ` (${yes.length})` : ''}</Btn>
      </motion.footer>}
      {!waiting.length && running && <motion.footer key="run"><span>{fa ? 'جواب که برسد، همین‌جا ادامه می‌دهد' : 'It goes on here as soon as the answer is back'}</span><Btn className="slim" onClick={() => void attempt(() => api(`/messages/${m.id}/app/stop`, 'POST'))}>{fa ? 'توقف' : 'Stop'}</Btn></motion.footer>}</AnimatePresence>
    </motion.section>
  );
}
