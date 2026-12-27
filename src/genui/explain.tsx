import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { arr, clamp, Copy, defineComponent, fmt, hue, Mark, num, Panel, str, T, tone, toneColor, useKept, useT, useWidth, vars, z } from './kit';

const ease = [0.22, 1, 0.36, 1] as const;
/** Opens and closes by height, quicker on the way out. */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <AnimatePresence initial={false}>{open && <motion.div style={{ overflow: 'hidden' }} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1, transition: { duration: 0.42, ease } }} exit={{ height: 0, opacity: 0, transition: { duration: 0.24, ease } }}>{children}</motion.div>}</AnimatePresence>;
}

const Steps = defineComponent({
  name: 'Steps',
  description: 'A guide the reader walks through one step at a time. text and tip support plain sentences; code is optional',
  props: z.object({ title: z.string().optional(), steps: z.array(z.object({ title: z.string(), text: z.string(), code: z.string().optional(), tip: z.string().optional() })) }),
  component: ({ props: p, statementId }) => {
    const s = arr(p.steps), [raw, set] = useKept(`${statementId ?? 'steps'}_step`, 0), at = clamp(raw, 0, Math.max(0, s.length - 1)), c = s[at];
    return (
      <Panel title={p.title} aside={<span className="wf-read">{at + 1} <T>of</T> {s.length}</span>} className="wf-steps">
        <div className="rail" role="tablist">{s.map((x, i) => <button type="button" role="tab" aria-selected={i === at} key={i} className={i < at ? 'done' : i === at ? 'on' : ''} onClick={() => set(i)}><i>{i < at ? <Mark kind="check" /> : i + 1}</i><span dir="auto">{x.title}</span></button>)}</div>
        <AnimatePresence mode="wait" initial={false}>{c && <motion.div key={at} className="body" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0, transition: { duration: 0.38, ease } }} exit={{ opacity: 0, x: -12, transition: { duration: 0.16 } }}>
          <h5 dir="auto">{c.title}</h5><p dir="auto">{c.text}</p>{c.code && <pre dir="ltr"><code>{c.code}</code></pre>}{c.tip && <aside dir="auto">{c.tip}</aside>}
        </motion.div>}</AnimatePresence>
        <footer><button type="button" className="wf-btn" disabled={at === 0} onClick={() => set(at - 1)}><Mark kind="prev" /><T>Back</T></button><button type="button" className="wf-btn solid" disabled={at >= s.length - 1} onClick={() => set(at + 1)}><T>Next</T><Mark kind="next" /></button></footer>
      </Panel>
    );
  },
});

const Timeline = defineComponent({
  name: 'Timeline',
  description: 'Events in order of time, for history, a plan or a biography',
  props: z.object({ title: z.string().optional(), events: z.array(z.object({ when: z.string(), title: z.string(), text: z.string().optional(), tone })) }),
  component: ({ props: p }) => (
    <Panel title={p.title}><ol className="wf-time">{arr(p.events).map((e, i) => <li key={i} style={vars({ '--i': i, '--t': e.tone ? toneColor(e.tone) : 'var(--accent)' })}><time dir="auto">{e.when}</time><i /><div><b dir="auto">{e.title}</b>{e.text && <p dir="auto">{e.text}</p>}</div></li>)}</ol></Panel>
  ),
});

const Accordion = defineComponent({
  name: 'Accordion',
  description: 'Questions or topics that open one at a time, for FAQs and long details',
  props: z.object({ items: z.array(z.object({ title: z.string(), body: z.string() })) }),
  component: ({ props: p }) => {
    const [on, set] = useState(0);
    return <div className="wf-panel wf-acc">{arr(p.items).map((x, i) => <div key={i} className={on === i ? 'on' : ''}><button type="button" aria-expanded={on === i} onClick={() => set(on === i ? -1 : i)}><span dir="auto">{x.title}</span><Mark kind="plus" /></button><Fold open={on === i}><p dir="auto">{x.body}</p></Fold></div>)}</div>;
  },
});

