import '@fontsource-variable/geist/index.css';
import '@fontsource-variable/geist-mono/index.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/newsreader/index.css';
import '@fontsource-variable/vazirmatn/index.css';
import 'katex/dist/katex.min.css';
import 'katex-in-chat/katex.min.css';
import 'streamdown/styles.css';
import './app.css';
import './genui/genui.css';
import './files/files.css';
import './live/live.css';
import './ui/more.css';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Menu, PanelLeft, SquarePen, X } from 'lucide-react';
import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { boot, dismiss, get, go, set, stop, useApp } from './lib/store';
import { ease, IconBtn, useMedia } from './ui/base';
import { Canvas, Gallery, Home, Palette } from './ui/Pages';
import { NewProject, ProjectView } from './ui/Project';
import { SettingsView } from './ui/Settings';
import { Sidebar, ThreadMenu } from './ui/Sidebar';
import { ThreadView } from './ui/Thread';
import { Guard } from './ui/Guard';
import { Thinker } from './ui/Thinker';
import { LivePanel } from './files/Cards';
import { FilesPage } from './files/Files';
import { WorkPanel, WorkView } from './files/Work';
import { LiveStage } from './live/Live';
import { Notices } from './ui/Notify';
import { SchedulePage } from './ui/Schedule';
import { MemoryPage } from './ui/Memory';

function useLook() {
  const s = useApp((x) => x.settings), ready = useApp((x) => x.ready), sysDark = useMedia('(prefers-color-scheme: dark)');
  useEffect(() => {
    if (!ready) return;
    const r = document.documentElement, dark = s.theme === 'dark' || (s.theme === 'system' && sysDark);
    if (r.classList.contains('dark') !== dark) { r.classList.add('switching'); r.classList.toggle('dark', dark); setTimeout(() => r.classList.remove('switching'), 500); }
    const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(s.accent.slice(i, i + 2), 16) / 255) as [number, number, number], lum = 0.2126 * cr ** 2.2 + 0.7152 * cg ** 2.2 + 0.0722 * cb ** 2.2;
    // A near-black accent would vanish on a dark page, so there it becomes the light ink.
    const flip = dark && lum < 0.03;
    r.style.setProperty('--brand', flip ? '#e8ebf2' : s.accent);
    r.style.setProperty('--on-accent', flip || lum > 0.42 ? '#0b0d12' : '#ffffff');
    r.style.setProperty('--size', `${s.textSize}px`);
    Object.assign(r.dataset, { font: s.font, density: s.density, bubbles: s.bubbles, motion: s.motion });
    localStorage.aichat = JSON.stringify({ theme: s.theme, accent: s.accent });
  }, [s, ready, sysDark]);
}
function useKeys() {
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (!mod) return;
      const run = k === 'k' ? () => set({ palette: !get().palette }) : k === 'o' && e.shiftKey ? () => go('/') : k === 'b' && !e.shiftKey ? () => { const v = !get().sidebar; localStorage.aichatSidebar = v ? '1' : '0'; set({ sidebar: v }); } : k === ',' ? () => go('/settings') : k === '.' ? () => void stop(Object.keys(get().live)) : null;
      if (run) { e.preventDefault(); run(); }
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
}

