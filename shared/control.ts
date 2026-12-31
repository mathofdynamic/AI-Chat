/** What the assistant can operate in the app: every setting, with its name in both languages and its allowed values. */
import { DEFAULT_SETTINGS, type Settings } from './types';

type Key = keyof Settings;
type Choice = readonly [value: string, en: string, fa: string];
export type Spec = { en: string; fa: string; help?: string } & (
  | { kind: 'choice'; options: readonly Choice[] } | { kind: 'switch' } | { kind: 'number'; min: number; max: number; step?: number; unit?: string }
  | { kind: 'color' } | { kind: 'text'; max: number } | { kind: 'model'; empty?: Choice } | { kind: 'models' } | { kind: 'style' } | { kind: 'components' });

export const FIGURES = [['visitor', 'Visitor', 'مهمان'], ['keeper', 'Keeper', 'نگهبان'], ['sprout', 'Sprout', 'جوانه'], ['sentinel', 'Sentinel', 'دیده‌بان'], ['lantern', 'Lantern', 'فانوس'], ['flame', 'Flame', 'شعله'], ['warden', 'Warden', 'پاسدار']] as const;
export const VOICES_FA = [['mana', 'Mana', 'مانا'], ['parisa', 'Parisa', 'پریسا']] as const;
/** The English model's own voices. The value is what the model calls them. */
export const VOICES_EN = [
  ['tilly', 'Tilly', 'تیلی', '4rdlkbxRv4m3UQTW.ba7a5a45@300'], ['harper', 'Harper', 'هارپر', '4SZHfMpw-p46Ywgs.ba7a5a45@300'], ['marlowe', 'Marlowe', 'مارلو', 'Bla6SbVMczYnOhfK.ba7a5a45@300'],
  ['brooklyn', 'Brooklyn', 'بروکلین', 'D6COLz20Hw7uh3UK.ba7a5a45@300'], ['freya', 'Freya', 'فریا', 'GgfEkEJtxZR7gnpy.ba7a5a45@300'], ['reuben', 'Reuben', 'روبن', 'CF0NgaMwHMMrHZn0.ba7a5a45@300'],
  ['sterling', 'Sterling', 'استرلینگ', '6MFfc37kq0sBjBjy.ba7a5a45@300'], ['russell', 'Russell', 'راسل', '_6Aslh2DxfmnRLmP.ba7a5a45@300'], ['toby', 'Toby', 'توبی', 'dME3IWyZBvmh1n1q.ba7a5a45@300'],
] as const;

