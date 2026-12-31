import { Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createVisi, FEELING_NAMES, Visi, type FeelingName, type FigureName } from 'visi-react';
import { FIGURES } from '../../shared/control';
import { saveSettings, toast, useApp } from '../lib/store';
import { Btn } from '../ui/base';
import { Group, One } from '../ui/Rows';
import { Mouth, packReady } from './engine';
import { coloursOf, loadVoiceState, Pack, useAvatar } from './Live';

function Figure({ id, name, on }: { id: FigureName; name: string; on: boolean }) {
  const key = useApp((s) => JSON.stringify(coloursOf(s.settings))), visi = useMemo(() => createVisi({ figure: id, restingMood: 'calm', followPointer: false, colours: JSON.parse(key) }), [id, key]);
  return <button type="button" role="radio" aria-checked={on} onClick={() => saveSettings({ avatar: id })}><span><Visi visi={visi} still label="" /></span>{name}</button>;
}
const SAMPLE = { fa: ['سلام! خوشحالم که صدایت را می‌شنوم.', 'امروز می‌خواهیم با هم چه کار کنیم؟'], en: ['Hello! It is good to hear you.', 'What shall we do together today?'] };

/** Everything about the voice and the face, with a live preview. */
export function LiveSettings() {
  const s = useApp((x) => x.settings), voice = useApp((x) => x.voice), visi = useAvatar(), mouth = useRef<Mouth | null>(null), [on, setOn] = useState<'' | 'fa' | 'en'>('');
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
  return <><div className="live-preview"><div><Visi visi={visi} still={s.motion === 'reduced'} label="Your avatar" /></div><p>It feels along while it talks. Try some:</p><div className="feelings">{FEELING_NAMES.filter((n) => n !== 'neutral').map((n) => <button type="button" key={n} onClick={() => visi.feel(n as FeelingName, { hold: 3 })}>{n[0]!.toUpperCase() + n.slice(1)}</button>)}</div></div>
    <Group title="Avatar"><div className="figures" id="set-avatar" role="radiogroup" aria-label="Avatar">{FIGURES.map(([id, name]) => <Figure key={id} id={id} name={name} on={s.avatar === id} />)}</div><One k="avatarMood" /><One k="avatarFeel" /><One k="avatarTint" /><One k="avatarHue" /></Group>
    <Group title="Conversation"><One k="liveLang" /><One k="liveModel" /><One k="livePause" /><One k="liveInterrupt" /></Group>
    <Group title="Voices"><One k="voiceFa" note={voice && !packReady('fa') ? 'Get the Persian voice below to hear it' : undefined}><Hear lang="fa" /></One><One k="voiceEn" note={voice && !packReady('en') ? (packReady('fa') ? 'Speaks with Maya until you get the English voices below' : 'Get the English voices below to hear it') : undefined}><Hear lang="en" /></One><One k="voiceSpeed" /></Group>
    <Group id="packs" title="On this computer" note="Speech is recognised and spoken on your own devices.">{voice ? <div className="packs">{voice.packs.map((p) => <Pack key={p.id} p={p} removable />)}</div> : <div className="loading slim"><i /><i /></div>}
      <p className="set-note">Hearing: <a href="https://github.com/dkaraush/tinyasr" target="_blank" rel="noreferrer noopener">tinyasr</a> (GPL-3.0). Persian voice: powered by <a href="https://huggingface.co/mehdi-hf/tiny-ava" target="_blank" rel="noreferrer noopener">tiny-ava</a>, Mehdi Allahyari / OncillaAI (CC BY 4.0). English voices: <a href="https://huggingface.co/gradium/phonon-4.5m-en-9voices" target="_blank" rel="noreferrer noopener">Phonon</a> by Gradium (CC BY-NC 4.0). Avatar: <a href="https://github.com/joshkim456/visi" target="_blank" rel="noreferrer noopener">visi</a> (MIT).</p></Group></>;
}
