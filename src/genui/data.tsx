import { useContext, useState } from 'react';
import { arr, clamp, defineComponent, fmt, hue, num, Panel, Rtl, str, T, tone, toneColor, useCount, useT, useWidth, vars, z } from './kit';

const item = z.object({ label: z.string(), value: z.number(), note: z.string().optional() });

function Spark({ data }: { data: number[] }) {
  const w = 120, h = 34, lo = Math.min(...data), hi = Math.max(...data), s = hi - lo || 1;
  const pts = data.map((v, i) => [(i / Math.max(1, data.length - 1)) * w, h - 3 - ((v - lo) / s) * (h - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const end = pts[pts.length - 1]!;
  return (
    <svg className="wf-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
      <path className="area" d={`${line}L${w} ${h}L0 ${h}Z`} /><path className="line" pathLength={1} d={line} /><circle cx={end[0] - 2} cy={end[1]} r="2.4" />
    </svg>
  );
}
const Metric = defineComponent({
  name: 'Metric',
  description: 'One key number with an optional change and trend line. Put 2 to 4 in a Grid. value is display text ("$4.2M"); change like "+12%"; good says whether the change is good news',
  props: z.object({ label: z.string(), value: z.string(), change: z.string().optional(), good: z.boolean().optional(), trend: z.array(z.number()).optional(), note: z.string().optional() }),
  component: ({ props: p }) => {
    const t = arr(p.trend).map((x) => num(x));
    return (
      <div className="wf-panel wf-metric">
        <span className="wf-label" dir="auto">{p.label}</span>
        <div className="wf-row"><strong dir="auto">{str(p.value)}</strong>{p.change && <em className={p.good === false ? 'bad' : p.good ? 'good' : ''} dir="ltr">{p.change}</em>}</div>
        {t.length > 1 && <Spark data={t} />}
        {p.note && <small dir="auto">{p.note}</small>}
      </div>
    );
  },
});

const Gauge = defineComponent({
  name: 'Gauge',
  description: 'A half dial for one value in a range, such as a score, risk or fill level',
  props: z.object({ label: z.string(), value: z.number(), max: z.number().optional(), unit: z.string().optional(), tone, note: z.string().optional() }),
  component: ({ props: p }) => {
    const max = num(p.max, 100) || 100, v = useCount(num(p.value)), k = clamp(num(p.value) / max, 0, 1);
    return (
      <div className="wf-panel wf-gauge" style={vars({ '--t': p.tone ? toneColor(p.tone) : 'var(--accent)', '--k': k })}>
        <svg viewBox="0 0 200 112" aria-hidden>
          <path className="track" d="M18 100A82 82 0 0 1 182 100" />
          <path className="fill" pathLength={1} d="M18 100A82 82 0 0 1 182 100" />
          {Array.from({ length: 11 }, (_, i) => { const a = Math.PI * (1 - i / 10); return <line key={i} x1={100 + Math.cos(a) * 66} y1={100 - Math.sin(a) * 66} x2={100 + Math.cos(a) * 61} y2={100 - Math.sin(a) * 61} />; })}
        </svg>
        <strong>{fmt(v)}<i>{p.unit ?? (max === 100 ? '' : ` / ${fmt(max)}`)}</i></strong>
        <span dir="auto">{p.label}</span>{p.note && <small dir="auto">{p.note}</small>}
      </div>
    );
  },
});

const ProgressList = defineComponent({
  name: 'ProgressList',
  description: 'Horizontal bars for shares, progress or rankings. max defaults to the largest value; use 100 for percentages. unit is added after each value',
  props: z.object({ title: z.string().optional(), items: z.array(item), max: z.number().optional(), unit: z.string().optional() }),
  component: ({ props: p }) => {
    const it = arr(p.items), max = num(p.max) || Math.max(1, ...it.map((x) => num(x.value)));
    return (
      <Panel title={p.title}>
        <ul className="wf-bars">{it.map((x, i) => (
          <li key={i} style={vars({ '--k': clamp(num(x.value) / max, 0, 1), '--i': i })}>
            <div><span dir="auto">{x.label}</span><b>{fmt(num(x.value))}{p.unit}</b></div><i />{x.note && <small dir="auto">{x.note}</small>}
          </li>))}</ul>
      </Panel>
    );
  },
});

const Rings = defineComponent({
  name: 'Rings',
  description: 'Up to 4 concentric progress rings, for goals or completion side by side. Values are percentages',
  props: z.object({ title: z.string().optional(), items: z.array(item) }),
  component: ({ props: p }) => {
    const it = arr(p.items).slice(0, 4);
    return (
      <Panel title={p.title} className="wf-rings">
        <div className="wf-split">
          <svg viewBox="0 0 160 160" aria-hidden>{it.map((x, i) => { const r = 70 - i * 17; return (
            <g key={i} style={vars({ '--k': clamp(num(x.value) / 100, 0, 1), '--i': i, color: hue(i) })}><circle className="track" cx="80" cy="80" r={r} /><circle className="fill" cx="80" cy="80" r={r} pathLength={1} /></g>); })}</svg>
          <ul>{it.map((x, i) => <li key={i} style={vars({ '--dot': hue(i) })}><span dir="auto">{x.label}{x.note && <small>{x.note}</small>}</span><b>{fmt(num(x.value))}%</b></li>)}</ul>
        </div>
      </Panel>
    );
  },
});

const Heatmap = defineComponent({
  name: 'Heatmap',
  description: 'A grid of values shaded by size, such as activity by day and hour or a correlation table. values is one array per row',
  props: z.object({ title: z.string().optional(), rows: z.array(z.string()), columns: z.array(z.string()), values: z.array(z.array(z.number())), unit: z.string().optional() }),
  component: ({ props: p }) => {
    const [on, set] = useState<[number, number] | null>(null);
    const cols = arr(p.columns), rows = arr(p.rows), v = arr(p.values), all = v.flatMap((r) => arr(r).map((x) => num(x)));
    const lo = Math.min(...all, 0), hi = Math.max(...all, 1);
    return (
      <Panel title={p.title} aside={<span className="wf-read" dir="auto">{on ? <>{rows[on[0]]} · {cols[on[1]]} <b>{fmt(num(v[on[0]]?.[on[1]]))}{p.unit}</b></> : <><i />{fmt(lo)}{p.unit}<u />{fmt(hi)}{p.unit}</>}</span>}>
        <div className="wf-scroll"><div className="wf-heat" style={vars({ '--n': cols.length })} onPointerLeave={() => set(null)}>
          <span />{cols.map((c, i) => <em key={i} dir="auto">{c}</em>)}
          {rows.flatMap((r, y) => [<em key={`r${y}`} className="row" dir="auto">{r}</em>, ...cols.map((_, x) => {
            const k = (num(v[y]?.[x]) - lo) / (hi - lo || 1);
            return <button type="button" key={`${y}-${x}`} aria-label={`${r}, ${cols[x]}: ${v[y]?.[x]}`} onPointerEnter={() => set([y, x])} onFocus={() => set([y, x])} style={vars({ '--k': k, '--i': x + y })} />;
          })])}
        </div></div>
      </Panel>
    );
  },
});

const Funnel = defineComponent({
  name: 'Funnel',
  description: 'Stages that shrink from one to the next, such as visitors to buyers. Shows how much passes each stage',
  props: z.object({ title: z.string().optional(), stages: z.array(item) }),
  component: ({ props: p }) => {
    const s = arr(p.stages), top = num(s[0]?.value, 1) || 1;
    return (
      <Panel title={p.title}><ol className="wf-funnel">{s.map((x, i) => {
        const k = clamp(num(x.value) / top, 0.04, 1), next = clamp(num(s[i + 1]?.value, num(x.value) * 0.92) / top, 0.04, 1);
        return (
          <li key={i} style={vars({ '--i': i, '--a': k, '--b': next })}>
            <div><span dir="auto">{x.label}</span>{i > 0 && <small>{fmt((num(x.value) / (num(s[i - 1]!.value) || 1)) * 100)}% <T>of the stage before</T></small>}</div>
            <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden><path d={`M${50 - k * 50} 0H${50 + k * 50}L${50 + next * 50} 40H${50 - next * 50}Z`} /></svg>
            <b>{fmt(num(x.value))}</b>
          </li>);
      })}</ol></Panel>
    );
  },
});

/** Splits a rectangle so that every tile stays close to square. */
function squarify(vals: { v: number; i: number }[], x: number, y: number, w: number, h: number): { i: number; x: number; y: number; w: number; h: number }[] {
  const out: { i: number; x: number; y: number; w: number; h: number }[] = [];
  let rest = [...vals].sort((a, b) => b.v - a.v), total = rest.reduce((s, r) => s + r.v, 0);
  while (rest.length && total > 0) {
    const side = Math.min(w, h), area = (w * h) / total;
    let row: typeof rest = [], best = Infinity;
    for (const r of rest) {
      const next = [...row, r], sum = next.reduce((s, q) => s + q.v, 0) * area, d = sum / side;
      const worst = Math.max(...next.map((q) => { const l = (q.v * area) / d; return Math.max(l / d, d / l); }));
      if (worst > best) break;
      best = worst; row = next;
    }
    const sum = row.reduce((s, r) => s + r.v, 0), d = (sum * area) / side;
    let o = 0;
    for (const r of row) {
      const l = (r.v * area) / d;
      out.push(w >= h ? { i: r.i, x, y: y + o, w: d, h: l } : { i: r.i, x: x + o, y, w: l, h: d });
      o += l;
    }
    if (w >= h) { x += d; w -= d; } else { y += d; h -= d; }
    rest = rest.slice(row.length); total -= sum;
  }
  return out;
}
const Treemap = defineComponent({
  name: 'Treemap',
  description: 'Tiles sized by value, for how a whole splits into many parts (5 to 15), such as a budget or market',
  props: z.object({ title: z.string().optional(), items: z.array(item), unit: z.string().optional() }),
  component: ({ props: p }) => {
    const [ref, w] = useWidth<HTMLDivElement>();
    const it = arr(p.items), sum = it.reduce((s, x) => s + Math.max(0, num(x.value)), 0) || 1, h = clamp(w * 0.48, 220, 340);
    return (
      <Panel title={p.title}><div ref={ref} className="wf-tree" style={{ height: h }}>
        {squarify(it.map((x, i) => ({ v: Math.max(0, num(x.value)), i })).filter((x) => x.v > 0), 0, 0, w, h).map((t, n) => {
          const x = it[t.i]!, pc = (num(x.value) / sum) * 100;
          return <div key={t.i} title={`${x.label}: ${fmt(num(x.value))}${p.unit ?? ''} (${fmt(pc)}%)`} style={{ left: t.x, top: t.y, width: t.w, height: t.h, ...vars({ '--h': hue(t.i), '--i': n }) }}>
            <div>{t.w > 62 && t.h > 34 && <span dir="auto">{x.label}</span>}{t.w > 62 && t.h > 58 && <b>{fmt(num(x.value))}{p.unit}</b>}</div></div>;
        })}
      </div></Panel>
    );
  },
});

const Radar = defineComponent({
  name: 'Radar',
  description: 'Compares 1 to 3 things over 3 to 8 qualities scored on one scale',
  props: z.object({ title: z.string().optional(), axes: z.array(z.string()), series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })), max: z.number().optional() }),
  component: ({ props: p }) => {
    const [solo, set] = useState<number | null>(null);
    const ax = arr(p.axes), se = arr(p.series).slice(0, 4), max = num(p.max) || Math.max(1, ...se.flatMap((s) => arr(s.values).map((v) => num(v)))), n = Math.max(3, ax.length);
    const at = (i: number, r: number) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return [160 + Math.cos(a) * r, 128 + Math.sin(a) * r] as const; };
    const poly = (r: (i: number) => number) => Array.from({ length: n }, (_, i) => at(i, r(i)).map((x) => x.toFixed(1)).join(',')).join(' ');
    return (
      <Panel title={p.title} aside={<div className="wf-legend">{se.map((s, i) => <button type="button" key={i} className={solo !== null && solo !== i ? 'off' : ''} onPointerEnter={() => set(i)} onPointerLeave={() => set(null)} onClick={() => set(solo === i ? null : i)} style={vars({ '--dot': hue(i) })}>{s.name}</button>)}</div>}>
        <svg className="wf-radar" viewBox="0 0 320 256" role="img" aria-label={p.title}>
          {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} className="grid" points={poly(() => 92 * k)} />)}
          {ax.map((a, i) => { const [x, y] = at(i, 92), [tx, ty] = at(i, 107); return <g key={i}><line className="grid" x1="160" y1="128" x2={x} y2={y} /><text x={tx} y={ty + 4} textAnchor={Math.abs(tx - 160) < 8 ? 'middle' : tx > 160 ? 'start' : 'end'}>{a}</text></g>; })}
          {se.map((s, i) => <g key={i} className="shape" style={vars({ color: hue(i), '--i': i, opacity: solo !== null && solo !== i ? 0.15 : 1 })}><polygon points={poly((j) => clamp(num(s.values?.[j]) / max, 0, 1) * 92)} />{ax.map((_, j) => { const [x, y] = at(j, clamp(num(s.values?.[j]) / max, 0, 1) * 92); return <circle key={j} cx={x} cy={y} r="2.800"><title>{`${s.name}, ${ax[j]}: ${s.values?.[j]}`}</title></circle>; })}</g>)}
        </svg>
      </Panel>
    );
  },
});