const Tabs = defineComponent({
  name: 'Tabs',
  description: 'Switches between parallel views of the same subject. children of each tab can be any components',
  props: z.object({ tabs: z.array(z.object({ label: z.string(), children: z.array(z.any()) })) }),
  component: ({ props: p, renderNode }) => {
    const t = arr(p.tabs), [raw, set] = useState(0), at = clamp(raw, 0, Math.max(0, t.length - 1));
    const id = useMemo(() => `t${Math.random().toString(36).slice(2)}`, []);
    return (
      <div className="wf-tabs"><div role="tablist">{t.map((x, i) => <button type="button" role="tab" aria-selected={i === at} key={i} onClick={() => set(i)}>{i === at && <motion.i layoutId={id} transition={{ duration: 0.38, ease }} />}<span dir="auto">{x.label}</span></button>)}</div>
        <motion.div key={at} className="wf-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, ease }}>{renderNode(t[at]?.children) as React.ReactNode}</motion.div></div>
    );
  },
});

const glyph: Record<string, string> = { info: 'M10 9v5M10 6.200v.1', success: 'M6 10.500l2.800 2.800L14.500 7.500', warning: 'M10 6v5M10 13.800v.1', danger: 'M7 7l6 6M13 7l-6 6', neutral: 'M6 10h8' };
const Callout = defineComponent({
  name: 'Callout',
  description: 'One important note, warning or tip that must not be missed. Use sparingly',
  props: z.object({ tone, title: z.string(), text: z.string() }),
  component: ({ props: p }) => <aside className="wf-callout" style={vars({ '--t': toneColor(p.tone ?? 'info') })}><svg viewBox="0 0 20 20" aria-hidden><circle cx="10" cy="10" r="8.500" /><path d={glyph[p.tone ?? 'info'] ?? glyph.info} /></svg><div><b dir="auto">{p.title}</b><p dir="auto">{p.text}</p></div></aside>,
});

const Takeaways = defineComponent({
  name: 'Takeaways',
  description: 'The 2 to 5 points to remember, numbered and large enough to skim',
  props: z.object({ title: z.string().optional(), points: z.array(z.object({ title: z.string(), text: z.string() })) }),
  component: ({ props: p }) => <Panel title={p.title}><ol className="wf-take">{arr(p.points).map((x, i) => <li key={i} style={vars({ '--i': i })}><i>{i + 1}</i><div><b dir="auto">{x.title}</b><p dir="auto">{x.text}</p></div></li>)}</ol></Panel>,
});

const ProsCons = defineComponent({
  name: 'ProsCons',
  description: 'Arguments for and against one choice',
  props: z.object({ title: z.string().optional(), pros: z.array(z.string()), cons: z.array(z.string()), prosLabel: z.string().optional(), consLabel: z.string().optional() }),
  component: ({ props: p }) => (
    <Panel title={p.title}><div className="wf-pros">{([['check', p.prosLabel ?? 'For', p.pros, 'var(--good)'], ['cross', p.consLabel ?? 'Against', p.cons, 'var(--bad)']] as const).map(([k, l, list, c]) => <div key={k} style={vars({ '--t': c })}><h5 dir="auto"><T>{l}</T></h5><ul>{arr(list).map((x, i) => <li key={i} style={vars({ '--i': i })} dir="auto"><Mark kind={k} />{x}</li>)}</ul></div>)}</div></Panel>
  ),
});

const OptionCards = defineComponent({
  name: 'OptionCards',
  description: 'Compares 2 to 4 options side by side. pick is the name of the recommended one',
  props: z.object({ options: z.array(z.object({ name: z.string(), summary: z.string(), good: z.array(z.string()), bad: z.array(z.string()).optional(), facts: z.array(z.object({ label: z.string(), value: z.string() })).optional() })), pick: z.string().optional() }),
  component: ({ props: p }) => (
    <div className="wf-options">{arr(p.options).map((o, i) => <article key={i} className={`wf-panel${p.pick && o.name === p.pick ? ' pick' : ''}`} style={vars({ '--i': i })}>
      <header><h4 dir="auto">{o.name}</h4>{p.pick && o.name === p.pick && <em><T>Best fit</T></em>}</header><p dir="auto">{o.summary}</p>
      <ul>{arr(o.good).map((x, j) => <li key={`g${j}`} dir="auto"><Mark kind="check" />{x}</li>)}{arr(o.bad).map((x, j) => <li key={`b${j}`} className="no" dir="auto"><Mark kind="minus" />{x}</li>)}</ul>
      {arr(o.facts).length > 0 && <dl>{arr(o.facts).map((f, j) => <div key={j}><dt dir="auto">{f.label}</dt><dd dir="auto">{f.value}</dd></div>)}</dl>}
    </article>)}</div>
  ),
});

