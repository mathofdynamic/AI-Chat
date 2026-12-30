import { Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createVisi, FEELING_NAMES, Visi, type FeelingName, type FigureName } from 'visi-react';
import { FIGURES, SPECS, VOICES_EN, VOICES_FA } from '../../shared/control';
import { saveSettings, toast, useApp } from '../lib/store';
import { Btn, Segmented, Select, Switch } from '../ui/base';
import { Group, Line } from '../ui/Settings';
import { Mouth, packReady } from './engine';
import { coloursOf, loadVoiceState, Pack, useAvatar } from './Live';

function Figure({ id, name, on }: { id: FigureName; name: string; on: boolean }) {
  const key = useApp((s) => JSON.stringify(coloursOf(s.settings))), visi = useMemo(() => createVisi({ figure: id, restingMood: 'calm', followPointer: false, colours: JSON.parse(key) }), [id, key]);
  return <button type="button" role="radio" aria-checked={on} onClick={() => saveSettings({ avatar: id })}><span><Visi visi={visi} still label="" /></span>{name}</button>;
}
const SAMPLE = { fa: ['سلام! خوشحالم که صدایت را می‌شنوم.', 'امروز می‌خواهیم با هم چه کار کنیم؟'], en: ['Hello! It is good to hear you.', 'What shall we do together today?'] };

