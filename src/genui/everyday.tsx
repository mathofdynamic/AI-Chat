import { useTriggerAction } from '@openuidev/react-lang';
import { AnimatePresence, motion } from 'motion/react';
import { useContext, useEffect, useState } from 'react';
import { arr, clamp, Copy, copyText, defineComponent, fmt, hue, Mark, num, Panel, Rtl, str, T, Tick, useKept, vars, z } from './kit';

const ease = [0.22, 1, 0.36, 1] as const;

/* ---------- learn ---------- */
const Quiz = defineComponent({
  name: 'Quiz',
  description: 'Multiple choice questions with instant feedback and a final score. answer is the index of the right option, from 0',
  props: z.object({ title: z.string().optional(), questions: z.array(z.object({ question: z.string(), options: z.array(z.string()), answer: z.number(), why: z.string() })) }),
  component: ({ props: p, statementId }) => {
    const q = arr(p.questions), [picks, setPicks] = useKept<Record<string, number>>(`${statementId ?? 'quiz'}_answers`, {}), [at, set] = useState(0), fa = useContext(Rtl);
    const end = at >= q.length && q.length > 0, c = q[at], pick = picks[at], right = q.filter((x, i) => picks[i] === num(x.answer, -1)).length;
    return (
      <Panel title={p.title ?? <T>Quick quiz</T>} className="wf-quiz" aside={<div className="dots">{q.map((x, i) => <i key={i} className={`${i === at ? 'at ' : ''}${picks[i] === undefined ? '' : picks[i] === num(x.answer, -1) ? 'yes' : 'no'}`} />)}</div>}>
        <AnimatePresence mode="wait" initial={false}><motion.div key={at} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.4, ease } }} exit={{ opacity: 0, x: -14, transition: { duration: 0.16 } }}>
          {end ? <div className="end"><strong>{right}<i>/{q.length}</i></strong><p><T>{right === q.length ? 'Every one right.' : right >= q.length / 2 ? 'A solid result. Look again at the ones you missed.' : 'Worth another round.'}</T></p><button type="button" className="wf-btn solid" onClick={() => { setPicks({}); set(0); }}><Mark kind="flip" /><T>Try again</T></button></div>
            : c && <><h5 dir="auto">{c.question}</h5><ul>{arr(c.options).map((o, i) => <li key={i}><button type="button" dir="auto" disabled={pick !== undefined} className={pick === undefined ? '' : i === num(c.answer, -1) ? 'yes' : i === pick ? 'no' : 'dim'} onClick={() => setPicks({ ...picks, [at]: i })}><i>{pick !== undefined && i === num(c.answer, -1) ? <Mark kind="check" /> : pick === i ? <Mark kind="cross" /> : (fa ? ['الف', 'ب', 'پ', 'ت', 'ث', 'ج'] : 'ABCDEF')[i]}</i>{o}</button></li>)}</ul>
              {pick !== undefined && <motion.footer initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}><p dir="auto">{c.why}</p><button type="button" className="wf-btn solid" onClick={() => set(at + 1)}><T>{at === q.length - 1 ? 'See result' : 'Next'}</T><Mark kind="next" /></button></motion.footer>}</>}
        </motion.div></AnimatePresence>
      </Panel>
    );
  },
});

