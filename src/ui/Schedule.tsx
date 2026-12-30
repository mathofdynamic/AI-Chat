import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Bell, CalendarClock, Check, CircleAlert, MoreHorizontal, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DAYS, nextRun, sayRule, wall, type Rule, type Schedule } from '../../shared/schedule';
import { api, attempt, go, toast, useApp } from '../lib/store';
import { ago } from '../files/Work';
import { Btn, ease, IconBtn, Item, Modal, Pop, Segmented, Select, Switch } from './base';
import { NotifyHint } from './Notify';
import { Mark, Thinker } from './Thinker';

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, two = (n: number) => String(n).padStart(2, '0');
const until = (t: number) => { const m = Math.max(1, Math.round((t - Date.now()) / 60_000)); return m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'short' }); };
const clockOf = (t: number) => { const w = wall(t, zone); return `${two(w.h)}:${two(w.min)}`; };
type Draft = Partial<Schedule> & { kind: 'task' | 'reminder' };
const daily = (time: string): Rule => ({ kind: 'week', days: [0, 1, 2, 3, 4, 5, 6], time });
const IDEAS: { name: string; at: string; sample: string; draft: Draft }[] = [
  { name: 'Morning briefing', at: '08:00', sample: 'The new high-speed line opens in March, two years early. Four more stories are inside.', draft: { kind: 'task', title: 'Morning briefing', text: 'Find the most important news since yesterday about [your topics]. Give me the five that matter most, one sentence each, with a link.', rule: daily('08:00'), search: true } },
  { name: 'Keep watch', at: '14:20', sample: 'The headphones dropped from €349 to €279 since yesterday.', draft: { kind: 'task', title: 'Keep watch', text: 'Look at [page or product] and compare it with last time. Tell me only if the price or the availability changed.', rule: { kind: 'every', minutes: 360 }, tell: 'needed', search: true } },
  { name: 'Weekly review', at: '17:00', sample: 'Three decisions this week. Still open: the hosting contract and the date for the launch.', draft: { kind: 'task', title: 'Weekly review', text: 'Look through my chats of this week. What did I decide, what is still open, and what should I do first next week?', rule: { kind: 'week', days: [4], time: '17:00' }, search: false } },
];

/** The next 24 hours as a line, with every run where it falls. */
function DayLine({ list, onOpen }: { list: Schedule[]; onOpen: (s: Schedule) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  const marks = useMemo(() => {
    const out: { s: Schedule; t: number; first: boolean }[] = [];
    for (const s of list) { if (!s.on || !s.next) continue; let t: number | null = s.next; for (let i = 0; t && t < now + 86_400_000 && i < 100; i++) { out.push({ s, t, first: !i }); t = s.rule.kind === 'once' || (s.rule.kind === 'every' && s.rule.minutes < 60) ? null : nextRun(s.rule, s.zone, t, s.created); } }
    out.sort((a, b) => a.t - b.t);
    const ends = [-99, -99, -99]; // three rows of names, each name where it does not cover another
    return out.map((m) => { const x = ((m.t - now) / 86_400_000) * 100; let row = -1; if (m.first) { row = ends.findIndex((e) => e < x); if (row >= 0) ends[row] = x + 17; } return { ...m, x, row }; });
  }, [list, now]);
  const w = wall(now, zone), hours = Array.from({ length: 8 }, (_, i) => { const h = (Math.floor(w.h / 3) + 1 + i) * 3; return { h: h % 24, x: ((h * 60 - w.h * 60 - w.min) / 1440) * 100 }; }).filter((h) => h.x > (innerWidth < 600 ? 15 : 6) && h.x < (innerWidth < 600 ? 95 : 99)), rows = Math.max(0, ...marks.map((m) => m.row)) + 1;
  if (!marks.length) return null;
  return <div className="sc-day" style={{ '--rows': rows } as any} aria-label="The next 24 hours"><div className="sc-line"><i className="sc-now" /><b className="sc-nowtext">Now</b>
    {hours.map((h) => <span key={h.h} className={`sc-hour${h.h === 0 ? ' is-midnight' : ''}`} style={{ insetInlineStart: `${h.x}%` }}>{two(h.h)}:00</span>)}
    {marks.map((m, i) => <motion.button type="button" key={`${m.s.id}${m.t}`} className={`sc-mark${m.s.kind === 'reminder' ? ' is-bell' : ''}${m.first ? '' : ' is-again'}${m.x > 80 ? ' is-late' : ''}`} style={{ insetInlineStart: `${m.x}%`, '--row': m.row } as any} title={`${m.s.title}, ${clockOf(m.t)}`} aria-label={`${m.s.title}, ${clockOf(m.t)}`} initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease, delay: 0.1 + Math.min(i, 12) * 0.04 }} onClick={() => onOpen(m.s)}><i />{m.row >= 0 && <span dir="auto">{m.s.title}</span>}</motion.button>)}</div></div>;
}

