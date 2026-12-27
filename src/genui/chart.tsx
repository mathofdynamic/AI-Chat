import { library as base } from '@openuidev/intelligent-ui-library';
import { defineComponent } from '@openuidev/react-lang';
import { useState, type FC } from 'react';
import { arr, hue, num, str, useWidth, vars } from './kit';

/** OpenUI's Chart with this app's drawing for bars, lines and areas. Its schema stays the same; round and scatter charts are still drawn by OpenUI. */
const original = (base.components as any).Chart;
const nice = (max: number) => { const p = 10 ** Math.floor(Math.log10(max || 1)), m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const value = (x: unknown) => (typeof x === 'string' ? num(x.replace(/[^\d.eE+-]/g, ''), NaN) : num(x, NaN));

function Plot({ props: p }: { props: any }) {
  const [ref, w] = useWidth<HTMLDivElement>(), [at, set] = useState<number | null>(null);
  const rows = arr<any>(p.data).filter((r) => r && typeof r === 'object'), keys = Object.keys(rows[0] ?? {});
  const x = p.x || keys.find((k) => typeof rows[0][k] === 'string') || keys[0];
  const series = (p.series?.length ? p.series : keys.filter((k) => k !== x && rows.some((r) => typeof r[k] === 'number'))) as string[];
  if (!rows.length || !x || !series.length) return <div ref={ref} />;
  const stacked = !!p.stacked && p.type !== 'line', v = (r: any, k: string) => { const n = value(r[k]); return Number.isFinite(n) ? n : 0; };
  const tops = rows.map((r) => (stacked ? series.reduce((s, k) => s + Math.max(0, v(r, k)), 0) : Math.max(...series.map((k) => v(r, k))))), lows = rows.map((r) => Math.min(0, ...series.map((k) => v(r, k))));
  const step = nice(Math.max((Math.max(...tops, 0) - Math.min(...lows, 0)) / 4, 1e-9)), hi = Math.max(step, Math.ceil(Math.max(...tops) / step) * step), lo = Math.floor(Math.min(...lows) / step) * step;
  const compact = Math.max(Math.abs(hi), Math.abs(lo)) >= 10000, axis = (n: number) => new Intl.NumberFormat('en', { notation: compact ? 'compact' : 'standard', maximumFractionDigits: 2 }).format(n), full = (n: number) => new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(n);
  const h = Math.min(420, Math.max(150, num(p.height, 230))), ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const left = Math.max(...ticks.map((t) => axis(t).length)) * 7.2 + 12, right = 8, top = 12, bottom = 30, iw = Math.max(40, w - left - right), ih = h - top - bottom, slot = iw / rows.length, y = (n: number) => top + ih - ((n - lo) / (hi - lo)) * ih, cx = (i: number) => left + slot * (i + 0.5);
  const every = Math.max(1, Math.ceil((Math.max(...rows.map((r) => str(r[x]).length)) * 7 + 10) / slot)), bar = p.type === 'bar', group = Math.min(slot * 0.72, 92 * (stacked ? 1 : series.length)), bw = stacked ? group : (group - 2 * (series.length - 1)) / series.length;
  const scene = `${p.type}|${series.join()}|${rows.map((r) => str(r[x])).join()}`;
  const tip = at === null ? null : rows[at];
  return (
    <div ref={ref} className="wf-chart" dir="ltr" onPointerLeave={() => set(null)}>
      {series.length > 1 && <div className="wf-legend">{series.map((k, i) => <span key={k} style={vars({ '--dot': hue(i) })}>{k}</span>)}</div>}
      <svg width={w} height={h} role="img" aria-label={`${series.join(', ')} by ${x}`} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); set(Math.min(rows.length - 1, Math.max(0, Math.floor((e.clientX - r.left - left) / slot)))); }}>
        <g key={scene}>
        {ticks.map((t) => <g key={t} className="tick"><line className={t === 0 ? 'zero' : 'rule'} x1={left} x2={w - right} y1={y(t)} y2={y(t)} /><text x={left - 9} y={y(t) + 4} textAnchor="end">{axis(t)}</text></g>)}
        {rows.map((r, i) => i % every === 0 && <text key={i} x={cx(i)} y={h - 9} textAnchor="middle" className={at === i ? 'on' : ''}>{str(r[x]).slice(0, 18)}</text>)}
        {at !== null && (bar ? <rect className="band" x={left + slot * at} y={top} width={slot} height={ih} rx={6} /> : <line className="cross" x1={cx(at)} x2={cx(at)} y1={top} y2={top + ih} />)}
        {bar ? rows.map((r, i) => { let sum = 0; return series.map((k, j) => { const n = v(r, k), a = stacked ? sum : 0, b = a + n; sum = b; const y1 = Math.min(y(a), y(b)), bh = Math.max(1, Math.abs(y(a) - y(b)) - (stacked && j ? 2 : 0)); return <rect key={k} className="bar" style={vars({ '--h': hue(j), '--i': i, transformOrigin: `0 ${y(0)}px`, x: `${cx(i) - group / 2 + (stacked ? 0 : j * (bw + 2))}px`, y: `${y1}px`, width: `${bw}px`, height: `${bh}px` })} rx={Math.min(4, bw / 3)} />; }); })
          : series.map((k, j) => { const pts = rows.map((r, i) => { const below = stacked ? series.slice(0, j).reduce((s, q) => s + v(r, q), 0) : 0; return [cx(i), y(below + v(r, k)), y(below)] as const; }), d = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a} ${b}`).join(''); return (
            <g key={k} style={vars({ '--h': hue(j) })}>{p.type === 'area' && <path className="fill" d={`${d}${[...pts].reverse().map(([a, , c]) => `L${a} ${c}`).join('')}Z`} />}<path className="stroke" pathLength={1} d={d} />{(rows.length < 14 || at !== null) && pts.map(([a, b], i) => (rows.length < 14 || at === i) && <circle key={i} cx={a} cy={b} r={at === i ? 5 : 3.2} />)}</g>); })}
        </g>
      </svg>
      {tip && <div className="tip-card glass" style={{ left: Math.min(w - 74, Math.max(74, cx(at!))) }}><b dir="auto">{str(tip[x])}</b>{series.map((k, i) => <span key={k} style={vars({ '--dot': hue(i) })}><i dir="auto">{k}</i>{Number.isFinite(value(tip[k])) ? full(value(tip[k])) : '–'}</span>)}</div>}
    </div>
  );
}
export const Chart = defineComponent({
  name: 'Chart', props: original.props, description: original.description,
  component: ((c: any) => { const Old = original.component as FC<any>; return ['bar', 'line', 'area'].includes(c.props.type) ? <Plot props={c.props} /> : <Old {...c} />; }) as any,
});
