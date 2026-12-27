import { useApp } from '../lib/store';
import type { Settings } from '../../shared/types';

export type Mood = 'thinking' | 'searching' | 'writing';

/** Shows what the AI is doing. Each activity has its own movement, in the style picked in Appearance. */
export function Thinker({ mood, size = 20, look }: { mood: Mood; size?: number; look?: Settings['thinker'] }) {
  const chosen = useApp((s) => s.settings.thinker), kind = look ?? chosen;
  if (kind === 'text') return null;
  return (
    <span className={`thinker ${kind} does-${mood}`} style={{ '--s': `${size}px` } as any} aria-hidden>
      {kind === 'grid' ? Array.from({ length: 9 }, (_, i) => <i key={i} style={{ '--x': i % 3, '--y': Math.floor(i / 3) } as any} />) : kind === 'bars' ? [0, 1, 2, 3].map((i) => <i key={i} style={{ '--x': i } as any} />) : <><i /><i /><i /></>}
    </span>
  );
}
/** The app's mark. It stays still. */
export const Mark = ({ size = 24 }: { size?: number }) => (
  <svg className="app-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="9" /><path d="M6 11c5 0 5 10 10 10s5-10 10-10" /><path d="M6 21c5 0 5-10 10-10M18.500 13.200C20.300 16 21.400 21 26 21" opacity=".55" /></svg>
);

const BLOCKS = [[8, 10, 84, 9], [8, 27, 40, 34], [54, 27, 38, 9], [54, 40, 38, 9], [54, 53, 24, 8], [8, 69, 26, 20], [37, 69, 26, 20], [66, 69, 26, 20]] as const;
/** Code turning into an interface: real lines arrive on one side, and the parts light up on the other as the work gets further. */
export function Assembling({ code, starting, fill, fa }: { code: string; starting: boolean; fill?: boolean; fa?: boolean }) {
  const lines = code ? code.split('\n') : [], done = starting ? 1 : 1 - Math.exp(-lines.length / 70), lit = done * BLOCKS.length;
  return (
    <div className={`assembling${starting ? ' starting' : ''}${fill ? ' fill' : ''}`} role="status">
      <div className="as-stage">
        <pre dir="ltr" aria-hidden>{lines.slice(-11).map((l, i) => <div key={lines.length - 11 + i}>{l || ' '}</div>)}</pre>
        <svg viewBox="0 0 100 98" preserveAspectRatio="xMidYMid meet" aria-hidden>{BLOCKS.map(([x, y, w, h], i) => <g key={i} className={i < lit - 1 ? 'on' : i < lit ? 'now' : ''} style={{ '--i': i } as any}><rect x={x} y={y} width={w} height={h} rx="3" pathLength={1} /></g>)}</svg>
        <i className="as-beam" />
      </div>
      <footer><Thinker mood={starting ? 'thinking' : 'writing'} size={16} /><span className="shimmer">{fa ? (starting ? 'در حال راه‌اندازی' : 'در حال نوشتن کد') : starting ? 'Starting it up' : 'Writing the code'}</span>{lines.length > 0 && <em>{lines.length} {fa ? 'خط' : 'lines'}</em>}</footer>
    </div>
  );
}