const DecisionMatrix = defineComponent({
  name: 'DecisionMatrix',
  description: 'Scores options against criteria. The reader moves the importance of each criterion and the ranking changes live. weight and scores are 0 to 10; scores follow the order of criteria',
  props: z.object({ title: z.string().optional(), criteria: z.array(z.object({ name: z.string(), weight: z.number() })), options: z.array(z.object({ name: z.string(), scores: z.array(z.number()) })) }),
  component: ({ props: p, statementId }) => {
    const c = arr(p.criteria), [w, setW] = useKept<Record<string, number>>(`${statementId ?? 'decision'}_weights`, {}), wt = (i: number) => num(w[c[i]?.name ?? ''], num(c[i]?.weight));
    const total = c.reduce((s, _, i) => s + wt(i), 0) || 1;
    const rank = arr(p.options).map((o) => ({ o, s: c.reduce((s, _, i) => s + num(o.scores?.[i]) * wt(i), 0) / total })).sort((a, b) => b.s - a.s);
    return (
      <Panel title={p.title} note={<T>Move the sliders to what matters to you</T>} className="wf-decide"><div className="wf-split">
        <div className="sliders">{c.map((x, i) => <label key={i}><span dir="auto">{x.name}</span><input type="range" min={0} max={10} step={1} value={wt(i)} style={vars({ '--k': wt(i) / 10 })} onChange={(e) => setW({ ...w, [x.name]: +e.target.value })} /><b>{wt(i)}</b></label>)}</div>
        <ol>{rank.map(({ o, s }, i) => <motion.li layout key={o.name} transition={{ duration: 0.5, ease }} className={i === 0 ? 'top' : ''} style={vars({ '--k': s / 10 })}><i /><span dir="auto">{o.name}</span><b>{s.toFixed(1)}</b></motion.li>)}</ol>
      </div></Panel>
    );
  },
});