function Entry({ s, onEdit }: { s: Schedule; onEdit: () => void }) {
  const [sure, setSure] = useState(false), exists = useApp((x) => x.threads.some((t) => t.id === s.threadId)), over = !s.on && s.rule.kind === 'once' && !!s.last;
  const call = (path: string, m = 'POST', b?: object) => attempt(() => api(`/schedules/${s.id}${path}`, m, b));
  return <motion.li layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.16 } }} transition={{ duration: 0.42, ease }} className={`sc-item${s.on ? '' : ' is-paused'}`}>
    <button type="button" className="sc-main" onClick={onEdit}><span className={`mark${s.state === 'failed' ? ' is-bad' : ''}`}>{s.state === 'running' ? <Thinker mood="writing" size={20} /> : s.state === 'failed' ? <CircleAlert /> : over ? <Check /> : s.kind === 'reminder' ? <Bell /> : <CalendarClock />}</span>
      <span className="sc-text"><b dir="auto">{s.title}</b><small>{sayRule(s.rule)}{s.zone !== zone ? ` (${s.zone.split('/').pop()!.replace(/_/g, ' ')})` : ''}{s.state === 'running' ? ', working now' : s.on && s.next ? `, next ${until(s.next)}` : over ? '' : ', paused'}</small>{s.state === 'failed' && s.error && <small className="sc-why" dir="auto">{s.error}</small>}</span></button>
    {exists && s.last && <button type="button" className="sc-last" onClick={() => go(`/c/${s.threadId}`)}>{s.into === 'new' ? 'Latest' : 'Results'}, {ago(s.last)}<ArrowUpRight /></button>}
    {s.state === 'running' ? <IconBtn label="Stop" onClick={() => void call('/stop')}><Square /></IconBtn> : !over && <Switch label={`${s.title} on`} on={s.on} onChange={(on) => void call('', 'PATCH', { on })} />}
    <Pop align="end" width={200} button={({ toggle, ref }) => <IconBtn label="More" onClick={() => { setSure(false); toggle(); }}><span ref={ref} className="anchor"><MoreHorizontal /></span></IconBtn>}>{(close) => <>{s.state !== 'running' && <Item icon={<Play />} onClick={() => { close(); void call('/run'); }}>Run now</Item>}<Item icon={<Pencil />} onClick={() => { close(); onEdit(); }}>Edit</Item><hr /><Item danger icon={<Trash2 />} onClick={() => { if (!sure) { setSure(true); return; } close(); void call('', 'DELETE'); }}>{sure ? 'Delete for good?' : 'Delete'}</Item></>}</Pop>
  </motion.li>;
}

