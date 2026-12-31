import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, EyeOff, Quote } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage } from '../../shared/types';
import { rtlText } from '../genui/kit';
import { api, go, loadThread, pathOf, patchThread, siblings, useApp } from '../lib/store';
import { Btn, ease, IconBtn } from './base';
import { Composer } from './Composer';
import { Answer, UserMessage } from './Message';
import { Notes } from './Room';
import { summaryAt } from '../../shared/room';

const NONE: ChatMessage[] = [];
export function ThreadView({ id }: { id: string }) {
  const list = useApp((s) => s.messages[id]) ?? NONE, thread = useApp((s) => s.threads.find((t) => t.id === id)), live = useApp((s) => s.live), width = useApp((s) => s.settings.width), predict = useApp((s) => s.settings.predict);
  const [missing, setMissing] = useState(false), [quote, setQuote] = useState<string | null>(null), [far, setFar] = useState(false), [sel, setSel] = useState<{ x: number; y: number; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), stick = useRef(true), lastTop = useRef(0), shown = useRef('');
  useEffect(() => { setMissing(false); setQuote(null); void loadThread(id).then((ok) => setMissing(!ok)); }, [id]);

  const path = useMemo(() => pathOf(list, thread?.leaf ?? null), [list, thread?.leaf]);
  const rtl = useMemo(() => { const u = [...path].reverse().find((m) => m.role === 'user'); return !!u && rtlText(u.parts.filter((p) => p.type === 'text').map((p) => p.text).join(' ')); }, [path]);
  const running = useMemo(() => Object.entries(live).filter(([, t]) => t === id).map(([m]) => m), [live, id]);
  const last = path[path.length - 1], group = last?.role === 'assistant' && last.metadata.compare ? siblings(list, last).filter((m) => m.metadata.compare === last.metadata.compare) : [];

  const cut = useMemo(() => summaryAt(path), [path]), done = last?.role === 'assistant' && !running.length && last.metadata.status === 'done' && predict ? last.metadata.next : undefined;

  // Chats from before there were guesses get theirs when they are opened.
  const talk = useApp((s) => !!s.talk), asked = useRef('');
  useEffect(() => { if (!predict || talk || !last || last.role !== 'assistant' || running.length || last.metadata.status !== 'done' || last.metadata.next || last.metadata.guessed || asked.current === last.id) return; const t = setTimeout(() => { asked.current = last.id; void api(`/messages/${last.id}/next`, 'POST').catch(() => {}); }, 350); return () => clearTimeout(t); }, [last, running.length, predict, talk]);

  // Follow the answer down, unless the reader scrolled away.
  useEffect(() => {
    const b = box.current, c = inner.current;
    if (!b || !c) return;
    const o = new ResizeObserver(() => { if (stick.current) b.scrollTop = b.scrollHeight; });
    o.observe(c);
    return () => o.disconnect();
  }, [id, !list.length]);
  const count = path.length;
  useEffect(() => { if (last?.role === 'assistant' && running.includes(last.id)) { stick.current = true; box.current?.scrollTo({ top: 1e9, behavior: shown.current === id ? 'smooth' : 'instant' }); } shown.current = id; }, [count, id]);
  useEffect(() => {
    // A search result opens at its message.
    const to = new URLSearchParams(location.search).get('m');
    if (!to || !list.length) return;
    stick.current = false;
    const m = list.find((x) => x.id === to);
    if (m && !path.includes(m)) { let end = m; for (;;) { const k = list.filter((x) => x.parentId === end.id); if (!k.length) break; end = k[k.length - 1]!; } void patchThread(id, { leaf: end.id }); return; }
    history.replaceState(null, '', location.pathname);
    setTimeout(() => { const el = box.current?.querySelector(`[data-id="${to}"]`); el?.scrollIntoView({ block: 'center' }); el?.classList.add('found'); setTimeout(() => el?.classList.remove('found'), 2200); }, 80);
  }, [list.length > 0, thread?.leaf, location.search]);

  const select = () => setTimeout(() => {
    const s = getSelection(), text = s?.toString().trim() ?? '', node = s?.anchorNode?.parentElement;
    if (!s?.rangeCount || text.length < 3 || !node?.closest('.answer-body') || node.closest('input, textarea')) { setSel(null); return; }
    const r = s.getRangeAt(0).getBoundingClientRect();
    setSel({ x: Math.min(innerWidth - 80, Math.max(80, r.left + r.width / 2)), y: Math.max(60, r.top), text: text.slice(0, 1500) });
  }, 10);

  if (missing) return <div className="empty"><h2>This conversation is gone</h2><p>It was deleted, or it was a temporary chat.</p><Btn kind="main" onClick={() => go('/')}>Start a new one</Btn></div>;
  return (
    <div className={`thread w-${width}`}>
      <div ref={box} className="scroll" onPointerUp={select} onScroll={(e) => { const b = e.currentTarget, d = b.scrollHeight - b.scrollTop - b.clientHeight; if (d < 60) stick.current = true; else if (b.scrollTop < lastTop.current - 2) stick.current = false; lastTop.current = b.scrollTop; setFar(d > 260); if (sel) setSel(null); }}>
        <div ref={inner} className="column">
          {thread?.temporary && <p className="temp-note"><EyeOff />Temporary chat. It is deleted when AI Chat restarts, and it does not use your memories. <button type="button" onClick={() => void patchThread(id, { temporary: false })}>Keep it</button></p>}
          {!list.length && <div className="loading"><i /><i /><i /></div>}
          {path.flatMap((m, i) => {
            const all = siblings(list, m);
            if (m.role === 'user') return <UserMessage key={m.id} m={m} versions={all} busy={running.length > 0} />;
            if (m === last && group.length > 1) return <div key="compare" className="compare" style={{ '--n': group.length } as any}>{group.map((g) => <Answer key={g.id} m={g} versions={[]} live={!!live[g.id]} last={false} column picked={g.id === m.id} onPick={() => { if (g.id !== m.id && !getSelection()?.toString()) void patchThread(id, { leaf: g.id }); }} />)}</div>;
            const noted = i === cut, end = i === path.length - 1;
            return [<Answer key={m.id} m={m} versions={all} live={!!live[m.id]} last={end} noted={noted && end} />, ...(noted && !end ? [<Notes key="notes" m={m} busy={running.length > 0} />] : [])];
          })}
        </div>
      </div>
      <div className="dock">
        <AnimatePresence>{far && <motion.div className="to-end" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25, ease }}><IconBtn label="Go to the end" onClick={() => { stick.current = true; box.current?.scrollTo({ top: 1e9, behavior: 'smooth' }); }}><ArrowDown /></IconBtn></motion.div>}</AnimatePresence>
        <Composer threadId={id} parentId={last?.id ?? null} running={running} quote={quote} clearQuote={() => setQuote(null)} autoFocus rtl={rtl} ghost={done} stamp={last?.role === 'assistant' ? `${last.id} ${last.metadata.finishedAt ?? ''} ${cut < 0 ? '' : path[cut]!.metadata.compact!.at}` : ''} />
      </div>
      <AnimatePresence>{sel && <motion.button type="button" className="ask-sel glass" style={{ left: sel.x, top: sel.y }} initial={{ opacity: 0, y: 6, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%' }} transition={{ duration: 0.2 }} onPointerDown={(e) => { e.preventDefault(); setQuote(sel.text); setSel(null); getSelection()?.removeAllRanges(); }}><Quote />Ask about this</motion.button>}</AnimatePresence>
    </div>
  );
}