const EFFORT = [['low', 'Light', 'سبک'], ['medium', 'Normal', 'معمولی'], ['high', 'Deep', 'عمیق'], ['xhigh', 'Deeper', 'عمیق‌تر'], ['max', 'Maximum', 'بیشترین']] as const;
export const SPECS: Record<Key, Spec> = {
  theme: { en: 'Theme', fa: 'پوسته', kind: 'choice', options: [['light', 'Light', 'روشن'], ['dark', 'Dark', 'تیره'], ['system', 'Same as the device', 'مثل دستگاه']] },
  accent: { en: 'Accent colour', fa: 'رنگ اصلی', kind: 'color' },
  font: { en: 'Font', fa: 'قلم', kind: 'choice', options: [['geist', 'Geist', 'Geist'], ['inter', 'Inter', 'Inter'], ['newsreader', 'Newsreader', 'Newsreader'], ['system', 'System', 'سیستم']], help: 'newsreader is the serif one' },
  textSize: { en: 'Text size', fa: 'اندازهٔ متن', kind: 'number', min: 13, max: 21, unit: 'px' },
  width: { en: 'Column width', fa: 'پهنای ستون', kind: 'choice', options: [['narrow', 'Narrow', 'باریک'], ['normal', 'Normal', 'معمولی'], ['wide', 'Wide', 'پهن']] },
  density: { en: 'Spacing', fa: 'فاصله‌ها', kind: 'choice', options: [['comfortable', 'Comfortable', 'راحت'], ['compact', 'Compact', 'فشرده']] },
  bubbles: { en: 'Your messages', fa: 'ظاهر پیام‌های شما', kind: 'choice', options: [['soft', 'Soft', 'ملایم'], ['accent', 'Accent', 'رنگی'], ['plain', 'Outline', 'خطی']] },
  background: { en: 'New chat background', fa: 'پس‌زمینهٔ گفت‌وگوی تازه', kind: 'choice', options: [['threads', 'Threads', 'رشته‌ها'], ['dots', 'Dots', 'نقطه‌ها'], ['none', 'None', 'ساده']] },
  starters: { en: 'Example cards', fa: 'کارت‌های نمونه', kind: 'switch', help: 'under the message box of a new chat' },
  motion: { en: 'Motion', fa: 'حرکت‌ها', kind: 'choice', options: [['full', 'Full', 'کامل'], ['reduced', 'Reduced', 'کم']] },
  thinker: { en: 'Working animation', fa: 'نشانهٔ در حال کار', kind: 'choice', options: [['grid', 'Grid', 'شبکه'], ['orb', 'Orb', 'گوی'], ['bars', 'Bars', 'میله‌ها'], ['text', 'Words only', 'فقط متن']] },
  sendKey: { en: 'Send with', fa: 'کلید فرستادن', kind: 'choice', options: [['enter', 'Enter', 'Enter'], ['mod-enter', 'Ctrl + Enter', 'Ctrl + Enter']] },
  direction: { en: 'Text direction', fa: 'جهت متن', kind: 'choice', options: [['auto', 'Automatic', 'خودکار'], ['ltr', 'Left to right', 'چپ به راست'], ['rtl', 'Right to left', 'راست به چپ']] },
  reasoning: { en: 'Show thinking', fa: 'نمایش فکر کردن', kind: 'choice', options: [['auto', 'While it works', 'هنگام کار'], ['open', 'Always open', 'همیشه باز'], ['closed', 'Folded', 'بسته']] },
  showMeta: { en: 'Details under answers', fa: 'جزئیات زیر پاسخ‌ها', kind: 'switch', help: 'model, time and tokens' },
  followups: { en: 'Suggest what to ask next', fa: 'پیشنهاد پرسش بعدی', kind: 'switch' },
  predict: { en: 'Suggest your next message', fa: 'پیشنهاد پیام بعدی شما', kind: 'switch', help: 'faint in the message box, Tab takes it' },
  smart: { en: 'Smart prompt', fa: 'پرامپت هوشمند', kind: 'switch', help: 'marks parts of a draft that could be clearer; a click replaces them' },
  complete: { en: 'Finish my sentences', fa: 'تکمیل جمله‌ها', kind: 'switch', help: 'while writing, Tab takes it' },
  compact: { en: 'Summarise long chats automatically', fa: 'خلاصه‌سازی خودکار گفت‌وگوهای طولانی', kind: 'switch' },
  compactAt: { en: 'Summarise a chat', fa: 'زمان خلاصه‌سازی گفت‌وگو', kind: 'choice', options: [['early', 'Early', 'زود'], ['normal', 'Normal', 'معمولی'], ['late', 'As late as possible', 'تا حد ممکن دیر']], help: 'early saves the plan, late keeps every word longer' },
  autoTitle: { en: 'Name chats automatically', fa: 'نام‌گذاری خودکار گفت‌وگوها', kind: 'switch' },
  defaultModel: { en: 'Model for new chats', fa: 'مدل گفت‌وگوهای تازه', kind: 'model' },
  effort: { en: 'Thinking depth', fa: 'عمق فکر کردن', kind: 'choice', options: EFFORT },
  search: { en: 'Web search by default', fa: 'جست‌وجوی وب به‌صورت پیش‌فرض', kind: 'switch' },
  style: { en: 'Writing style', fa: 'سبک نوشتن', kind: 'style' },
  ui: { en: 'How answers look', fa: 'شکل پاسخ‌ها', kind: 'choice', options: [['off', 'Text only', 'فقط متن'], ['auto', 'Automatic', 'خودکار'], ['rich', 'Always interactive', 'همیشه تعاملی']] },
  files: { en: 'Documents, spreadsheets, presentations', fa: 'سند، صفحه‌گسترده و ارائه', kind: 'choice', options: [['auto', 'Make them when needed', 'هر وقت لازم بود بساز'], ['ask', 'Ask first', 'اول بپرس'], ['off', 'Never', 'هرگز']] },
  customReact: { en: 'Custom React components', fa: 'کامپوننت‌های اختصاصی React', kind: 'switch' },
  disabledComponents: { en: 'Switched-off components', fa: 'کامپوننت‌های خاموش', kind: 'components', help: 'a list of component names; [] switches all on' },
  name: { en: 'Your name', fa: 'نام شما', kind: 'text', max: 80 },
  about: { en: 'About you', fa: 'دربارهٔ شما', kind: 'text', max: 4000 },
  instructions: { en: 'Your instructions', fa: 'دستورهای همیشگی شما', kind: 'text', max: 8000, help: 'replaces the whole text, so include what should stay' },
  memory: { en: 'Memory', fa: 'حافظه', kind: 'switch' },
  memoryAuto: { en: 'Learn from chats', fa: 'یادگیری از گفت‌وگوها', kind: 'switch' },
  hiddenModels: { en: 'Hidden models', fa: 'مدل‌های پنهان', kind: 'models', help: 'a list of model names' },
  favourites: { en: 'Favourite models', fa: 'مدل‌های محبوب', kind: 'models', help: 'a list of model names' },
  control: { en: 'Let the assistant operate the app', fa: 'اجازهٔ کار با برنامه برای دستیار', kind: 'choice', options: [['ask', 'After I approve', 'پس از تأیید من'], ['off', 'Never', 'هرگز']] },
  talk: { en: 'Chats may talk to each other', fa: 'گفت‌وگوی چت‌ها با هم', kind: 'switch' },
  talkLimit: { en: 'Messages between chats per request', fa: 'سقف پیام بین چت‌ها در هر درخواست', kind: 'number', min: 2, max: 40 },
  dictateLang: { en: 'Language of the microphone button', fa: 'زبان دکمهٔ میکروفون', kind: 'choice', options: [['fa', 'Persian', 'فارسی'], ['en', 'English', 'انگلیسی']] },
  liveLang: { en: 'Live language', fa: 'زبان حالت زنده', kind: 'choice', options: [['fa', 'Persian', 'فارسی'], ['en', 'English', 'انگلیسی']] },
  liveModel: { en: 'Live model', fa: 'مدل حالت زنده', kind: 'model', empty: ['', 'Same as the chat', 'همان مدل گفت‌وگو'] },
  voiceFa: { en: 'Persian voice', fa: 'صدای فارسی', kind: 'choice', options: VOICES_FA },
  voiceEn: { en: 'English voice', fa: 'صدای انگلیسی', kind: 'choice', options: VOICES_EN.map(([a, b, c]) => [a, b, c] as const) },
  voiceSpeed: { en: 'Speaking speed', fa: 'سرعت حرف زدن', kind: 'number', min: 0.7, max: 1.4, step: 0.05, unit: '×', help: 'Persian voices only' },
  livePause: { en: 'How long Live waits for you', fa: 'صبر حالت زنده برای شما', kind: 'choice', options: [['quick', 'Quick', 'کوتاه'], ['normal', 'Normal', 'معمولی'], ['patient', 'Patient', 'صبور']] },
  liveInterrupt: { en: 'Interrupt by talking', fa: 'قطع کردن با حرف زدن', kind: 'switch' },
  avatar: { en: 'Avatar', fa: 'آواتار', kind: 'choice', options: FIGURES },
  avatarMood: { en: 'Avatar’s usual mood', fa: 'حال همیشگی آواتار', kind: 'choice', options: [['neutral', 'Neutral', 'عادی'], ['warm', 'Warm', 'گرم'], ['calm', 'Calm', 'آرام'], ['curious', 'Curious', 'کنجکاو'], ['delighted', 'Delighted', 'خوشحال']] },
  avatarFeel: { en: 'How strongly it shows feelings', fa: 'شدت نشان دادن احساس', kind: 'number', min: 0, max: 1, step: 0.1 },
  avatarTint: { en: 'Avatar in the app’s colour', fa: 'آواتار به رنگ برنامه', kind: 'switch' },
  notifyAnswers: { en: 'Notify when a long answer is ready', fa: 'اعلان وقتی پاسخ طولانی آماده شد', kind: 'switch' },
  avatarHue: { en: 'Avatar colour turn', fa: 'چرخش رنگ آواتار', kind: 'number', min: 0, max: 360, step: 10, unit: '°' },
};

