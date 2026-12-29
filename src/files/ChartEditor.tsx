import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { chartOf, isRtlText, type ChartSpec } from '../../shared/files';
import { Btn, Modal, Segmented } from '../ui/base';
import { Chart, PAGE_LOOK } from './Chart';

export const CHART_TYPES: { id: ChartSpec['type']; label: string }[] = [{ id: 'column', label: 'Columns' }, { id: 'bar', label: 'Bars' }, { id: 'stacked', label: 'Stacked' }, { id: 'line', label: 'Line' }, { id: 'area', label: 'Area' }, { id: 'pie', label: 'Pie' }, { id: 'donut', label: 'Ring' }];
/** The numbers behind a chart, in a small table beside the live result. */
export function ChartEditor({ open, spec, onClose, onSave }: { open: boolean; spec: ChartSpec; onClose: () => void; onSave: (s: ChartSpec) => void }) {
  const [d, set] = useState(spec);
  useEffect(() => { if (open) set(spec); }, [open]);
  const cell = (s: number, i: number, v: string) => set({ ...d, series: d.series.map((x, k) => (k === s ? { ...x, values: d.labels.map((_, j) => (j === i ? (v as any) : x.values[j] ?? 0)) } : x)) }), shown = chartOf(d) ?? spec;
  return <Modal open={open} onClose={onClose} title="Chart data" wide>{open && <form className="form chart-form" onSubmit={(e) => { e.preventDefault(); onSave(shown); onClose(); }}>
    <Segmented label="Kind of chart" value={d.type} options={CHART_TYPES} onChange={(type) => set({ ...d, type })} />
    <div className="cf-view"><Chart spec={shown} w={760} h={250} look={{ ...PAGE_LOOK, ink: 'var(--ink)', muted: 'var(--muted)', line: 'var(--line)', bg: 'var(--panel)' }} rtl={isRtlText([d.title ?? '', ...d.labels].join(' '))} /></div>
    <div className="cf-row"><label><span>Title</span><input dir="auto" value={d.title ?? ''} onChange={(e) => set({ ...d, title: e.target.value })} /></label><label><span>Unit</span><input value={d.unit ?? ''} placeholder="$ or %" onChange={(e) => set({ ...d, unit: e.target.value })} /></label></div>
    <div className="cf-table"><table><thead><tr><th />{d.series.map((s, k) => <th key={k}><input aria-label={`Name of series ${k + 1}`} dir="auto" value={s.name} placeholder={`Series ${k + 1}`} onChange={(e) => set({ ...d, series: d.series.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} />{d.series.length > 1 && <button type="button" aria-label={`Delete series ${k + 1}`} onClick={() => set({ ...d, series: d.series.filter((_, j) => j !== k) })}><Trash2 /></button>}</th>)}<th><button type="button" onClick={() => set({ ...d, series: [...d.series, { name: '', values: d.labels.map(() => 0) }] })}><Plus />Series</button></th></tr></thead>
      <tbody>{d.labels.map((l, i) => <tr key={i}><th><input aria-label={`Label ${i + 1}`} dir="auto" value={l} onChange={(e) => set({ ...d, labels: d.labels.map((x, j) => (j === i ? e.target.value : x)) })} /></th>{d.series.map((s, k) => <td key={k}><input aria-label={`${l}, ${s.name || `series ${k + 1}`}`} inputMode="decimal" dir="ltr" value={String(s.values[i] ?? 0)} onChange={(e) => cell(k, i, e.target.value)} /></td>)}<td><button type="button" aria-label={`Delete ${l || 'row'}`} disabled={d.labels.length < 2} onClick={() => set({ ...d, labels: d.labels.filter((_, j) => j !== i), series: d.series.map((s) => ({ ...s, values: s.values.filter((_, j) => j !== i) })) })}><Trash2 /></button></td></tr>)}</tbody></table>
      <button type="button" className="cf-add" onClick={() => set({ ...d, labels: [...d.labels, ''], series: d.series.map((s) => ({ ...s, values: [...s.values, 0] })) })}><Plus />Row</button></div>
    <footer><Btn onClick={onClose}>Cancel</Btn><Btn kind="main" type="submit">Save</Btn></footer></form>}</Modal>;
}