type FNode = { id: string; label: string; note?: string; kind?: string };
function layoutFlow(nodes: FNode[], edges: { from: string; to: string }[]) {
  const level = new Map(nodes.map((n) => [n.id, 0]));
  for (let k = 0; k < nodes.length; k++) {
    let moved = false;
    for (const e of edges) { const a = level.get(e.from), b = level.get(e.to); if (a !== undefined && b !== undefined && b < a + 1 && a + 1 < nodes.length) { level.set(e.to, a + 1); moved = true; } }
    if (!moved) break;
  }
  const rows: FNode[][] = [];
  nodes.forEach((n) => { (rows[level.get(n.id)!] ??= []).push(n); });
  return rows.filter(Boolean);
}
const FlowDiagram = defineComponent({
  name: 'FlowDiagram',
  description: 'Boxes joined by arrows, for a process, architecture or decision. Laid out automatically from top to bottom. No loops back to an earlier node',
  props: z.object({ title: z.string().optional(), nodes: z.array(z.object({ id: z.string(), label: z.string(), note: z.string().optional(), kind: z.enum(['start', 'step', 'decision', 'end']).optional() })), edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })) }),
  component: ({ props: p }) => {
    const [ref, full] = useWidth<HTMLDivElement>(), [on, set] = useState<string | null>(null);
    const nodes = arr(p.nodes).filter((n) => n.id), edges = arr(p.edges).filter((e) => e.from && e.to), rows = layoutFlow(nodes, edges);
    const most = Math.max(1, ...rows.map((r) => r.length)), w = Math.max(full, most * 138), bw = clamp(w / most - 22, 116, 196), bh = nodes.some((n) => n.note) ? 62 : 46, gap = 50;
    const pos = new Map<string, { x: number; y: number }>();
    rows.forEach((r, y) => r.forEach((n, i) => pos.set(n.id, { x: w / 2 + (i - (r.length - 1) / 2) * (bw + Math.min(40, (w - most * bw) / most)), y: y * (bh + gap) })));
    const near = (id: string) => !on || on === id || edges.some((e) => (e.from === on && e.to === id) || (e.to === on && e.from === id));
    return (
      <Panel title={p.title}><div ref={ref} className="wf-scroll"><div className="wf-flow" dir="ltr" style={{ width: w, height: Math.max(bh, rows.length * (bh + gap) - gap) }} onPointerLeave={() => set(null)}>
        <svg width={w} height={rows.length * (bh + gap)} aria-hidden>{edges.map((e, i) => { const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b) return null; const y1 = a.y + bh, y2 = b.y, m = (y1 + y2) / 2, d = `M${a.x} ${y1}C${a.x} ${m} ${b.x} ${m} ${b.x} ${y2 - 5}`; return (
          <g key={i} style={vars({ '--i': i, opacity: !on || e.from === on || e.to === on ? 1 : 0.18 })}><path className="wire" d={d} /><path className="pulse" pathLength={100} d={d} /><path className="tip" d={`M${b.x - 4} ${y2 - 7}L${b.x} ${y2 - 1}L${b.x + 4} ${y2 - 7}`} />{e.label && <text x={(a.x + b.x) / 2} y={m + 4} textAnchor="middle">{e.label}</text>}</g>); })}</svg>
        {nodes.map((n, i) => { const q = pos.get(n.id); return q && <div key={n.id} tabIndex={0} className={`node ${n.kind ?? 'step'}`} onPointerEnter={() => set(n.id)} onFocus={() => set(n.id)} onBlur={() => set(null)} style={{ left: q.x - bw / 2, top: q.y, width: bw, height: bh, ...vars({ '--i': i, '--o': near(n.id) ? 1 : 0.3 }) }}><b dir="auto">{n.label}</b>{n.note && <small dir="auto">{n.note}</small>}</div>; })}
      </div></div></Panel>
    );
  },
});

const Layers = defineComponent({
  name: 'Layers',
  description: 'A stack from top to bottom, for system architecture or anything built on something else. Each layer has a few parts',
  props: z.object({ title: z.string().optional(), layers: z.array(z.object({ name: z.string(), note: z.string().optional(), parts: z.array(z.string()) })) }),
  component: ({ props: p }) => <Panel title={p.title}><div className="wf-layers">{arr(p.layers).map((l, i) => <div key={i} style={vars({ '--i': i, '--h': hue(i) })}><div><b dir="auto">{l.name}</b>{l.note && <small dir="auto">{l.note}</small>}</div><ul>{arr(l.parts).map((x, j) => <li key={j} dir="auto">{x}</li>)}</ul></div>)}</div></Panel>,
});

const MindMap = defineComponent({
  name: 'MindMap',
  description: 'A central idea with 3 to 8 branches, each with a few points. For brainstorming and overviews',
  props: z.object({ center: z.string(), branches: z.array(z.object({ label: z.string(), points: z.array(z.string()) })) }),
  component: ({ props: p }) => {
    const b = arr(p.branches), half = Math.ceil(b.length / 2);
    const side = (list: typeof b, o: number, dir: string) => <div className={`side ${dir}`}>{list.map((x, i) => <div key={i} className="branch" style={vars({ '--h': hue(i + o), '--i': i + o })}><b dir="auto">{x.label}</b><ul>{arr(x.points).map((q, j) => <li key={j} dir="auto">{q}</li>)}</ul></div>)}</div>;
    return <div className="wf-panel wf-mind">{side(b.slice(0, half), 0, 'l')}<div className="core" dir="auto">{p.center}</div>{side(b.slice(half), half, 'r')}</div>;
  },
});