export interface Lookup { models: { id: string; name: string }[]; styles: { id: string; name: string }[]; components: string[] }
const loose = (s: unknown) => String(s).toLowerCase().replace(/[\s._-]+/g, '');
const pickBy = <T extends { id: string; name: string }>(l: T[], v: unknown) => l.find((x) => x.id === v) ?? l.find((x) => loose(x.name) === loose(v) || loose(x.id.split(':').pop()) === loose(v));

/** Checks one value the assistant wants to set. Nothing outside the allowed values gets through. */
export function readSetting(key: string, value: unknown, by: Lookup): { value: unknown } | { error: string } {
  if (!Object.hasOwn(SPECS, key)) return { error: `There is no setting called "${key}".` };
  const s = SPECS[key as Key], bad = (why: string) => ({ error: `${s.en}: ${why}` });
  switch (s.kind) {
    case 'choice': { const o = s.options.find((x) => x[0] === value || loose(x[1]) === loose(value) || x[2] === value); return o ? { value: o[0] } : bad(`use one of ${s.options.map((x) => x[0]).join(', ')}.`); }
    case 'switch': return typeof value === 'boolean' ? { value } : /^(true|on|yes)$/i.test(String(value)) ? { value: true } : /^(false|off|no)$/i.test(String(value)) ? { value: false } : bad('use true or false.');
    case 'number': { const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN; return Number.isFinite(n) ? { value: +Math.min(s.max, Math.max(s.min, Math.round(n / (s.step ?? 1)) * (s.step ?? 1))).toFixed(2) } : bad('use a number.'); }
    case 'color': return /^#[0-9a-f]{6}$/i.test(String(value)) ? { value: String(value).toLowerCase() } : bad('use a colour like #2563ff.');
    case 'text': return typeof value === 'string' ? { value: value.trim().slice(0, s.max) } : bad('use text.');
    case 'model': { if (s.empty && (value === '' || value === null)) return { value: '' }; const m = pickBy(by.models, value); return m ? { value: m.id } : bad(`there is no model called "${String(value)}".`); }
    case 'style': { const m = pickBy(by.styles, value); return m ? { value: m.id } : bad(`there is no style called "${String(value)}".`); }
    case 'models': case 'components': {
      if (!Array.isArray(value)) return bad('use a list.');
      const found = value.map((v) => (s.kind === 'models' ? pickBy(by.models, v)?.id : by.components.find((c) => loose(c) === loose(v))));
      const miss = found.findIndex((f) => !f);
      return miss < 0 ? { value: [...new Set(found)] } : bad(`"${String(value[miss])}" was not found.`);
    }
  }
}