const Waterfall = defineComponent({
  name: 'Waterfall',
  description: 'How a start value becomes an end value through gains and losses, such as profit. steps are signed changes',
  props: z.object({ title: z.string().optional(), start: z.object({ label: z.string(), value: z.number() }), steps: z.array(item), endLabel: z.string().optional(), unit: z.string().optional() }),
  component: ({ props: p }) => {
    const t = useT();
    let run = num(p.start?.value);
    const bars = [{ label: str(p.start?.label), a: 0, b: run, k: 'total' }];
    arr(p.steps).forEach((s) => { const v = num(s.value); bars.push({ label: str(s.label), a: run, b: run + v, k: v >= 0 ? 'up' : 'down' }); run += v; });
    bars.push({ label: p.endLabel || t('Result'), a: 0, b: run, k: 'total' });
    const hi = Math.max(0, ...bars.map((b) => Math.max(b.a, b.b))), lo = Math.min(0, ...bars.map((b) => Math.min(b.a, b.b))), s = hi - lo || 1;
    return (
      <Panel title={p.title}><div className="wf-scroll"><div className="wf-fall" style={vars({ '--n': bars.length, '--min': bars.length > 9 ? '40px' : '62px', '--gap': bars.length > 9 ? '4px' : '8px' })}>{bars.map((b, i) => (
        <div key={i} className={b.k} style={vars({ '--i': i })}>
          <div><i style={{ bottom: `${((Math.min(b.a, b.b) - lo) / s) * 100}%`, height: `${Math.max(1, (Math.abs(b.b - b.a) / s) * 100)}%` }}><b dir="ltr">{b.k === 'up' ? '+' : ''}{fmt(b.k === 'total' ? b.b : b.b - b.a)}{p.unit}</b></i></div>
          <span dir="auto">{b.label}</span>
        </div>))}</div></div></Panel>
    );
  },
});

