/** Types and defaults used by both the server and the browser. */
import type { FileComment, FileKind, FileMeta } from './files';

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ProviderId = 'claude' | 'codex' | (string & {});

export interface ModelInfo {
  /** "claude:claude-opus-5-6" */
  id: string;
  provider: ProviderId;
  providerName: string;
  name: string;
  hint: string;
  efforts: Effort[];
  defaultEffort?: Effort;
  search: boolean;
  images: boolean;
}

export interface Connection {
  id: string;
  name: string;
  kind: 'subscription' | 'endpoint';
  state: 'ready' | 'signed-out' | 'expired' | 'missing' | 'unknown';
  detail: string;
  account?: string;
  models: number;
}

export interface Project {
  id: string; name: string; icon: string; color: string; description: string; instructions: string;
  created: number; updated: number; threads: number;
}
export interface ProjectFile { id: string; name: string; size: number; created: number }

export interface Thread {
  id: string; title: string; titleSource: 'none' | 'auto' | 'user'; projectId: string | null;
  pinned: boolean; archived: boolean; temporary: boolean; model: string; leaf: string | null; created: number; updated: number;
}

export interface MessageMeta {
  model?: string;
  modelName?: string;
  effort?: Effort;
  style?: string;
  startedAt?: number;
  firstTokenAt?: number;
  finishedAt?: number;
  reasoningMs?: number;
  input?: number;
  output?: number;
  status?: 'streaming' | 'done' | 'stopped' | 'error';
  error?: string;
  errorKind?: 'auth' | 'limit' | 'other';
  followups?: string[];
  /** Assistant messages that came from the same "compare" send share a group. */
  compare?: string;
  /** Saved interactive state for each UI block, by block index. */
  ui?: Record<string, Record<string, unknown>>;
  search?: boolean;
  /** Files made or changed by this answer, by block index. */
  files?: Record<string, FileNote>;
  /** What the user did with a suggested file, by block index. */
  suggest?: Record<string, 'yes' | 'no'>;
  /** The kind of file the user asked for with a button. */
  make?: FileKind;
}
export interface FileNote { id: string; title: string; kind: FileKind; count?: number; skipped?: number; /** The version to go back to. */ before?: string; failed?: string }

export interface ChatMessage {
  id: string; threadId: string; parentId: string | null; role: 'user' | 'assistant';
  parts: any[]; metadata: MessageMeta; created: number;
}

/** A file in a message: `url` points at an upload on this server. */
export interface FilePart { type: 'file'; filename: string; mediaType: string; url: string; size: number }
export interface SearchHit { threadId: string; messageId: string; title: string; snippet: string; updated: number }
export interface MemoryItem { id: string; text: string; created: number }
export interface SavedPrompt { id: string; title: string; body: string; created: number }
export interface Style { id: string; name: string; description: string; instructions: string; created?: number }
export interface CustomComponent { id: string; name: string; description: string; code: string; props: string; enabled: boolean; created: number }

export interface SendRequest {
  threadId?: string;
  projectId?: string | null;
  temporary?: boolean;
  /** Parent for the new user message. null starts a new root. */
  parentId: string | null;
  /** Omit when re-answering an existing user message (parentId is that message). */
  text?: string;
  /** The message as written: text and files in the order the user placed them. Used instead of `text`. */
  content?: any[];
  /** Quoted text or interface values sent along with the message. */
  extraParts?: any[];
  models: string[];
  effort?: Effort;
  search: boolean;
  style: string;
  ui: UiLevel;
  make?: FileKind;
}
export type UiLevel = 'off' | 'auto' | 'rich';

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  accent: string;
  font: 'geist' | 'inter' | 'newsreader' | 'system';
  textSize: number;
  width: 'narrow' | 'normal' | 'wide';
  density: 'comfortable' | 'compact';
  bubbles: 'soft' | 'accent' | 'plain';
  background: 'threads' | 'dots' | 'none';
  /** The example cards under the message box of a new chat. */
  starters: boolean;
  motion: 'full' | 'reduced';
  /** What shows while the AI works. */
  thinker: 'grid' | 'orb' | 'bars' | 'text';
  sendKey: 'enter' | 'mod-enter';
  direction: 'auto' | 'ltr' | 'rtl';
  reasoning: 'auto' | 'open' | 'closed';
  showMeta: boolean;
  followups: boolean;
  autoTitle: boolean;
  defaultModel: string;
  effort: Effort;
  search: boolean;
  style: string;
  ui: UiLevel;
  /** Documents, spreadsheets and presentations: made when needed, only after asking, or never. */
  files: 'auto' | 'ask' | 'off';
  customReact: boolean;
  disabledComponents: string[];
  name: string;
  about: string;
  instructions: string;
  memory: boolean;
  /** Models hidden from the picker. */
  hiddenModels: string[];
  favourites: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', accent: '#2563ff', font: 'geist', textSize: 16, width: 'normal', density: 'comfortable', bubbles: 'soft',
  background: 'threads', starters: true, motion: 'full', thinker: 'grid', sendKey: 'enter', direction: 'auto', reasoning: 'auto', showMeta: true, followups: true,
  autoTitle: true, defaultModel: 'claude:claude-opus-5-6', effort: 'medium', search: false, style: 'normal', ui: 'auto', files: 'auto', customReact: true,
  disabledComponents: [], name: '', about: '', instructions: '', memory: true, hiddenModels: [], favourites: [],
};

export const BUILTIN_STYLES: Style[] = [
  { id: 'normal', name: 'Normal', description: 'Balanced and natural', instructions: '' },
  { id: 'concise', name: 'Concise', description: 'Short answers, no padding', instructions: 'Be brief. Lead with the answer. Leave out preambles, recaps and caveats that do not change what the user should do.' },
  { id: 'teacher', name: 'Teacher', description: 'Builds understanding step by step', instructions: 'Teach. Start from what the user already knows, build one idea at a time, use a concrete example for each idea, and check understanding at the end with one short question or a small interactive exercise.' },
  { id: 'formal', name: 'Formal', description: 'Polished, for work', instructions: 'Write in a polished professional register: precise, complete sentences, no slang, no jokes.' },
  { id: 'critic', name: 'Critic', description: 'Pushes back on weak ideas', instructions: 'Act as a sharp, fair critic. Say plainly what is weak, wrong or missing before what is good, back each point with a reason, and propose the strongest alternative. Never flatter.' },
  { id: 'playful', name: 'Playful', description: 'Warm, light, a little funny', instructions: 'Be warm, vivid and lightly funny, while staying correct and useful. No forced jokes in serious or sad topics.' },
];

/** One event on the app-wide channel (titles, thread list changes). */
export type AppEvent =
  | { type: 'thread'; thread: Thread }
  | { type: 'thread-removed'; id: string }
  | { type: 'message'; message: ChatMessage }
  | { type: 'file'; file: FileMeta }
  | { type: 'file-removed'; id: string }
  | { type: 'file-changed'; id: string; units: string[] }
  | { type: 'comments'; fileId: string; comments: FileComment[] };