/** A value in words, for the approval card. */
export function sayValue(key: string, value: unknown, by: Pick<Lookup, 'models' | 'styles'>, fa = false): string {
  const s = SPECS[key as Key], i = fa ? 2 : 1;
  if (!s) return String(value);
  switch (s.kind) {
    case 'choice': return s.options.find((o) => o[0] === value)?.[i] ?? String(value);
    case 'switch': return value ? (fa ? 'روشن' : 'On') : fa ? 'خاموش' : 'Off';
    case 'number': return `${String(value)}${s.unit ? (s.unit === 'px' ? ' px' : s.unit) : ''}`;
    case 'model': return value === '' && s.empty ? s.empty[i] : by.models.find((m) => m.id === value)?.name ?? String(value);
    case 'style': return by.styles.find((m) => m.id === value)?.name ?? String(value);
    case 'text': return String(value) || (fa ? 'خالی' : 'Empty');
    case 'models': return (value as string[]).map((v) => by.models.find((m) => m.id === v)?.name ?? v).join(', ') || (fa ? 'هیچ‌کدام' : 'None');
    case 'components': return (value as string[]).join(', ') || (fa ? 'هیچ‌کدام' : 'None');
    default: return String(value);
  }
}

/** The list the model reads: key, meaning, allowed values and what it is now. */
export function settingsForModel(now: Settings, by: Lookup): string {
  return (Object.keys(SPECS) as Key[]).map((k) => {
    const s = SPECS[k], v = now[k];
    const range = s.kind === 'choice' ? s.options.map((o) => (loose(o[0]) === loose(o[1]) ? o[0] : `${o[0]} (${o[1]})`)).join(' | ') : s.kind === 'switch' ? 'true | false' : s.kind === 'number' ? `${s.min} to ${s.max}` : s.kind === 'color' ? '#rrggbb' : s.kind === 'model' ? `${s.empty ? '"" for the chat’s own, or ' : ''}a model name` : s.kind === 'style' ? by.styles.map((x) => x.name).join(' | ') : s.kind === 'text' ? 'text' : 'list';
    const shown = s.kind === 'text' ? (v ? (k === 'name' ? JSON.stringify(v) : 'set, shown above') : 'empty') : s.kind === 'model' || s.kind === 'style' || s.kind === 'models' ? sayValue(k, v, by) : JSON.stringify(v);
    return `- ${k}: ${s.en}${s.help ? ` (${s.help})` : ''}. ${range}. Now ${shown}`;
  }).join('\n');
}
export const isDefault = (k: string, v: unknown) => JSON.stringify(DEFAULT_SETTINGS[k as Key]) === JSON.stringify(v);

