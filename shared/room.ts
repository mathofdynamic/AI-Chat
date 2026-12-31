/** How much a chat holds, and when its older part is summarised. Used by the server and the browser. */
import type { ChatMessage, Settings } from './types';

/** The summary that stands for everything up to and including the message that carries it. Nothing is deleted. */
export interface Shortened { text: string; at: number; /** Messages it stands for. */ count: number; /** Tokens sent before and after. */ before: number; after: number; auto: boolean; /** What the user asked to keep. */ keep?: string }
export interface Room {
  used: number;
  /** What the model can hold at most. */
  window: number;
  /** Where the older part is summarised by itself, or the window when that is off. */
  limit: number;
  app: number; files: number; talk: number;
  /** Whether there is an older part that could be summarised now. */
  can: boolean;
  busy: boolean;
}
export const LIMITS: Record<Settings['compactAt'], number> = { early: 100_000, normal: 200_000, late: Infinity };
/** Part of the window stays free for the answer itself. */
export const limitOf = (s: Pick<Settings, 'compact' | 'compactAt'>, window: number) => (s.compact ? Math.round(Math.min(LIMITS[s.compactAt], window * 0.8)) : window);

/**
 * A quick estimate. Measured with Claude: about 0.3 tokens for a character of English, 0.37 for code and 0.7 for Persian.
 * What a model reports after an answer replaces it wherever possible.
 */
export function tokens(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); n += c === 32 || (c > 64 && c < 91) || (c > 96 && c < 123) ? 0.285 : c < 128 ? 0.5 : c < 0x370 ? 0.5 : c < 0x2000 ? 0.79 : 1.1; }
  return Math.ceil(n);
}
/** The message whose summary is in effect on this path: the last one. */
export const summaryAt = (path: ChatMessage[]) => path.findLastIndex((m) => !!m.metadata.compact);

/** "/compact" on its own, or with what should be kept. */
export function compactCommand(text: string): { keep: string } | null {
  const m = text.trim().match(/^\/(?:compact|summari[sz]e|خلاصه)(?:\s+([\s\S]+))?$/i);
  return m ? { keep: (m[1] ?? '').trim() } : null;
}
/** What is left of a suggested message once the user has typed its beginning. */
export function restOf(ghost: string, typed: string): string {
  const flat = (s: string) => s.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  return typed.length < ghost.length && flat(ghost).startsWith(flat(typed)) ? ghost.slice(typed.length) : '';
}