function App() {
  useLook(); useKeys();
  const ready = useApp((s) => s.ready), offline = useApp((s) => s.offline), path = useApp((s) => s.path), sidebar = useApp((s) => s.sidebar), drawer = useApp((s) => s.drawer), canvas = useApp((s) => s.canvas), work = useApp((s) => s.work), toasts = useApp((s) => s.toasts), motionPref = useApp((s) => s.settings.motion), talking = useApp((s) => !!s.talk);
  // The link to the secure address asks for Live right away.
  useEffect(() => { if (ready && new URLSearchParams(location.search).has('live')) set({ talk: path.startsWith('/c/') ? { threadId: path.split('/')[2]! } : {} }); else if (ready && new URLSearchParams(location.search).has('dictate')) set({ talk: { setup: 'dictate' } }); }, [ready]);
  const phone = useMedia('(max-width: 860px)'), [, area, id] = path.split('/'), thread = useApp((s) => (area === 'c' ? s.threads.find((t) => t.id === id) : undefined));
  const rail = !sidebar || !!canvas || !!work || area === 'settings' || area === 'f';
  useEffect(() => { document.title = thread?.title ? `${thread.title} · AI Chat` : 'AI Chat'; }, [thread?.title]);
  if (!ready) return <div className="boot"><Thinker mood="thinking" size={38} look="grid" />{offline && <p>Waiting for AI Chat to start on your computer</p>}</div>;
  const view = area === 'c' && id ? <ThreadView key={id} id={id} /> : area === 'p' && id === 'new' ? <NewProject /> : area === 'p' && id ? <ProjectView id={id} /> : area === 'files' ? <FilesPage /> : area === 'f' && id ? <WorkView key={id} id={id} page /> : area === 'schedule' ? <SchedulePage /> : area === 'memory' ? <MemoryPage at={id} /> : area === 'components' ? <Gallery /> : area === 'settings' ? <SettingsView tab={id} at={path.split('/')[3]} /> : <Home />;
  return (
    <MotionConfig reducedMotion={motionPref === 'reduced' ? 'always' : 'user'}>
      <div className={`app${phone ? ' phone' : ''}`}>
        {!phone && <Sidebar rail={rail} />}
        <AnimatePresence>{phone && drawer && <motion.div className="drawer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }} onClick={(e) => e.target === e.currentTarget && set({ drawer: false })}><motion.div initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ duration: 0.38, ease }}><Sidebar rail={false} /></motion.div></motion.div>}</AnimatePresence>
        <main className="main">
          <div className="stage">
            {(phone || thread) && <header className="topbar">{phone && <button type="button" className="icon-btn" aria-label="Open the sidebar" onClick={() => set({ drawer: true })}><Menu /></button>}{!phone && !sidebar && !canvas && !work && <IconBtn label="Open the sidebar (Ctrl B)" side="bottom" onClick={() => { localStorage.aichatSidebar = '1'; set({ sidebar: true }); }}><PanelLeft /></IconBtn>}
              {thread ? <ThreadMenu t={thread} button={({ toggle, ref, open }) => <button type="button" ref={ref} className="thread-title" aria-expanded={open} dir="auto" onClick={toggle}><motion.span key={thread.title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>{thread.title || 'New conversation'}</motion.span></button>} /> : <b className="thread-title">AI Chat</b>}
              {phone && <button type="button" className="icon-btn" aria-label="New chat" onClick={() => go('/')}><SquarePen /></button>}</header>}
            {!phone && !thread && !sidebar && area !== 'settings' && area !== 'f' && <div className="reopen"><IconBtn label="Open the sidebar (Ctrl B)" side="bottom" onClick={() => { localStorage.aichatSidebar = '1'; set({ sidebar: true }); }}><PanelLeft /></IconBtn></div>}
            <AnimatePresence mode="wait" initial={false}><motion.div key={area === 'settings' ? 'settings' : path} className="view" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.3 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}><Guard key={path}>{view}</Guard></motion.div></AnimatePresence>
            {talking && <Guard quiet onReset={() => set({ talk: null })}><LiveStage /></Guard>}
          </div>
          <AnimatePresence>{canvas && <Guard key="canvas" quiet onReset={() => set({ canvas: null })}><Canvas c={canvas} /></Guard>}</AnimatePresence>
          <AnimatePresence>{work && area !== 'f' && <WorkPanel key="work">{work.id ? <WorkView key={work.id} id={work.id} /> : work.live && <LivePanel {...work.live} />}</WorkPanel>}</AnimatePresence>
        </main>
        <Palette />
        <Notices />
        <div className="toasts" role="status">{offline && <div className="toast glass"><Thinker mood="thinking" size={14} look="grid" /><span>Reconnecting</span></div>}<AnimatePresence>{toasts.map((t) => <motion.div layout key={t.id} className={`toast glass${t.tone === 'bad' ? ' bad' : ''}`} initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.3, ease }}><span dir="auto">{t.text}</span>{t.undo && <button type="button" onClick={() => { t.undo!(); dismiss(t.id); }}>Undo</button>}<button type="button" aria-label="Close" onClick={() => dismiss(t.id)}><X /></button></motion.div>)}</AnimatePresence></div>
      </div>
    </MotionConfig>
  );
}
void boot();
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);
