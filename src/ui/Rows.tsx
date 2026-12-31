import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { isDefault, SPECS } from '../../shared/control';
import { NOTES, usable, type Key } from '../../shared/settings';
import { BUILTIN_STYLES, DEFAULT_SETTINGS, type Settings } from '../../shared/types';
import { go, saveSettings, useApp } from '../lib/store';
import { Btn, IconBtn, Segmented, Select, Switch } from './base';
import { Thinker } from './Thinker';

export const Line = ({ id, label, note, back, children }: { id?: string; label: ReactNode; note?: ReactNode; back?: ReactNode; children?: ReactNode }) => <div className="set-line" id={id && `set-${id}`}><div><b dir="auto">{label}{back}</b>{note && <small>{note}</small>}</div>{children}</div>;
export const Group = ({ id, title, note, children, action }: { id?: string; title: string; note?: string; children: ReactNode; action?: ReactNode }) => <section className="set-group" id={id && `set-${id}`}><header><div><h3>{title}</h3>{note && <p>{note}</p>}</div>{action}</header><div className="set-box">{children}</div></section>;

const ACCENTS = [['#2563ff', 'Blue'], ['#0a8f7a', 'Teal'], ['#1f9d55', 'Green'], ['#c2410c', 'Rust'], ['#d6336c', 'Rose'], ['#7048e8', 'Violet'], ['#111827', 'Ink']] as const;
const FACES: Record<Settings['font'], string> = { geist: "'Geist Variable'", inter: "'Inter Variable'", newsreader: "'Newsreader Variable'", system: 'system-ui' };
/** Shorter words than on the approval cards, where the name of the setting is further away. */
const SHORT: Partial<Record<Key, Record<string, string>>> = { theme: { system: 'System' }, compactAt: { late: 'Late' }, liveLang: { fa: 'فارسی' }, dictateLang: { fa: 'فارسی' }, livePause: { quick: 'Short', patient: 'Long' } };
const IN_A_MENU: readonly Key[] = ['effort', 'avatar', 'avatarMood', 'voiceEn', 'files', 'ui'];
const when = { early: 'At 100k tokens. Spares your plan the most', normal: 'At 200k tokens, about 150,000 English words', late: 'When the model is nearly full. Uses your plan fastest' };
/** What a slider says about its value. */
const says: Partial<Record<Key, (n: number) => string>> = { voiceSpeed: (n) => `${n.toFixed(2)}×`, avatarFeel: (n) => (n >= 0.95 ? 'Openly' : n <= 0.05 ? 'Not at all' : n < 0.5 ? 'A little' : 'Clearly'), avatarHue: (n) => (n ? `${n}°` : 'As designed'), textSize: (n) => `${n} px` };

/** Values with a clear default. Texts and lists the user made are never reset. */
export const changed = (k: Key, s: Settings) => ['choice', 'switch', 'number', 'color'].includes(SPECS[k].kind) && !isDefault(k, s[k]);