/** Everything about the voice and the face, with a live preview. */
export function LiveSettings() {
  const s = useApp((x) => x.settings), voice = useApp((x) => x.voice), models = useApp((x) => x.models), visi = useAvatar(), mouth = useRef<Mouth | null>(null), [on, setOn] = useState<'' | 'fa' | 'en'>('');
  useEffect(() => { void loadVoiceState(); let f = 0; const t = () => { if (mouth.current) visi.voice(mouth.current.level()); f = requestAnimationFrame(t); }; t(); return () => { cancelAnimationFrame(f); }; }, [visi]);
  useEffect(() => () => { mouth.current?.close(); }, []);
  const hush = () => { mouth.current?.close(); mouth.current = null; setOn(''); visi.idle(); visi.feel(null); };
  const hear = (lang: 'fa' | 'en') => {
    hush(); setOn(lang);
    const m = (mouth.current = new Mouth(lang, { start: (p) => { visi.speak(); if (p.feel) visi.feel(p.feel, { over: 0.5 }); }, quiet: () => { if (mouth.current === m) hush(); }, error: (e) => { toast(e, { tone: 'bad' }); hush(); } }));
    void m.context.resume();
    SAMPLE[lang].forEach((text, i) => m.say({ text, feel: i ? 'curious' : 'delighted' }));
  };
  const Hear = ({ lang }: { lang: 'fa' | 'en' }) => <Btn className="slim" disabled={!voice || !(packReady('fa') || (lang === 'en' && packReady('en')))} onClick={() => (on === lang ? hush() : hear(lang))}>{on === lang ? <Square /> : <Play />}{on === lang ? 'Stop' : 'Hear it'}</Btn>;
  const moods = SPECS.avatarMood.kind === 'choice' ? SPECS.avatarMood.options.map(([id, label]) => ({ id, label })) : [];
  return <><div className="live-preview"><div><Visi visi={visi} still={s.motion === 'reduced'} label="Your avatar" /></div><p>It feels along while it talks. Try some:</p><div className="feelings">{FEELING_NAMES.filter((n) => n !== 'neutral').map((n) => <button type="button" key={n} onClick={() => visi.feel(n as FeelingName, { hold: 3 })}>{n[0]!.toUpperCase() + n.slice(1)}</button>)}</div></div>
    <Group title="Avatar"><div className="figures" role="radiogroup" aria-label="Avatar">{FIGURES.map(([id, name]) => <Figure key={id} id={id} name={name} on={s.avatar === id} />)}</div>
      <Line label="Usual mood" note="The face it comes back to"><Select label="Usual mood" value={s.avatarMood} options={moods} onChange={(avatarMood) => saveSettings({ avatarMood })} /></Line>
      <Line label="Shows feelings" note={s.avatarFeel >= 0.95 ? 'Openly' : s.avatarFeel <= 0.05 ? 'Not at all' : s.avatarFeel < 0.5 ? 'A little' : 'Clearly'}><input type="range" className="range" min={0} max={1} step={0.1} value={s.avatarFeel} aria-label="How strongly it shows feelings" style={{ '--k': s.avatarFeel } as any} onChange={(e) => saveSettings({ avatarFeel: +e.target.value })} /></Line>
      <Line label="In the app’s colour" note="Follows the accent from Appearance"><Switch label="In the app’s colour" on={s.avatarTint} onChange={(avatarTint) => saveSettings({ avatarTint })} /></Line>
      <Line label="Colours" note={s.avatarHue ? `Turned by ${s.avatarHue}°` : 'As designed'}><input type="range" className="range hue" min={0} max={350} step={10} value={s.avatarHue} aria-label="Turn the colours" style={{ '--k': s.avatarHue / 350 } as any} onChange={(e) => saveSettings({ avatarHue: +e.target.value })} /></Line></Group>
    <Group title="Conversation"><Line label="Language" note="What you speak, and what it answers in"><Segmented label="Language" value={s.liveLang} onChange={(liveLang) => saveSettings({ liveLang })} options={[{ id: 'fa', label: 'فارسی' }, { id: 'en', label: 'English' }]} /></Line>
      <Line label="Model" note="Quick models feel more like a conversation"><Select label="Live model" value={s.liveModel} options={[{ id: '', label: 'Same as the chat' }, ...models.map((m) => ({ id: m.id, label: m.name, note: m.hint }))]} onChange={(liveModel) => saveSettings({ liveModel })} /></Line>
      <Line label="Waits for you" note="How long a pause may be before it answers"><Segmented label="Pause" value={s.livePause} onChange={(livePause) => saveSettings({ livePause })} options={[{ id: 'quick', label: 'Quick' }, { id: 'normal', label: 'Normal' }, { id: 'patient', label: 'Patient' }]} /></Line>
      <Line label="Interrupt by talking" note="Works best with headphones. When off, tap the face or press Space"><Switch label="Interrupt by talking" on={s.liveInterrupt} onChange={(liveInterrupt) => saveSettings({ liveInterrupt })} /></Line></Group>
    <Group title="Speaking into the message box" note="The microphone button writes what you say while you say it. You can change it before you send."><Line label="Language"><Segmented label="Dictation language" value={s.dictateLang} onChange={(dictateLang) => saveSettings({ dictateLang })} options={[{ id: 'fa', label: 'فارسی' }, { id: 'en', label: 'English' }]} /></Line></Group>
    <Group title="Voices"><Line label="Persian"><Hear lang="fa" /><Segmented label="Persian voice" value={s.voiceFa} onChange={(voiceFa) => saveSettings({ voiceFa })} options={VOICES_FA.map(([id, label]) => ({ id: id as string, label }))} /></Line>
      <Line label="English" note={voice && !packReady('en') ? 'Speaks with Maya until you download the English voices' : undefined}><Hear lang="en" /><Select label="English voice" value={s.voiceEn} options={VOICES_EN.map(([id, label], i) => ({ id: id as string, label, note: i < 5 ? 'Female' : 'Male' }))} onChange={(voiceEn) => saveSettings({ voiceEn })} /></Line>
      <Line label="Speed" note={`${s.voiceSpeed.toFixed(2)}×, for the Persian voices`}><input type="range" className="range" min={0.7} max={1.4} step={0.05} value={s.voiceSpeed} aria-label="Speaking speed" style={{ '--k': (s.voiceSpeed - 0.7) / 0.7 } as any} onChange={(e) => saveSettings({ voiceSpeed: +e.target.value })} /></Line></Group>
    <Group title="On this computer" note="Speech is recognised and spoken on your own devices.">{voice ? <div className="packs">{voice.packs.map((p) => <Pack key={p.id} p={p} removable />)}</div> : <div className="loading slim"><i /><i /></div>}
      <p className="set-note">Hearing: <a href="https://github.com/dkaraush/tinyasr" target="_blank" rel="noreferrer noopener">tinyasr</a> (GPL-3.0). Persian voice: powered by <a href="https://huggingface.co/mehdi-hf/tiny-ava" target="_blank" rel="noreferrer noopener">tiny-ava</a>, Mehdi Allahyari / OncillaAI (CC BY 4.0). English voices: <a href="https://huggingface.co/gradium/phonon-4.5m-en-9voices" target="_blank" rel="noreferrer noopener">Phonon</a> by Gradium (CC BY-NC 4.0). Avatar: <a href="https://github.com/joshkim456/visi" target="_blank" rel="noreferrer noopener">visi</a> (MIT).</p></Group></>;
}