const FlashDeck = defineComponent({
  name: 'FlashDeck',
  description: 'A deck of cards to memorise: click to flip, then mark known or again',
  props: z.object({ title: z.string().optional(), cards: z.array(z.object({ front: z.string(), back: z.string() })) }),
  component: ({ props: p, statementId }) => {
    const c = arr(p.cards), [known, setKnown] = useKept<number[]>(`${statementId ?? 'deck'}_known`, []), left = c.map((_, i) => i).filter((i) => !known.includes(i));
    const [turn, setTurn] = useState(0), [flip, setFlip] = useState(false), id = left[turn % Math.max(1, left.length)], card = id === undefined ? undefined : c[id];
    const go = (k: boolean) => { setFlip(false); if (k && id !== undefined) setKnown([...known, id]); else setTurn(turn + 1); };
    return (
      <Panel title={p.title} className="wf-deck" aside={<span className="wf-read">{known.length} <T>of</T> {c.length} <T>known</T></span>}>
        {card ? <><AnimatePresence mode="popLayout" initial={false}><motion.button type="button" key={id} className={`card${flip ? ' flip' : ''}`} onClick={() => setFlip(!flip)} initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.42, ease } }} exit={{ opacity: 0, x: -50, rotate: -3, transition: { duration: 0.22 } }}><span className="in"><span className="f" dir="auto">{card.front}<small><T>Click to turn</T></small></span><span className="b" dir="auto">{card.back}</span></span></motion.button></AnimatePresence>
          <footer><button type="button" className="wf-btn" onClick={() => go(false)}><Mark kind="flip" /><T>Again</T></button><button type="button" className="wf-btn solid" onClick={() => go(true)}><Mark kind="check" /><T>I know it</T></button></footer></>
          : <div className="end"><p><T>You know the whole deck.</T></p><button type="button" className="wf-btn" onClick={() => { setKnown([]); setTurn(0); }}><Mark kind="flip" /><T>Start over</T></button></div>}
      </Panel>
    );
  },
});

const WordCard = defineComponent({
  name: 'WordCard',
  description: 'A dictionary entry for one word in any language, with examples',
  props: z.object({ word: z.string(), pronunciation: z.string().optional(), kind: z.string(), meaning: z.string(), examples: z.array(z.object({ text: z.string(), translation: z.string().optional() })).optional(), related: z.array(z.string()).optional() }),
  component: ({ props: p }) => <section className="wf-panel wf-word"><header><h3 dir="auto">{p.word}</h3>{p.pronunciation && <span dir="ltr">{p.pronunciation}</span>}<em dir="auto">{p.kind}</em></header><p dir="auto">{p.meaning}</p>{arr(p.examples).length > 0 && <ul>{arr(p.examples).map((e, i) => <li key={i}><span dir="auto">{e.text}</span>{e.translation && <small dir="auto">{e.translation}</small>}</li>)}</ul>}{arr(p.related).length > 0 && <div className="wf-chips">{arr(p.related).map((r, i) => <span key={i} dir="auto">{r}</span>)}</div>}</section>,
});

/* ---------- plan ---------- */
const Checklist = defineComponent({
  name: 'Checklist',
  description: 'Tasks to tick off, with progress. Ticks are saved with the conversation',
  props: z.object({ title: z.string(), items: z.array(z.object({ text: z.string(), note: z.string().optional() })) }),
  component: ({ props: p, statementId }) => {
    const it = arr(p.items), [done, set] = useKept<string[]>(`${statementId ?? 'checklist'}_done`, []), n = it.filter((x) => done.includes(x.text)).length;
    return <Panel title={p.title} aside={<span className="wf-read">{n} <T>of</T> {it.length}</span>} className="wf-check"><div className="bar" style={vars({ '--k': it.length ? n / it.length : 0 })} /><ul>{it.map((x, i) => { const on = done.includes(x.text); return <li key={i} style={vars({ '--i': i })}><button type="button" role="checkbox" aria-checked={on} className={on ? 'on' : ''} onClick={() => set(on ? done.filter((d) => d !== x.text) : [...done, x.text])}><Tick on={on} /><span dir="auto"><b>{x.text}</b>{x.note && <small>{x.note}</small>}</span></button></li>; })}</ul></Panel>;
  },
});

