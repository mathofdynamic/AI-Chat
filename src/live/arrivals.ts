import type { VoicePack } from '../../shared/types';

/**
 * How much of the speech files has reached this browser. The files are on this app's server already, but the voices run
 * in the browser, so each browser fetches them once. Kept for the page, not for one conversation: ending and starting
 * again in the middle goes on where it was.
 */
interface One { got: number; coming: boolean }
const files = new Map<string, One>(), subs = new Set<() => void>();
const keyOf = (pack: string, version: string, file: string) => `${pack}/${version}/${file}`;
let turn = 0, queued = false;
/** At most one update per frame: a fast line brings thousands of pieces. */
const tell = () => { turn++; if (queued) return; queued = true; setTimeout(() => { queued = false; subs.forEach((f) => f()); }, 60); };
export const onArrival = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const arrivalTurn = () => turn;
/** `coming` is true while the file travels over the network, and false once it is here or was here all along. */
export function arrived(pack: Pick<VoicePack, 'id' | 'version'>, file: string, got: number, coming: boolean) { files.set(keyOf(pack.id, pack.version, file), { got, coming }); tell(); }
export interface Arrival { got: number; size: number; share: number; coming: boolean }
/** One sum for everything a conversation needs. */
export function arrival(packs: Pick<VoicePack, 'id' | 'version' | 'size' | 'files'>[]): Arrival {
  let got = 0, size = 0, coming = false;
  for (const p of packs) { size += p.size; for (const f of p.files) { const x = files.get(keyOf(p.id, p.version, f)); got += x?.got ?? 0; coming ||= !!x?.coming; } }
  got = Math.min(got, size);
  return { got, size, share: size ? got / size : 0, coming };
}