const Dumbbell = defineComponent({
  name: 'Dumbbell',
  description: 'Before and after, or two groups, for several items: two dots joined by a line',
  props: z.object({ title: z.string().optional(), fromLabel: z.string(), toLabel: z.string(), items: z.array(z.object({ label: z.string(), from: z.number(), to: z.number() })), unit: z.string().optional() }),
  component: ({ props: p }) => {
    const it = arr(p.items), v = it.flatMap((x) => [num(x.from), num(x.to)]), lo = Math.min(...v, 0), hi = Math.max(...v, 1), at = (x: number) => ((x - lo) / (hi - lo || 1)) * 100;
    return (
      <Panel title={p.title} aside={<div className="wf-legend"><span style={vars({ '--dot': 'var(--faint)' })}>{p.fromLabel}</span><span style={vars({ '--dot': 'var(--accent)' })}>{p.toLabel}</span></div>}>
        <ul className="wf-dumb">{it.map((x, i) => { const a = at(num(x.from)), b = at(num(x.to)); return (
          <li key={i} style={vars({ '--a': a, '--b': b, '--i': i, '--l': Math.min(a, b), '--w': Math.abs(b - a) })}>
            <span dir="auto">{x.label}</span><div dir="ltr"><u /><i /><i className="to" /></div><b dir="ltr">{fmt(num(x.from))}{p.unit}<Arrow />{fmt(num(x.to))}{p.unit}</b>
          </li>); })}</ul>
      </Panel>
    );
  },
});
const Arrow = () => <svg className="wf-i" viewBox="0 0 20 20" aria-hidden><path d="M5 10h10M11 6l4 4-4 4" /></svg>;