type Often = 'once' | 'day' | 'week' | 'month' | 'every';
function Form({ start, onDone }: { start: Draft; onDone: () => void }) {
  const models = useApp((s) => s.models), hidden = useApp((s) => s.settings.hiddenModels), def = useApp((s) => s.settings.defaultModel), projects = useApp((s) => s.projects), [saving, setSaving] = useState(false);
  const r = start.rule, soon = wall(Date.now() + 3_600_000, start.zone ?? zone), [p, setP] = useState<Draft>({ tell: 'always', into: 'same', model: def, search: true, zone, title: '', text: '', projectId: null, ...start });
  const [often, setOften] = useState<Often>(!r ? (start.kind === 'reminder' ? 'once' : 'day') : r.kind === 'week' ? (r.days.length === 7 ? 'day' : 'week') : r.kind), [time, setTime] = useState(r && 'time' in r ? r.time : r?.kind === 'once' ? r.at.slice(11) : start.kind === 'reminder' ? `${two(soon.h)}:00` : '08:00');
  const [date, setDate] = useState(r?.kind === 'once' ? r.at.slice(0, 10) : `${soon.y}-${two(soon.m)}-${two(soon.d)}`), [days, setDays] = useState<number[]>(r?.kind === 'week' && r.days.length < 7 ? r.days : [new Date().getDay()]), [day, setDay] = useState(r?.kind === 'month' ? r.day : 1);
  const [unit, setUnit] = useState<'60' | '1' | '1440'>(r?.kind === 'every' ? (r.minutes % 1440 === 0 ? '1440' : r.minutes % 60 === 0 ? '60' : '1') : '60'), [n, setN] = useState(r?.kind === 'every' ? r.minutes / (r.minutes % 1440 === 0 ? 1440 : r.minutes % 60 === 0 ? 60 : 1) : 6);
  const rule: Rule = often === 'once' ? { kind: 'once', at: `${date}T${time}` } : often === 'day' ? daily(time) : often === 'week' ? { kind: 'week', days, time } : often === 'month' ? { kind: 'month', day, time } : { kind: 'every', minutes: n * Number(unit) };
  const task = p.kind === 'task', put = (x: Partial<Draft>) => setP({ ...p, ...x }), order = zone === 'Asia/Tehran' || /^(fa|ar|he)/.test(navigator.language) ? [6, 0, 1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 0];
  const save = async () => {
    setSaving(true);
    const { id, next: _n, last: _l, state: _s, error: _e, fails: _f, created: _c, threadId: _t, ...rest } = p, over = start.rule?.kind === 'once' && !start.on;
    const ok = await attempt(() => api(id ? `/schedules/${id}` : '/schedules', id ? 'PATCH' : 'POST', { ...rest, rule, ...((!id || over) && { on: true }) }));
    setSaving(false);
    if (ok) { onDone(); toast(task ? 'Scheduled' : 'Reminder set'); }
  };
  return <form className="form sc-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <Segmented label="Kind" value={p.kind} onChange={(kind) => put({ kind })} options={[{ id: 'task', label: 'The AI does something' }, { id: 'reminder', label: 'Just remind me' }]} />
    <label><span>{task ? 'What should it do?' : 'What about?'}</span><textarea autoFocus dir="auto" rows={task ? 4 : 2} value={p.text} placeholder={task ? 'Write it like a message. Name a chat with @ and its title to use what is in it.' : 'Call Sara about the contract'} onChange={(e) => put({ text: e.target.value })} /></label>
    <div className="field"><span>When?</span><Segmented label="How often" value={often} onChange={setOften} options={[{ id: 'once', label: 'Once' }, { id: 'day', label: 'Every day' }, { id: 'week', label: 'Some days' }, { id: 'month', label: 'Monthly' }, { id: 'every', label: 'Every few hours' }]} />
      <div className="sc-when">{often === 'once' && <input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} />}
        {often === 'week' && <div className="sc-days" role="group" aria-label="Days">{order.map((d) => <button type="button" key={d} aria-pressed={days.includes(d)} aria-label={DAYS[d]![0]} onClick={() => setDays(days.includes(d) ? (days.length > 1 ? days.filter((x) => x !== d) : days) : [...days, d])}>{DAYS[d]![0].slice(0, 2)}</button>)}</div>}
        {often === 'month' && <label className="sc-inline">Day<input type="number" min={1} max={31} aria-label="Day of the month" value={day} onChange={(e) => setDay(Math.min(31, Math.max(1, +e.target.value || 1)))} /></label>}
        {often === 'every' ? <><label className="sc-inline">Every<input type="number" min={1} max={999} aria-label="Number" value={n} onChange={(e) => setN(Math.max(1, +e.target.value || 1))} /></label><Segmented label="Unit" value={unit} onChange={setUnit} options={[{ id: '1', label: 'minutes' }, { id: '60', label: 'hours' }, { id: '1440', label: 'days' }]} /></> : <label className="sc-inline">at<input type="time" required aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} /></label>}</div></div>
    {task && <div className="field"><span>Tell me</span><Segmented label="Notify" value={p.tell!} onChange={(tell) => put({ tell })} options={[{ id: 'always', label: 'Every time' }, { id: 'needed', label: 'Only when there is news' }, { id: 'never', label: 'Never' }]} /></div>}
    {task && <details className="sc-more"><summary>Name, model and where the results go</summary><div><label><span>Name</span><input dir="auto" value={p.title} placeholder="Taken from the text" onChange={(e) => put({ title: e.target.value })} /></label>
      <div className="sc-row"><span>Model</span><Select label="Model" value={p.model!} options={models.filter((m) => !hidden.includes(m.id) || m.id === p.model).map((m) => ({ id: m.id, label: m.name, note: m.providerName }))} onChange={(model) => put({ model })} /></div><div className="sc-row"><span>Web search</span><Switch label="Web search" on={!!p.search} onChange={(search) => put({ search })} /></div>
      <div className="sc-row"><span>Results</span><Segmented label="Results" value={p.into!} onChange={(into) => put({ into })} options={[{ id: 'same', label: 'In one chat' }, { id: 'new', label: 'New chat each time' }]} /></div>{projects.length > 0 && <div className="sc-row"><span>Project</span><Select label="Project" value={p.projectId ?? ''} options={[{ id: '', label: 'None' }, ...projects.map((x) => ({ id: x.id, label: x.name }))]} onChange={(x) => put({ projectId: x || null })} /></div>}</div></details>}
    <footer><span className="sc-sum">{sayRule(rule)}</span><Btn onClick={onDone}>Cancel</Btn><Btn kind="main" type="submit" disabled={saving || !p.text?.trim()}>{p.id ? 'Save' : task ? 'Schedule' : 'Remind me'}</Btn></footer>
  </form>;
}