type Tree = Map<string, Tree>;
const FileTree = defineComponent({
  name: 'FileTree',
  description: 'A folder structure from a list of paths. notes explains single paths',
  props: z.object({ title: z.string().optional(), paths: z.array(z.string()), notes: z.array(z.object({ path: z.string(), text: z.string() })).optional() }),
  component: ({ props: p }) => {
    const [shut, set] = useState<string[]>([]);
    const tree: Tree = new Map(), folders = new Set<string>(), notes = new Map(arr(p.notes).map((n) => [str(n.path).replace(/\/$/, ''), n.text]));
    arr(p.paths).forEach((path) => { let t = tree, at = ''; const seg = path.split('/').filter(Boolean); seg.forEach((s, i) => { at += (at ? '/' : '') + s; if (i < seg.length - 1 || path.endsWith('/')) folders.add(at); if (!t.has(s)) t.set(s, new Map()); t = t.get(s)!; }); });
    const draw = (t: Tree, base: string): React.ReactNode => <ul>{[...t].map(([name, kids]) => { const path = base ? `${base}/${name}` : name, dir = folders.has(path), open = !shut.includes(path); return (
      <li key={path}><button type="button" disabled={!dir} onClick={() => set(open ? [...shut, path] : shut.filter((x) => x !== path))}><svg className={`wf-i${dir ? ' dir' : ''}${open ? ' open' : ''}`} viewBox="0 0 20 20" aria-hidden><path d={dir ? 'M3 6.500C3 5.700 3.700 5 4.500 5h3l1.700 2h6.300c.8 0 1.500.7 1.500 1.500v6c0 .8-.7 1.500-1.500 1.500h-11c-.8 0-1.500-.7-1.500-1.500z' : 'M6 3h5l4 4v10H6zM11 3v4h4'} /></svg><span>{name}</span>{notes.has(path) && <small dir="auto">{notes.get(path)}</small>}</button>{kids.size > 0 && <Fold open={open}>{draw(kids, path)}</Fold>}</li>); })}</ul>;
    return <Panel title={p.title}><div className="wf-files" dir="ltr">{draw(tree, '')}</div></Panel>;
  },
});

/** Longest common subsequence, line by line. */
function diff(a: string[], b: string[]) {
  const m = a.length, n = b.length, t = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const out: { k: '' | '+' | '-'; s: string }[] = [];
  let i = 0, j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) { out.push({ k: '', s: a[i++]! }); j++; }
    else if (i < m && (j >= n || t[i + 1]![j]! >= t[i]![j + 1]!)) out.push({ k: '-', s: a[i++]! });
    else out.push({ k: '+', s: b[j++]! });
  }
  return out;
}
const CodeDiff = defineComponent({
  name: 'CodeDiff',
  description: 'Shows what changes between two versions of a text or piece of code. Give both versions in full',
  props: z.object({ title: z.string().optional(), before: z.string(), after: z.string() }),
  component: ({ props: p }) => {
    const d = useMemo(() => diff(str(p.before).split('\n').slice(0, 800), str(p.after).split('\n').slice(0, 800)), [p.before, p.after]);
    return <Panel title={p.title} aside={<Copy text={str(p.after)} label="Copy new" />}><pre className="wf-diff" dir="ltr">{d.map((l, i) => <div key={i} className={l.k === '+' ? 'add' : l.k === '-' ? 'del' : ''}><i>{l.k || ' '}</i>{l.s || ' '}</div>)}</pre></Panel>;
  },
});

const Terminal = defineComponent({
  name: 'Terminal',
  description: 'Commands to run, with their expected output. Each command can be copied',
  props: z.object({ title: z.string().optional(), lines: z.array(z.object({ command: z.string(), output: z.string().optional() })) }),
  component: ({ props: p }) => <div className="wf-term" dir="ltr"><header><i /><i /><i /><span>{p.title ?? 'Terminal'}</span><Copy text={arr(p.lines).map((l) => l.command).join('\n')} label="Copy all" /></header>{arr(p.lines).map((l, i) => <div key={i} style={vars({ '--i': i })}><code>{l.command}</code>{l.output && <pre>{l.output}</pre>}</div>)}</div>,
});