const Gantt = defineComponent({
  name: 'Gantt',
  description: 'A project plan: tasks as bars over numbered periods. start and end count periods from 1, inclusive. unit names one period ("Week")',
  props: z.object({ title: z.string().optional(), unit: z.string(), tasks: z.array(z.object({ name: z.string(), start: z.number(), end: z.number(), group: z.string().optional(), done: z.number().optional().describe('percent complete') })) }),
  component: ({ props: p }) => {
    const t = arr(p.tasks), n = Math.max(1, ...t.map((x) => num(x.end, 1))), groups = [...new Set(t.map((x) => str(x.group)))];
    return (
      <Panel title={p.title} aside={groups.some(Boolean) && <div className="wf-legend">{groups.filter(Boolean).map((g) => <span key={g} style={vars({ '--dot': hue(groups.indexOf(g)) })}>{g}</span>)}</div>}>
        <div className="wf-scroll"><div className="wf-gantt" style={vars({ '--n': n })}>
          <div className="axis"><span dir="auto">{p.unit}</span><div>{Array.from({ length: n }, (_, i) => <em key={i}>{i + 1}</em>)}</div></div>
          {t.map((x, i) => { const s = clamp(num(x.start, 1), 1, n), e = clamp(num(x.end, s), s, n); return (
            <div key={i} style={vars({ '--i': i })}><span dir="auto">{x.name}</span><div><i title={`${p.unit} ${s} to ${e}`} style={vars({ '--h': hue(groups.indexOf(str(x.group))), '--d': clamp(num(x.done) / 100, 0, 1), marginInlineStart: `${((s - 1) / n) * 100}%`, width: `${((e - s + 1) / n) * 100}%` })}>{x.done != null && <b>{num(x.done)}%</b>}</i></div></div>); })}
        </div></div>
      </Panel>
    );
  },
});