export function SchedulePage() {
  const list = useApp((s) => s.schedules), [edit, setEdit] = useState<Draft | null>(null), old = list.filter((s) => !s.on && s.rule.kind === 'once' && s.last), now = list.filter((s) => !old.includes(s)), [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30_000); return () => clearInterval(t); }, []);
  return <div className="page schedule-page"><header className="page-head sc-head"><div><h1>Scheduled</h1><p>Tasks the AI does by itself, and reminders. You can also just ask in a chat: “Every morning at 8, …”</p></div><Btn kind="main" onClick={() => setEdit({ kind: 'task' })}><Plus />New</Btn></header>
    <NotifyHint />
    <DayLine list={now} onOpen={setEdit} />
    {now.length > 0 && <ul className="sc-list"><AnimatePresence mode="popLayout">{now.map((s) => <Entry key={s.id} s={s} onEdit={() => setEdit(s)} />)}</AnimatePresence></ul>}
    {!now.length && <section className="sc-ideas"><h2>Start with one of these</h2><div>{IDEAS.map((x, i) => <motion.button type="button" key={x.name} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease, delay: i * 0.06 }} onClick={() => setEdit(x.draft)}><span className="sc-sample"><i><Mark size={15} />AI Chat<time>{x.at}</time></i><strong>{x.name}</strong><span>{x.sample}</span></span><em>{sayRule(x.draft.rule!)}</em></motion.button>)}</div></section>}
    {old.length > 0 && <section className="sc-old"><h2>Done</h2><ul className="sc-list">{old.slice(0, 20).map((s) => <Entry key={s.id} s={s} onEdit={() => setEdit(s)} />)}</ul></section>}
    <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? (edit.kind === 'task' ? 'Edit the task' : 'Edit the reminder') : 'What should happen, and when?'}>{edit && <Form start={edit} onDone={() => setEdit(null)} />}</Modal>
  </div>;
}
