/** Types and defaults used by both the server and the browser. */
import type { ActionNote } from './control';
import type { FileComment, FileKind, FileMeta } from './files';
import type { Schedule } from './schedule';
import type { Shortened } from './room';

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
  /** How many tokens it can hold, when known. */
  window?: number;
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
  errorKind?: 'auth' | 'limit' | 'full' | 'other';
  followups?: string[];
  /** The message the user will most likely send next. */
  next?: string;
  /** The next message was guessed already, even if nothing fitted. */
  guessed?: boolean;
  /** Tokens the model read for this answer. Only known when it used no tools. */
  size?: number;
  /** A summary that stands for everything up to and including this message. */
  compact?: Shortened;
  /** The older part had to be summarised before this answer: still going on, or finished. */
  room?: 'now' | 'done';
  /** Assistant messages that came from the same "compare" send share a group. */
  compare?: string;
  /** Saved interactive state for each UI block, by block index. */
  ui?: Record<string, Record<string, unknown>>;
  search?: boolean;
  /** Files made or changed by this answer, by block index. */
  files?: Record<string, FileNote>;
  /** What the user did with a suggested file, by block index. */
  suggest?: Record<string, 'yes' | 'no'>;
  /** What this answer saved to memory, changed or forgot. */
  memory?: MemoryNote[];
  /** The kind of file the user asked for with a button. */
  make?: FileKind;
  /** What this answer does or wants to do in the app, in the order it was written. */
  app?: ActionNote[];
  /** The results went back to the assistant, so it is not asked to go on twice. */
  app_done?: boolean;
  /** The human message that all of this started with. Limits how far chats may go on by themselves. */
  root?: string;
  /** How the interface level was set, so an answer can go on in the same way. */
  ui_level?: UiLevel;
  /** Spoken in Live. */
  live?: boolean;
  /** The part the user heard before they interrupted. */
  heard?: string;
  /** A scheduled task found nothing worth telling, so no notification went out. */
  quiet?: boolean;
}
export interface FileNote { id: string; title: string; kind: FileKind; count?: number; skipped?: number; /** The version to go back to. */ before?: string; failed?: string }

export interface ChatMessage {
  id: string; threadId: string; parentId: string | null; role: 'user' | 'assistant';
  parts: any[]; metadata: MessageMeta; created: number;
}

/** A file in a message: `url` points at an upload on this server. */
export interface FilePart { type: 'file'; filename: string; mediaType: string; url: string; size: number }
export interface SearchHit { threadId: string; messageId: string; title: string; snippet: string; updated: number }
export interface MemoryItem { id: string; text: string; created: number; updated?: number | null; /** Written by the user, or learned in a chat. */ source: 'you' | 'chat'; threadId?: string | null; /** Its group on the memory page. Empty until it is sorted. */ kind?: MemoryKind | null; /** Set when only the chats of one project use it. */ projectId?: string | null }
/** The groups of the memory page: who someone is, what they work on, and how they like things. */
export const MEMORY_KINDS = { you: 'About you', work: 'Work and goals', taste: 'Preferences' } as const;
export type MemoryKind = keyof typeof MEMORY_KINDS;
/** One thing an answer changed in memory. */
export interface MemoryNote { did: 'saved' | 'changed' | 'forgot'; id: string; text: string; before?: string; undone?: boolean; kind?: MemoryKind | null; projectId?: string | null }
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
  /** The answer is spoken aloud by the avatar. */
  live?: boolean;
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
  /** The most likely next message, faint in the message box. Tab takes it. */
  predict: boolean;
  /** Parts of a draft that could be clearer glow, and a click replaces them. */
  smart: boolean;
  /** The end of the sentence appears while writing. Tab takes it. */
  complete: boolean;
  /** Whether the older part of a long chat is summarised by itself, and from what size on. */
  compact: boolean;
  compactAt: 'early' | 'normal' | 'late';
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
  /** Whether the assistant may save lasting facts without being asked. */
  memoryAuto: boolean;
  /** Models hidden from the picker. */
  hiddenModels: string[];
  favourites: string[];
  /** Whether the assistant may operate the app. Every change still needs the user's approval. */
  control: 'ask' | 'off';
  /** Whether chats may ask each other. */
  talk: boolean;
  talkLimit: number;
  /** The language of the microphone button in the message box. */
  dictateLang: 'fa' | 'en';
  liveLang: 'fa' | 'en';
  liveModel: string;
  voiceFa: string;
  voiceEn: string;
  voiceSpeed: number;
  livePause: 'quick' | 'normal' | 'patient';
  liveInterrupt: boolean;
  avatar: string;
  avatarMood: string;
  avatarFeel: number;
  avatarHue: number;
  /** The avatar takes on the accent colour of the app. */
  avatarTint: boolean;
  /** A notification when a long answer is ready and no window is open. */
  notifyAnswers: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', accent: '#2563ff', font: 'geist', textSize: 16, width: 'normal', density: 'comfortable', bubbles: 'soft',
  background: 'threads', starters: true, motion: 'full', thinker: 'grid', sendKey: 'enter', direction: 'auto', reasoning: 'auto', showMeta: true, followups: true, predict: true, smart: true, complete: true, compact: true, compactAt: 'normal',
  autoTitle: true, defaultModel: 'claude:claude-opus-5-6', effort: 'medium', search: false, style: 'normal', ui: 'auto', files: 'auto', customReact: true,
  disabledComponents: [], name: '', about: '', instructions: '', memory: true, memoryAuto: true, hiddenModels: [], favourites: [],
  control: 'ask', talk: true, talkLimit: 12, dictateLang: 'fa', liveLang: 'fa', liveModel: '', voiceFa: 'mana', voiceEn: 'tilly', voiceSpeed: 1, livePause: 'normal', liveInterrupt: true,
  avatar: 'visitor', avatarMood: 'warm', avatarFeel: 1, avatarHue: 0, avatarTint: false, notifyAnswers: true,
};