const ScoreCard = defineComponent({
  name: 'ScoreCard',
  description: 'A review verdict: one overall score with the parts behind it, all on the same scale',
  props: z.object({ title: z.string(), score: z.number(), max: z.number(), verdict: z.string(), parts: z.array(item) }),
  component: ({ props: p }) => {
    const max = num(p.max, 10) || 10, v = useCount(num(p.score));
    return (
      <Panel className="wf-score"><div className="wf-split">
        <div className="big"><svg viewBox="0 0 120 120" aria-hidden style={vars({ '--k': clamp(num(p.score) / max, 0, 1) })}><circle className="track" cx="60" cy="60" r="52" /><circle className="fill" cx="60" cy="60" r="52" pathLength={1} /></svg><strong>{fmt(v)}<i>/{fmt(max)}</i></strong></div>
        <div><h4 dir="auto">{p.title}</h4><p dir="auto">{p.verdict}</p><ul>{arr(p.parts).map((x, i) => <li key={i} style={vars({ '--k': clamp(num(x.value) / max, 0, 1), '--i': i })}><span dir="auto">{x.label}</span><i /><b>{fmt(num(x.value))}</b></li>)}</ul></div>
      </div></Panel>
    );
  },
});

const MonthCalendar = defineComponent({
  name: 'MonthCalendar',
  description: 'One month with marked days. month is "YYYY-MM", each event has a day number and a short title',
  props: z.object({ month: z.string(), events: z.array(z.object({ day: z.number(), title: z.string(), tone })) }),
  component: ({ props: p }) => {
    const [y, m] = str(p.month).split('-').map(Number), ev = arr(p.events), first = new Date(y || 2027, (m || 1) - 1, 1), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = (first.getDay() + 6) % 7;
    const [sel, set] = useState<number | null>(null), fa = useContext(Rtl);
    const day = sel ?? ev[0]?.day, now = new Date(), today = now.getFullYear() === first.getFullYear() && now.getMonth() === first.getMonth() ? now.getDate() : 0;
    return (
      <Panel title={first.toLocaleDateString(fa ? 'fa-IR-u-ca-gregory-nu-latn' : 'en', { month: 'long', year: 'numeric' })} className="wf-month"><div className="wf-split">
        <div className="grid">{(fa ? ['د', 'س', 'چ', 'پ', 'ج', 'ش', 'ی'] : ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']).map((d) => <em key={d}>{d}</em>)}{Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
          {Array.from({ length: days }, (_, i) => { const e = ev.filter((x) => num(x.day) === i + 1); return <button type="button" key={i} className={`${e.length ? 'has' : ''}${day === i + 1 ? ' on' : ''}${today === i + 1 ? ' today' : ''}`} disabled={!e.length} onClick={() => set(i + 1)}>{i + 1}<i>{e.slice(0, 3).map((x, j) => <u key={j} style={{ background: x.tone ? toneColor(x.tone) : 'var(--accent)' }} />)}</i></button>; })}</div>
        <ul>{ev.map((x, i) => <li key={i} className={day === num(x.day) ? 'on' : ''}><button type="button" onClick={() => set(num(x.day))}><b>{x.day}</b><span dir="auto">{x.title}</span></button></li>)}</ul>
      </div></Panel>
    );
  },
});

export const dataComponents = [Metric, Gauge, ProgressList, Rings, Heatmap, Funnel, Treemap, Radar, Waterfall, Dumbbell, Gantt, ScoreCard, MonthCalendar];