/* ---------- one thing the assistant did or wants to do ---------- */
export type ActionKind = 'set' | 'chat' | 'delete' | 'project' | 'prompt' | 'style' | 'component' | 'file' | 'schedule' | 'tool' | 'open' | 'look' | 'read' | 'ask' | 'wait' | 'start';
export type ActionState = 'waiting' | 'running' | 'done' | 'declined' | 'failed' | 'undone';
export interface ActionNote {
  do: ActionKind; state: ActionState;
  /** What it is about, in words: "Theme", or the name of a chat or project. */
  label: string; labelFa?: string;
  from?: string; to?: string;
  /** What a step in another service does, in the words of the model. The real values are shown with it. */
  about?: string;
  /** The message for another chat. */
  text?: string;
  chat?: { id: string; title: string };
  /** What came back from another chat, or was looked up. Travels to the model, and shows in the card. */
  reply?: string;
  error?: string;
  danger?: boolean;
  /** Where an "open" button leads. */
  path?: string;
  /** The checked instruction and what is needed to take it back. */
  data?: any; before?: any;
  asked?: boolean;
}
/** These bring something back that the assistant has to read before it can finish. */
export const bringsBack = (k: ActionKind) => k === 'tool' || k === 'look' || k === 'read' || k === 'ask' || k === 'wait' || k === 'start';
export const betweenChats = (k: ActionKind) => k === 'read' || k === 'ask' || k === 'wait' || k === 'start';