const CodeTour = defineComponent({
  name: 'CodeTour',
  description: 'Explains code by lines: the reader picks a note and its lines light up. from and to are line numbers from 1',
  props: z.object({ title: z.string().optional(), code: z.string(), notes: z.array(z.object({ from: z.number(), to: z.number(), title: z.string(), text: z.string() })) }),
  component: ({ props: p }) => {
    const [at, set] = useState(0), n = arr(p.notes), c = n[clamp(at, 0, Math.max(0, n.length - 1))];
    return (
      <Panel title={p.title} className="wf-tour"><div className="wf-split"><pre dir="ltr">{str(p.code).split('\n').map((l, i) => <div key={i} className={c && i + 1 >= num(c.from) && i + 1 <= num(c.to, c.from) ? 'on' : ''}><i>{i + 1}</i>{l || ' '}</div>)}</pre>
        <ol>{n.map((x, i) => <li key={i} className={i === at ? 'on' : ''}><button type="button" onClick={() => set(i)} onPointerEnter={() => set(i)}><b dir="auto">{x.title}</b><Fold open={i === at}><p dir="auto">{x.text}</p></Fold></button></li>)}</ol></div></Panel>
    );
  },
});

const ApiEndpoint = defineComponent({
  name: 'ApiEndpoint',
  description: 'Documents one HTTP endpoint with its parameters and an example response',
  props: z.object({ method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']), path: z.string(), summary: z.string(), params: z.array(z.object({ name: z.string(), type: z.string(), required: z.boolean(), text: z.string() })).optional(), response: z.string().optional() }),
  component: ({ props: p }) => <section className="wf-panel wf-api"><header dir="ltr"><b data-m={p.method}>{p.method}</b><code>{p.path}</code><Copy text={str(p.path)} /></header><p dir="auto">{p.summary}</p>{arr(p.params).length > 0 && <ul>{arr(p.params).map((x, i) => <li key={i}><code>{x.name}</code><em>{x.type}{x.required && ', required'}</em><span dir="auto">{x.text}</span></li>)}</ul>}{p.response && <pre dir="ltr">{p.response}</pre>}</section>,
});

const Glossary = defineComponent({
  name: 'Glossary',
  description: 'Terms with short definitions, searchable. For 4 or more terms',
  props: z.object({ title: z.string().optional(), terms: z.array(z.object({ term: z.string(), meaning: z.string() })) }),
  component: ({ props: p }) => {
    const [q, set] = useState(''), say = useT(), t = arr(p.terms), hit = t.filter((x) => `${x.term} ${x.meaning}`.toLowerCase().includes(q.toLowerCase()));
    return <Panel title={p.title} aside={t.length > 5 && <input className="wf-find" placeholder={say('Find a term')} value={q} onChange={(e) => set(e.target.value)} dir="auto" />}><dl className="wf-gloss">{hit.map((x, i) => <div key={i}><dt dir="auto">{x.term}</dt><dd dir="auto">{x.meaning}</dd></div>)}{!hit.length && <p>{say('No term matches')} “{q}”</p>}</dl></Panel>;
  },
});

const Sources = defineComponent({
  name: 'Sources',
  description: 'A list of real pages used for the answer. Only URLs found by searching or given by the user',
  props: z.object({ items: z.array(z.object({ title: z.string(), url: z.string(), note: z.string().optional() })) }),
  component: ({ props: p }) => <ul className="wf-sources">{arr(p.items).map((s, i) => { let host = ''; try { const u = new URL(s.url); if (/^https?:$/.test(u.protocol)) host = u.hostname.replace(/^www\./, ''); } catch { /* still streaming */ } return host ? <li key={i} style={vars({ '--i': i })}><a className="wf-panel" href={s.url} target="_blank" rel="noreferrer noopener"><i>{i + 1}</i><div><b dir="auto">{s.title}</b><small>{host}</small>{s.note && <p dir="auto">{s.note}</p>}</div><Mark kind="arrow" /></a></li> : null; })}</ul>,
});

export const explainComponents = [Steps, Timeline, Accordion, Tabs, Callout, Takeaways, ProsCons, OptionCards, DecisionMatrix, FlowDiagram, Layers, MindMap, FileTree, CodeDiff, Terminal, CodeTour, ApiEndpoint, Glossary, Sources];
export { Fold, fmt };
