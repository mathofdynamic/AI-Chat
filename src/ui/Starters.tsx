import { motion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ease } from './base';
import { fillComposer } from './Composer';

/** Every small answer starts and ends in the same resting pose, so it can stop after any run without a jump. */
const PLAY = 2600, EVERY = 5200, SHOWN = 4;

/** A timer that really runs. */
function Clock() {
  const [left, setLeft] = useState(18 * 60 + 42);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setLeft((s) => (s > 1 ? s - 1 : 25 * 60)); }, 1000); return () => clearInterval(t); }, []);
  return <span className="st-clock"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" /><circle className="v" cx="50" cy="50" r="44" pathLength={1} style={{ strokeDasharray: `${left / 1500} 1` }} /></svg><b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b></span>;
}
const CURVE = 'M0 58C22 54 32 40 52 44S84 60 104 46 134 15 154 18 176 30 190 14';
const STARTERS: { title: string; ask: string; art: ReactNode }[] = [
  { title: 'Help me decide', ask: 'Help me choose between two job offers. Let me weigh what matters to me.', art: <span className="st-weigh"><span>Offer A<b className="a" /></span><i className="a" /><span>Offer B<b className="b" /></span><i className="b" /></span> },
  { title: 'Plan it with me', ask: 'Plan a 3-day trip to Shiraz with times, food and a budget I can adjust.', art: <span className="st-day"><u /><span><b>09:00</b>Pink Mosque</span><span><b>13:00</b>Vakil Bazaar</span><span><b>17:30</b>Hafezieh</span></span> },
  { title: 'Build a small tool', ask: 'Build me a custom component: a pomodoro timer with a calm animation and a daily count.', art: <Clock /> },
  { title: 'Explain my data', ask: 'I will paste some numbers. Find the story in them and show it with charts.', art: <span className="st-data"><b>+18%</b><small>since March</small><svg viewBox="0 0 200 74" preserveAspectRatio="none"><defs><linearGradient id="st-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.4" /><stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs><path d={`${CURVE}L200 6V74H0z`} fill="url(#st-fill)" /><path className="l" d={`${CURVE}L200 6`} /></svg></span> },
  { title: 'Teach me something', ask: 'Teach me how black holes form, then quiz me on it.', art: <span className="st-quiz"><u /><span>Its colour</span><span>Its gravity<svg viewBox="0 0 16 16"><path pathLength={1} d="M3.5 8.5l3 3 6-7" /></svg></span><span>Its spin</span></span> },
  { title: 'Challenge my idea', ask: 'I have a business idea. Ask me about it, then tell me honestly where it is weak.', art: <span className="st-talk"><span>It delivers in 10 minutes.</span><span>Who pays for that speed?</span></span> },
];
/** Each new chat deals the next cards, so all of them come by. */
let dealt = 0;

/** Small finished answers, dealt from under the message box. Pointing at one shows its full text in the box; clicking puts it there to edit. */
export function Starters({ onPeek }: { onPeek: (ask: string | undefined) => void }) {
  const [hand] = useState(() => Array.from({ length: SHOWN }, (_, i) => STARTERS[(dealt + i) % STARTERS.length]!));
  const [playing, setPlaying] = useState<number[]>([]), over = useRef(false), away = useRef(0);
  const play = (i: number) => setPlaying((p) => (p.includes(i) ? p : [...p, i]));
  const peek = (i: number) => { clearTimeout(away.current); over.current = true; play(i); onPeek(hand[i]!.ask); };
  const leave = () => { clearTimeout(away.current); away.current = window.setTimeout(() => { over.current = false; onPeek(undefined); }, 140); };
  useEffect(() => {
    let turn = 0;
    // One at a time takes a quiet turn, but never while someone is pointing at them or writing.
    const loop = setInterval(() => { if (over.current || document.hidden || !document.querySelector('.home .editor.is-empty')) return; play(turn); turn = (turn + 1) % SHOWN; }, EVERY);
    return () => { dealt = (dealt + 2) % STARTERS.length; clearInterval(loop); clearTimeout(away.current); };
  }, []);
  return (
    <div className="starters" role="group" aria-label="Examples to start from" onPointerLeave={leave}>{hand.map((s, i) => {
      const d = i - (SHOWN - 1) / 2;
      return <motion.button type="button" key={s.title} className={playing.includes(i) ? 'does-play' : ''} aria-label={`${s.title}: ${s.ask}`} style={{ '--d': d, '--far': d * d } as CSSProperties}
        initial={{ opacity: 0, y: -130, x: d * -46 }} animate={{ opacity: 1, y: 0, x: 0 }} exit={{ opacity: 0, y: -190, x: d * -46, transition: { duration: 0.5, delay: (SHOWN - 1 - i) * 0.03, ease: [0.5, 0, 0.3, 1], opacity: { duration: 0.2, delay: 0.3 } } }} transition={{ duration: 0.95, delay: 0.35 + i * 0.08, ease, opacity: { duration: 0.35, delay: 0.35 + i * 0.08 } }}
        onPointerEnter={(e) => { if (e.pointerType !== 'touch') peek(i); }} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) peek(i); }} onBlur={leave} onClick={() => fillComposer(s.ask)}>
        <strong>{s.title}</strong><span className="st-art" aria-hidden>{s.art}</span>{playing.includes(i) && <Timer end={() => setPlaying((p) => p.filter((x) => x !== i))} />}
      </motion.button>;
    })}</div>
  );
}
function Timer({ end }: { end: () => void }) { useEffect(() => { const t = setTimeout(end, PLAY + 60); return () => clearTimeout(t); }, []); return null; }
