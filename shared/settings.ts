/** Where every setting lives. The settings pages, their search and Ctrl K all read this one list. */
import { SPECS } from './control';
import type { Settings } from './types';

export type Key = keyof Settings;
/** Something on a settings page that is not a stored value, such as a button or a list. */
type Extra = readonly [id: string, en: string, fa: string, also?: string];
type Group = readonly [title: string, items: readonly (Key | Extra)[]];
interface PageDef { id: string; area: string; en: string; fa: string; note: string; groups: readonly Group[] }

export const PAGES = [
  { id: 'look', area: 'You', en: 'Appearance', fa: 'ظاهر', note: 'Colours, text and movement', groups: [
    ['Colour', ['theme', 'accent']],
    ['Text', ['font', 'textSize', 'direction']],
    ['Conversation', ['width', 'density', 'bubbles']],
    ['Movement', ['thinker', 'motion']],
    ['New chat', ['background', 'starters']]] },
  { id: 'assistant', area: 'You', en: 'About you', fa: 'دربارهٔ شما', note: 'What it knows, and how it writes to you', groups: [
    ['Introduce yourself', ['name', 'about', 'instructions']],
    ['Writing style', ['style']],
    ['Memory', ['memory', 'memoryAuto', ['notes', 'Saved notes', 'یادداشت‌های ذخیره‌شده', 'memory remember forget حافظه']]]] },
  { id: 'writing', area: 'Chats', en: 'Message box', fa: 'کادر پیام', note: 'Help while you write, and saved prompts', groups: [
    ['While you write', ['smart', 'complete', 'predict']],
    ['Sending and speaking', ['sendKey', 'dictateLang']],
    ['Saved prompts', [['prompts', 'Saved prompts', 'پرامپت‌های ذخیره‌شده', 'template slash']]]] },
  { id: 'interfaces', area: 'Chats', en: 'Answers', fa: 'پاسخ‌ها', note: 'What an answer looks like and may contain', groups: [
    ['How answers look', ['ui']],
    ['Documents, spreadsheets and presentations', ['files']],
    ['Around the answer', ['reasoning', 'showMeta', 'followups']],
    ['Components', ['disabledComponents', 'customReact']]] },
  { id: 'auto', area: 'Chats', en: 'Automation', fa: 'کارهای خودکار', note: 'What the assistant does by itself', groups: [
    ['Keeping chats tidy', ['autoTitle', 'compact', 'compactAt']],
    ['Working in the app', ['control', 'talk', 'talkLimit']]] },
  { id: 'live', area: 'Chats', en: 'Voice and avatar', fa: 'صدا و آواتار', note: 'Talking with the assistant in Live', groups: [
    ['Avatar', ['avatar', 'avatarMood', 'avatarFeel', 'avatarTint', 'avatarHue']],
    ['Conversation', ['liveLang', 'liveModel', 'livePause', 'liveInterrupt']],
    ['Voices', ['voiceFa', 'voiceEn', 'voiceSpeed']],
    ['On this computer', [['packs', 'Voice downloads', 'دانلود صداها', 'speech recognition tts maya']]]] },
  { id: 'models', area: 'Connections', en: 'Models', fa: 'مدل‌ها', note: 'Sign-in, defaults and the model menu', groups: [
    ['New chats', ['defaultModel', 'effort', 'search']],
    ['Services', [['services', 'Sign in to Claude or ChatGPT', 'ورود به Claude و ChatGPT', 'account login codex plan subscription connect حساب'], ['endpoints', 'Add another service', 'افزودن سرویس دیگر', 'api key gemini grok openrouter ollama local openai کلید']]],
    ['Models in the menu', ['hiddenModels']]] },
  { id: 'tools', area: 'Connections', en: 'Tools', fa: 'ابزارها', note: 'Other services and programs, over MCP', groups: [
    ['Connected tools', [['servers', 'Connected tools', 'ابزارهای وصل‌شده', 'mcp notion linear sentry integration server']]],
    ['AI Chat as a tool', [['access', 'Access for other programs', 'دسترسی برنامه‌های دیگر', 'mcp key claude code api کلید']]]] },
  { id: 'notifications', area: 'App', en: 'Notifications', fa: 'اعلان‌ها', note: 'What you hear about, and on which device', groups: [
    ['This device', [['device', 'Notifications on this device', 'اعلان در این دستگاه', 'push phone browser گوشی']]],
    ['What you hear about', [['tasks', 'Scheduled tasks and reminders', 'کارهای زمان‌بندی‌شده و یادآورها'], 'notifyAnswers']]] },
  { id: 'usage', area: 'App', en: 'Usage', fa: 'میزان استفاده', note: 'Your answers, by day and by model', groups: [
    ['Last 30 days', [['days', 'Answers in 30 days', 'پاسخ‌های ۳۰ روز', 'statistics tokens limit count آمار']]]] },
  { id: 'keys', area: 'App', en: 'Shortcuts', fa: 'میان‌برها', note: 'Everything you can do from the keyboard', groups: [
    ['Keyboard', [['shortcuts', 'Keyboard shortcuts', 'میان‌برهای صفحه‌کلید', 'hotkeys ctrl']]]] },
  { id: 'data', area: 'App', en: 'Data', fa: 'داده‌ها', note: 'Export, archive and delete', groups: [
    ['Your data', [['export', 'Export everything', 'خروجی گرفتن از همه‌چیز', 'backup download json پشتیبان'], ['wipe', 'Delete all chats', 'حذف همهٔ گفت‌وگوها', 'clear remove erase پاک']]],
    ['Archived chats', [['archive', 'Archived chats', 'گفت‌وگوهای بایگانی‌شده']]]] },
] as const satisfies readonly PageDef[];
export type PageId = (typeof PAGES)[number]['id'];