function Control({ k, s }: { k: Key; s: Settings }) {
  const models = useApp((x) => x.models), own = useApp((x) => x.styles), spec = SPECS[k], v = s[k] as any, save = (x: unknown) => saveSettings({ [k]: x } as Partial<Settings>), label = spec.en;
  if (k === 'theme') return <div className="themes" role="radiogroup" aria-label={label}>{(['light', 'dark', 'system'] as const).map((t) => <button type="button" role="radio" aria-checked={v === t} key={t} onClick={() => save(t)}><span className={`mini does-${t}`} aria-hidden>{(t === 'system' ? ['light', 'dark'] : [t]).map((x) => <span key={x} className={`mini-${x}`}><i /><u /><u /></span>)}</span><small>{SHORT.theme![t] ?? t[0]!.toUpperCase() + t.slice(1)}</small></button>)}</div>;
  if (k === 'accent') return <div className="accents">{ACCENTS.map(([c, n]) => <button type="button" key={c} aria-label={n} title={n} aria-pressed={v === c} style={{ '--sw': c === '#111827' ? 'var(--ink)' : c } as any} onClick={() => save(c)} />)}<label className={`custom-color${ACCENTS.some(([c]) => c === v) ? '' : ' is-on'}`} title="Your own colour"><input type="color" aria-label="Your own colour" value={v} onChange={(e) => save(e.target.value)} /></label></div>;
  if (k === 'thinker') return <div className="thinkers" role="radiogroup" aria-label={label}>{([['grid', 'Grid'], ['orb', 'Orb'], ['bars', 'Bars'], ['text', 'Words only']] as const).map(([id, l]) => <button type="button" role="radio" aria-checked={v === id} key={id} onClick={() => save(id)}>{id === 'text' ? <span className="shimmer">Thinking</span> : <Thinker look={id} mood="thinking" size={20} />}<small>{l}</small></button>)}</div>;
  if (k === 'control') return <Switch label={label} on={v === 'ask'} onChange={(on) => save(on ? 'ask' : 'off')} />;
  switch (spec.kind) {
    case 'switch': return <Switch label={label} on={v} onChange={save} />;
    case 'number': return <div className="set-range"><output>{says[k]?.(v) ?? v}</output><input type="range" className={`range${k === 'avatarHue' ? ' hue' : ''}`} min={spec.min} max={k === 'avatarHue' ? 350 : spec.max} step={spec.step ?? 1} value={v} aria-label={label} style={{ '--k': (v - spec.min) / ((k === 'avatarHue' ? 350 : spec.max) - spec.min) } as any} onChange={(e) => save(+e.target.value)} /></div>;
    case 'model': return <Select label={label} value={v} options={[...(spec.empty ? [{ id: '', label: spec.empty[1] }] : []), ...models.map((m) => ({ id: m.id, label: m.name, note: k === 'liveModel' ? m.hint : m.providerName }))]} onChange={save} />;
    case 'style': return <Select label={label} value={v} options={[...BUILTIN_STYLES, ...own].map((x) => ({ id: x.id, label: x.name, note: x.description }))} onChange={save} />;
    case 'choice': {
      const efforts = k === 'effort' ? models.find((m) => m.id === s.defaultModel)?.efforts : undefined, options = spec.options.filter((o) => !efforts?.length || (efforts as string[]).includes(o[0])).map(([id, en], i) => ({ id: id as string, label: SHORT[k]?.[id] ?? en, ...(k === 'voiceEn' && { note: i < 5 ? 'Female' : 'Male' }) }));
      return IN_A_MENU.includes(k) ? <Select label={label} value={v} options={options} onChange={save} /> : <Segmented label={label} value={v} onChange={save} options={k === 'font' ? options.map((o) => ({ id: o.id, label: <span style={{ fontFamily: FACES[o.id as Settings['font']] }}>{o.label}</span> })) : options} />;
    }
    default: return null;
  }
}
/** One setting: its name, a sentence, the control, and the way back to the default once it was changed. */
export function One({ k, note, children }: { k: Key; note?: ReactNode; children?: ReactNode }) {
  const s = useApp((x) => x.settings), effortless = useApp((x) => k === 'effort' && !x.models.find((m) => m.id === x.settings.defaultModel)?.efforts.length);
  if (!usable(k, s) || effortless) return null;
  return <Line id={k} label={SPECS[k].en} note={note ?? (k === 'compactAt' ? when[s.compactAt] : NOTES[k])} back={changed(k, s) && <IconBtn className="set-back" label="Back to the default" onClick={() => saveSettings({ [k]: DEFAULT_SETTINGS[k] })}><RotateCcw /></IconBtn>}>{children ? <div className="set-two">{children}<Control k={k} s={s} /></div> : <Control k={k} s={s} />}</Line>;
}
/** The same rows in search results. What needs room of its own gets a way there. */
export const Found = ({ page, id, k, label }: { page: string; id: string; k?: Key; label: string }) => (k && !['text', 'models', 'components'].includes(SPECS[k].kind) ? <One k={k} /> : <Line label={label} note={k && NOTES[k]}><Btn onClick={() => go(`/settings/${page}/${id}`)}>Open</Btn></Line>);