const Kanban = defineComponent({
  name: 'Kanban',
  description: 'A task board with 2 to 4 columns. Cards can be dragged, or moved with their arrows',
  props: z.object({ title: z.string().optional(), columns: z.array(z.object({ name: z.string(), cards: z.array(z.object({ title: z.string(), note: z.string().optional() })) })) }),
  component: ({ props: p, statementId }) => {
    const cols = arr(p.columns), [moved, set] = useKept<Record<string, number>>(`${statementId ?? 'board'}_moved`, {}), [over, setOver] = useState(-1);
    const cards = cols.flatMap((c, i) => arr(c.cards).map((x) => ({ ...x, col: num(moved[x.title], i) })));
    const move = (t: string, to: number) => set({ ...moved, [t]: clamp(to, 0, cols.length - 1) });
    return <Panel title={p.title}><div className="wf-scroll"><div className="wf-board" style={vars({ '--n': cols.length })}>{cols.map((c, i) => { const mine = cards.filter((x) => x.col === i); return (
      <div key={i} className={over === i ? 'over' : ''} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragLeave={() => setOver(-1)} onDrop={(e) => { e.preventDefault(); setOver(-1); const t = e.dataTransfer.getData('text/plain'); if (cards.some((x) => x.title === t)) move(t, i); }}><header style={vars({ '--dot': hue(i) })}><span dir="auto">{c.name}</span><b>{mine.length}</b></header>
        {mine.map((x) => <motion.div layoutId={`${statementId}-${x.title}`} transition={{ duration: 0.4, ease }} key={x.title}><article draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', x.title)}><b dir="auto">{x.title}</b>{x.note && <small dir="auto">{x.note}</small>}<span>{i > 0 && <button type="button" aria-label="Move back" onClick={() => move(x.title, i - 1)}><Mark kind="prev" /></button>}{i < cols.length - 1 && <button type="button" aria-label="Move on" onClick={() => move(x.title, i + 1)}><Mark kind="next" /></button>}</span></article></motion.div>)}</div>); })}</div></div></Panel>;
  },
});

const Itinerary = defineComponent({
  name: 'Itinerary',
  description: 'A day-by-day plan for a trip or event, with times and optional costs',
  props: z.object({ title: z.string().optional(), days: z.array(z.object({ title: z.string(), stops: z.array(z.object({ time: z.string(), title: z.string(), note: z.string().optional(), cost: z.string().optional() })) })) }),
  component: ({ props: p }) => {
    const d = arr(p.days), [raw, set] = useState(0), at = clamp(raw, 0, Math.max(0, d.length - 1));
    return <Panel title={p.title} className="wf-trip"><div className="days" role="tablist">{d.map((x, i) => <button type="button" role="tab" aria-selected={i === at} key={i} onClick={() => set(i)}><small><T>Day</T> {i + 1}</small><span dir="auto">{x.title}</span></button>)}</div>
      <motion.ol key={at} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>{arr(d[at]?.stops).map((s, i) => <li key={i} style={vars({ '--i': i })}><time>{s.time}</time><i /><div><b dir="auto">{s.title}</b>{s.note && <p dir="auto">{s.note}</p>}</div>{s.cost && <em dir="auto">{s.cost}</em>}</li>)}</motion.ol></Panel>;
  },
});

const Countdown = defineComponent({
  name: 'Countdown',
  description: 'Live time left until a date. date is ISO, like "2027-03-20T18:00"',
  props: z.object({ label: z.string(), date: z.string() }),
  component: ({ props: p }) => {
    const [now, set] = useState(() => Date.now());
    useEffect(() => { const t = setInterval(() => set(Date.now()), 1000); return () => clearInterval(t); }, []);
    const s = Math.max(0, Math.floor((new Date(str(p.date)).getTime() - now) / 1000)) || 0;
    return <div className="wf-panel wf-count"><span dir="auto">{p.label}</span><div>{([['days', Math.floor(s / 86400)], ['hours', Math.floor(s / 3600) % 24], ['min', Math.floor(s / 60) % 60], ['sec', s % 60]] as const).map(([l, v]) => <div key={l}><b key={v}>{String(v).padStart(2, '0')}</b><small><T>{l}</T></small></div>)}</div></div>;
  },
});

const WorldClock = defineComponent({
  name: 'WorldClock',
  description: 'The current time in several places, live. zone is an IANA name like "Asia/Tehran"',
  props: z.object({ places: z.array(z.object({ city: z.string(), zone: z.string() })) }),
  component: ({ props: p }) => {
    const [now, set] = useState(() => new Date()), fa = useContext(Rtl);
    useEffect(() => { const t = setInterval(() => set(new Date()), 1000); return () => clearInterval(t); }, []);
    return <div className="wf-clocks">{arr(p.places).map((x, i) => {
      let part: Record<string, string>;
      try { part = Object.fromEntries(new Intl.DateTimeFormat(fa ? 'fa-IR-u-nu-latn' : 'en-GB', { hourCycle: 'h23', timeZone: x.zone, hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' }).formatToParts(now).map((q) => [q.type, q.value])); } catch { return null; }
      const h = +part.hour!, m = +part.minute!, s = +part.second!, day = h >= 6 && h < 19;
      return <div key={i} className={`wf-panel${day ? '' : ' night'}`} style={vars({ '--i': i })}><svg viewBox="0 0 60 60" aria-hidden><circle cx="30" cy="30" r="27" />{[0, 90, 180, 270].map((a) => <line key={a} x1="30" y1="6" x2="30" y2="9" transform={`rotate(${a} 30 30)`} />)}<path d="M30 30V17" transform={`rotate(${(h % 12) * 30 + m / 2} 30 30)`} /><path d="M30 30V11" transform={`rotate(${m * 6} 30 30)`} /><path className="s" d="M30 34V9" transform={`rotate(${s * 6} 30 30)`} /></svg><div><b>{part.hour}:{part.minute}</b><span dir="auto">{x.city}</span><small>{part.weekday}{fa ? '، ' : ', '}<T>{day ? 'day' : 'night'}</T></small></div></div>;
    })}</div>;
  },
});

/* ---------- money, food, people ---------- */
const PricingTable = defineComponent({
  name: 'PricingTable',
  description: 'Plans or products side by side with price and features. Only real prices the user gave or you found',
  props: z.object({ plans: z.array(z.object({ name: z.string(), price: z.string(), per: z.string().optional(), text: z.string(), features: z.array(z.string()), highlight: z.boolean().optional() })) }),
  component: ({ props: p }) => <div className="wf-options wf-price">{arr(p.plans).map((x, i) => <article key={i} className={`wf-panel${x.highlight ? ' pick' : ''}`} style={vars({ '--i': i })}><h4 dir="auto">{x.name}</h4><strong dir="auto">{x.price}{x.per && <i>{x.per}</i>}</strong><p dir="auto">{x.text}</p><ul>{arr(x.features).map((f, j) => <li key={j} dir="auto"><Mark kind="check" />{f}</li>)}</ul></article>)}</div>,
});

const Budget = defineComponent({
  name: 'Budget',
  description: 'A total split into parts the reader can adjust; the rest is worked out live. currency is a symbol or code',
  props: z.object({ title: z.string(), total: z.number(), currency: z.string(), items: z.array(z.object({ label: z.string(), amount: z.number() })) }),
  component: ({ props: p, statementId }) => {
    const it = arr(p.items), [edit, set] = useKept<Record<string, number>>(`${statementId ?? 'budget'}_amounts`, {}), amt = (x: { label: string; amount: number }) => num(edit[x.label], num(x.amount)), sum = it.reduce((s, x) => s + amt(x), 0), total = num(p.total, sum) || 1, rest = total - sum;
    // A symbol goes in front of the number. A word, such as "million tomans", is named once under the total instead.
    const word = /\p{L}{2,}/u.test(str(p.currency)), sign = word ? '' : str(p.currency);
    let at = 0;
    return <Panel title={p.title} className="wf-budget"><div className="wf-split"><div className="donut"><svg viewBox="0 0 120 120" aria-hidden><circle cx="60" cy="60" r="48" className="track" />{it.map((x, i) => { const k = amt(x) / Math.max(total, sum), o = at; at += k; return <circle key={i} cx="60" cy="60" r="48" pathLength={1} style={{ stroke: hue(i), strokeDasharray: `${Math.max(0, k - 0.012)} 2`, strokeDashoffset: -o }} />; })}</svg><strong>{sign}{fmt(Math.abs(rest))}<i>{word && `${p.currency} `}<T>{rest >= 0 ? 'left' : 'over'}</T></i></strong></div>
      <ul>{it.map((x, i) => <li key={i} style={vars({ '--dot': hue(i) })}><span dir="auto">{x.label}</span><input type="range" min={0} max={total} step={Math.max(1, Math.round(total / 200))} value={amt(x)} aria-label={x.label} style={vars({ '--k': clamp(amt(x) / total, 0, 1), '--h': hue(i) })} onChange={(e) => set({ ...edit, [x.label]: +e.target.value })} /><b>{sign}{fmt(amt(x))}</b></li>)}</ul></div></Panel>;
  },
});

const Recipe = defineComponent({
  name: 'Recipe',
  description: 'A recipe whose amounts rescale with the number of servings. qty is a number for the given servings, or 0 for "to taste"',
  props: z.object({ title: z.string(), servings: z.number(), time: z.string(), ingredients: z.array(z.object({ qty: z.number(), unit: z.string(), name: z.string() })), steps: z.array(z.string()) }),
  component: ({ props: p, statementId }) => {
    const base = num(p.servings, 2) || 2, [n, setN] = useKept(`${statementId ?? 'recipe'}_servings`, base), [got, setGot] = useState<number[]>([]);
    return <Panel title={p.title} note={p.time} className="wf-recipe" aside={<div className="wf-stepper"><button type="button" aria-label="Fewer" onClick={() => setN(Math.max(1, n - 1))}><Mark kind="minus" /></button><b>{n}</b><span><T>servings</T></span><button type="button" aria-label="More" onClick={() => setN(Math.min(40, n + 1))}><Mark kind="plus" /></button></div>}><div className="wf-split">
      <ul>{arr(p.ingredients).map((x, i) => <li key={i}><button type="button" className={got.includes(i) ? 'on' : ''} onClick={() => setGot(got.includes(i) ? got.filter((g) => g !== i) : [...got, i])}><Tick on={got.includes(i)} /><span dir="auto">{x.name}</span><b dir="auto">{num(x.qty) > 0 ? `${fmt((num(x.qty) * n) / base)} ${x.unit ?? ''}` : x.unit}</b></button></li>)}</ul>
      <ol>{arr(p.steps).map((s, i) => <li key={i}><i>{i + 1}</i><p dir="auto">{s}</p></li>)}</ol></div></Panel>;
  },
});

const Profile = defineComponent({
  name: 'Profile',
  description: 'A person, company, place or thing at a glance: who or what it is, and key facts',
  props: z.object({ name: z.string(), role: z.string(), about: z.string(), facts: z.array(z.object({ label: z.string(), value: z.string() })) }),
  component: ({ props: p }) => { const w = str(p.name).split(/\s+/).filter(Boolean); return <section className="wf-panel wf-profile"><header><i>{(w[0]?.[0] ?? '') + (w.length > 1 && !/[\u0600-\u06ff]/.test(p.name) ? w[w.length - 1]![0] : '')}</i><div><h4 dir="auto">{p.name}</h4><span dir="auto">{p.role}</span></div></header><p dir="auto">{p.about}</p><dl>{arr(p.facts).map((f, i) => <div key={i}><dt dir="auto">{f.label}</dt><dd dir="auto">{f.value}</dd></div>)}</dl></section>; },
});

/* ---------- write and create ---------- */
const EmailDraft = defineComponent({
  name: 'EmailDraft',
  description: 'An email or letter ready to edit and copy',
  props: z.object({ to: z.string().optional(), subject: z.string(), body: z.string() }),
  component: ({ props: p, statementId }) => {
    const [body, set] = useKept(`${statementId ?? 'email'}_body`, str(p.body)), [subject, setS] = useKept(`${statementId ?? 'email'}_subject`, str(p.subject));
    return <section className="wf-panel wf-mail">{p.to && <div><span><T>To</T></span><b dir="auto">{p.to}</b></div>}<label><span><T>Subject</T></span><input value={subject} onChange={(e) => setS(e.target.value)} dir="auto" /></label><textarea value={body} onChange={(e) => set(e.target.value)} dir="auto" aria-label="Message" /><footer><a className="wf-btn" href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}><T>Open in mail</T><Mark kind="arrow" /></a><Copy text={`${subject}\n\n${body}`} label="Copy email" /></footer></section>;
  },
});

const Dialogue = defineComponent({
  name: 'Dialogue',
  description: 'A conversation between people, for role play, language practice or a script. me marks the lines of the reader',
  props: z.object({ title: z.string().optional(), lines: z.array(z.object({ who: z.string(), text: z.string(), note: z.string().optional(), me: z.boolean().optional() })) }),
  component: ({ props: p }) => <Panel title={p.title}><ul className="wf-talk">{arr(p.lines).map((l, i) => <li key={i} className={l.me ? 'me' : ''} style={vars({ '--i': i })}><small dir="auto">{l.who}</small><p dir="auto">{l.text}</p>{l.note && <em dir="auto">{l.note}</em>}</li>)}</ul></Panel>,
});

const Palette = defineComponent({
  name: 'Palette',
  description: 'A colour palette. Click a colour to copy its code. hex like "#2563FF"',
  props: z.object({ title: z.string().optional(), colors: z.array(z.object({ hex: z.string(), name: z.string(), use: z.string().optional() })) }),
  component: ({ props: p }) => {
    const [hit, set] = useState('');
    return <Panel title={p.title}><div className="wf-palette">{arr(p.colors).map((c, i) => { const ok = /^#[0-9a-f]{3,8}$/i.test(str(c.hex)), n = ok ? parseInt(c.hex.slice(1).padEnd(6, '0').slice(0, 6), 16) : 0, dark = ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 150; return <button type="button" key={i} style={{ background: ok ? c.hex : 'var(--surface)', color: dark ? '#fff' : '#111', ...vars({ '--i': i }) }} onClick={async () => { if (await copyText(c.hex)) { set(c.hex); setTimeout(() => set(''), 1400); } }}><b dir="auto">{c.name}</b>{c.use && <span dir="auto">{c.use}</span>}<code dir="ltr">{hit === c.hex ? 'Copied' : c.hex}</code></button>; })}</div></Panel>;
  },
});

const Shortcuts = defineComponent({
  name: 'Shortcuts',
  description: 'Keyboard shortcuts. keys are joined with +, like "Ctrl+Shift+P"',
  props: z.object({ title: z.string().optional(), items: z.array(z.object({ keys: z.string(), action: z.string() })) }),
  component: ({ props: p }) => <Panel title={p.title}><ul className="wf-keys">{arr(p.items).map((x, i) => <li key={i}><span dir="auto">{x.action}</span><div dir="ltr">{str(x.keys).split('+').map((k, j) => <kbd key={j}>{k.trim()}</kbd>)}</div></li>)}</ul></Panel>,
});

const AskNext = defineComponent({
  name: 'AskNext',
  description: 'Buttons that send a follow-up to you. label is short, message is the full request in the first person. Use for real choices the reader must make, not as decoration',
  props: z.object({ title: z.string(), choices: z.array(z.object({ label: z.string(), message: z.string(), note: z.string().optional() })) }),
  component: ({ props: p }) => { const act = useTriggerAction(); return <Panel title={p.title}><div className="wf-ask">{arr(p.choices).map((c, i) => <button type="button" key={i} style={vars({ '--i': i })} onClick={() => void act(c.message || c.label)}><span dir="auto"><b>{c.label}</b>{c.note && <small>{c.note}</small>}</span><Mark kind="next" /></button>)}</div></Panel>; },
});

export const learnComponents = [Quiz, FlashDeck, WordCard];
export const planComponents = [Checklist, Kanban, Itinerary, Countdown, WorldClock];
export const lifeComponents = [PricingTable, Budget, Recipe, Profile, EmailDraft, Dialogue, Palette, Shortcuts, AskNext];