/** Set in the model menu itself, with the star. */
export const ELSEWHERE: readonly Key[] = ['favourites'];
/** Addresses from before the pages were rearranged. */
const MOVED: Record<string, PageId> = { prompts: 'writing' };
export const pageOf = (id?: string) => PAGES.find((p) => p.id === (MOVED[id ?? ''] ?? id));

/** One sentence under the name, where the name alone does not say enough. */
export const NOTES: Partial<Record<Key, string>> = {
  accent: 'For buttons, charts and the threads', font: 'Persian text always uses Vazirmatn', direction: 'Automatic follows the language of each paragraph',
  thinker: 'Shows while the AI works', motion: 'Reduced keeps the app still', starters: 'Under the message box of a new chat',
  memory: 'Your notes go along with every chat and every model. Temporary chats never see them', memoryAuto: 'Saves lasting facts you mention, and shows you each one. When off, it saves only what you ask it to',
  smart: 'Marks parts of your draft that could be clearer. Click one to replace it, Ctrl + Z takes it back', complete: 'The rest of the sentence appears in grey. Tab takes it', predict: 'Appears in grey after an answer. Tab takes it',
  sendKey: 'Shift + Enter always starts a new line', dictateLang: 'What it listens for when you speak into the message box',
  reasoning: 'What the model considered before it answered', showMeta: 'Model, time and tokens', followups: 'Three short questions under the last answer',
  customReact: 'Lets the model write its own when nothing ready-made fits. They run sealed off, with no network and no access to your chats',
  autoTitle: 'A small model writes the title after the first answer', compact: 'The older part is sent as a summary, which spares your plan. You still see every message. You can also type /compact',
  control: 'It can change settings and tidy your chats. Nothing happens until you press Approve', talk: 'Type @ and a chat’s name to bring it in. Chats you did not mention need your approval', talkLimit: 'For each of your messages. Every one uses your plan',
  avatarMood: 'The face it comes back to', avatarTint: 'Follows the accent colour from Appearance', liveLang: 'What you speak, and what it answers in', liveModel: 'Quick models feel more like a conversation',
  livePause: 'How long a pause may be before it answers', liveInterrupt: 'Works best with headphones. When off, tap the face or press Space', voiceSpeed: 'For the Persian voices',
  effort: 'Deeper is slower and uses more of your plan', notifyAnswers: 'When it took over 20 seconds and AI Chat is not on any screen',
};
/** Other words people use for the same thing. */
const ALSO: Partial<Record<Key, string>> = {
  theme: 'dark light night mode تم تاریک شب', accent: 'color primary brand', font: 'typeface فونت', textSize: 'font bigger smaller zoom سایز فونت', direction: 'rtl ltr persian راست‌چین', width: 'wide', density: 'compact line',
  bubbles: 'bubble color', thinker: 'loading spinner thinking', motion: 'animation reduced انیمیشن', background: 'home wallpaper', starters: 'suggestions examples tiles', name: 'nickname', about: 'profile bio', instructions: 'custom system prompt',
  style: 'tone voice لحن', smart: 'improve prompt rewrite', complete: 'autocomplete completion tab', predict: 'autocomplete tab next', sendKey: 'enter key shortcut', dictateLang: 'dictation microphone speech voice زبان', reasoning: 'thinking thoughts chain', showMeta: 'tokens time',
  followups: 'suggestions questions', ui: 'charts widgets interactive components', files: 'word excel powerpoint docx xlsx pptx pdf', customReact: 'code', disabledComponents: 'library', autoTitle: 'title rename', compact: 'compaction summary context tokens', compactAt: 'compaction context tokens',
  control: 'permission approve agent', talk: 'mention room', avatar: 'face character چهره', avatarHue: 'color colour', liveLang: 'persian english', liveModel: 'voice', voiceFa: 'mana parisa maya speech', voiceEn: 'speech', voiceSpeed: 'fast slow', defaultModel: 'default', effort: 'reasoning', search: 'internet browse اینترنت', hiddenModels: 'hide', notifyAnswers: 'push',
};
/** A setting that only matters while another one is on. */
const NEEDS: Partial<Record<Key, Key>> = { memoryAuto: 'memory', compactAt: 'compact', talkLimit: 'talk' };
export const usable = (k: Key, s: Settings) => !NEEDS[k] || !!s[NEEDS[k]];