export const BUILTIN_STYLES: Style[] = [
  { id: 'normal', name: 'Normal', description: 'Balanced and natural', instructions: '' },
  { id: 'concise', name: 'Concise', description: 'Short answers, no padding', instructions: 'Be brief. Lead with the answer. Leave out preambles, recaps and caveats that do not change what the user should do.' },
  { id: 'teacher', name: 'Teacher', description: 'Builds understanding step by step', instructions: 'Teach. Start from what the user already knows, build one idea at a time, use a concrete example for each idea, and check understanding at the end with one short question or a small interactive exercise.' },
  { id: 'formal', name: 'Formal', description: 'Polished, for work', instructions: 'Write in a polished professional register: precise, complete sentences, no slang, no jokes.' },
  { id: 'critic', name: 'Critic', description: 'Pushes back on weak ideas', instructions: 'Act as a sharp, fair critic. Say plainly what is weak, wrong or missing before what is good, back each point with a reason, and propose the strongest alternative. Never flatter.' },
  { id: 'playful', name: 'Playful', description: 'Warm, light, a little funny', instructions: 'Be warm, vivid and lightly funny, while staying correct and useful. No forced jokes in serious or sad topics.' },
];

/** One download Live needs. */
export interface VoicePack { id: 'stt' | 'fa' | 'en'; size: number; got: number; state: 'none' | 'loading' | 'ready' | 'failed'; error?: string; /** The makers ask everyone to accept their terms first. */ gated?: string; version: string; files: string[] }

/** What a tool may do on its own: run at once, wait for approval, or not be used. */
export type ToolRule = 'auto' | 'ask' | 'off';
export interface ToolInfo { name: string; title: string; description: string; /** The service says it only reads. */ reads: boolean; danger: boolean; rule: ToolRule; /** Chosen by the user, not by default. */ chosen: boolean }
/** A connected MCP server, without its secrets. */
export interface ToolServer {
  id: string; name: string; kind: 'http' | 'program'; url?: string; command?: string; headers: string[]; env: string[]; clientId?: string; on: boolean;
  state: 'ready' | 'connecting' | 'signin' | 'failed' | 'off'; error?: string; signedIn: boolean; tools: ToolInfo[];
}
/** A key for another program that uses this app over MCP. */
export interface AccessKey { id: string; name: string; level: 'read' | 'full'; created: number; last: number | null }
/** Something the user should see, kept until they have. */
export interface Notice { id: string; title: string; body: string; path: string; bad: boolean; created: number }
export interface PushDevice { id: string; name: string; created: number; endpoint: string }

/** One event on the app-wide channel (titles, thread list changes). */
export type AppEvent =
  | { type: 'thread'; thread: Thread }
  | { type: 'thread-removed'; id: string }
  /** The older part of a chat is being summarised, or no longer. */
  | { type: 'compacting'; threadId: string; on: boolean }
  | { type: 'message'; message: ChatMessage }
  | { type: 'memories'; memories: MemoryItem[] }
  /** Something the assistant changed after approval: the parts of the app's state that are new. */
  | { type: 'changed'; state: Partial<{ settings: Settings; projects: Project[]; prompts: SavedPrompt[]; styles: Style[]; components: CustomComponent[] }> }
  | { type: 'voice'; packs: VoicePack[] }
  | { type: 'schedules'; schedules: Schedule[] }
  | { type: 'tools'; servers: ToolServer[] }
  | { type: 'notices'; notices: Notice[] }
  | { type: 'file'; file: FileMeta }
  | { type: 'file-removed'; id: string }
  | { type: 'file-changed'; id: string; units: string[] }
  | { type: 'comments'; fileId: string; comments: FileComment[] };