export interface Place { id: string; page: PageId; pageName: string; group: string; en: string; fa: string; key?: Key }
export const PLACES: readonly Place[] = PAGES.flatMap((p) => (p.groups as readonly Group[]).flatMap(([group, items]) => items.map((x): Place =>
  typeof x === 'string' ? { id: x, key: x, page: p.id, pageName: p.en, group, en: SPECS[x].en, fa: SPECS[x].fa } : { id: x[0], page: p.id, pageName: p.en, group, en: x[1], fa: x[2] })));

/** Case, Arabic letters, half-spaces, marks and punctuation do not matter for finding something. */
const plain = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0654\u0300-\u036f]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;
const extras = new Map(PAGES.flatMap((p) => (p.groups as readonly Group[]).flatMap(([, items]) => items.flatMap((x) => (typeof x === 'string' ? [] : [[x[0], x[3] ?? ''] as const])))));
const HAY = PLACES.map((p) => {
  const s = p.key && SPECS[p.key], options = s?.kind === 'choice' ? s.options.map((o) => `${o[1]} ${o[2]}`).join(' ') : '', page = PAGES.find((x) => x.id === p.page)!;
  return { p, name: plain(`${p.en} ${p.fa}`), rest: plain([p.group, options, p.key ? `${NOTES[p.key] ?? ''} ${ALSO[p.key] ?? ''}` : extras.get(p.id), page.en, page.fa].join(' ')) };
});
/** Settings that contain the start of every word that was typed. Matches in the name come first. */
export function findSettings(q: string, s: Settings): Place[] {
  const words = plain(q).trim().split(' ').filter(Boolean);
  if (!words.length) return [];
  return HAY.flatMap((h) => {
    if (h.p.key && !usable(h.p.key, s)) return [];
    let score = 0;
    for (const w of words) { if (h.name.includes(` ${w}`)) score += 2; else if (h.rest.includes(` ${w}`)) score += 1; else return []; }
    return [{ p: h.p, score: h.name.startsWith(` ${words[0]}`) ? score + 1 : score }];
  }).sort((a, b) => b.score - a.score).map((x) => x.p);
}

/** Keeps the order in which the groups first appear. */
export function groupBy<T, K>(list: readonly T[], of: (x: T) => K): [K, T[]][] {
  const m = new Map<K, T[]>();
  for (const x of list) { const k = of(x), l = m.get(k); if (l) l.push(x); else m.set(k, [x]); }
  return [...m];
}
