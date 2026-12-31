import { useEffect, useRef } from 'react';
import { useApp } from '../lib/store';


const still = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
function css(name: string) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

function useCanvas(draw: (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void, deps: unknown[], pause = false) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d');
    if (!c || !g) return; // no background was chosen
    let raf = 0, w = 0, h = 0, seen = true;
    const size = () => { const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); w = r.width; h = r.height; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); if (still() || pause) { g.clearRect(0, 0, w, h); draw(g, w, h, 1.2); } };
    const loop = (t: number) => { raf = 0; if (!seen || document.hidden) return; g.clearRect(0, 0, w, h); draw(g, w, h, t / 1000); raf = requestAnimationFrame(loop); };
    const start = () => { if (!raf && !still() && !pause) raf = requestAnimationFrame(loop); };
    const ro = new ResizeObserver(size), io = new IntersectionObserver(([e]) => { seen = !!e?.isIntersecting; if (seen) start(); });
    ro.observe(c); io.observe(c); size(); start();
    document.addEventListener('visibilitychange', start);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', start); };
  }, deps);
  return ref;
}

/** The living background of a new chat. Typing sends a faint ripple outwards, never more than one every so often. */
const pulses: { at: number; force: number }[] = [];
export const pluck = (force = 1) => { const at = performance.now() / 1000, last = pulses[pulses.length - 1]; if (last && at - last.at < 0.9) return; pulses.push({ at, force }); if (pulses.length > 4) pulses.shift(); };

export function WeaveField() {
  const accent = useApp((s) => s.settings.accent), theme = useApp((s) => s.settings.theme), kind = useApp((s) => s.settings.background), motion = useApp((s) => s.settings.motion);
  const mouse = useRef({ x: -999, y: -999, px: 0, py: 0 });
  const born = useRef(performance.now() / 1000), hold = useRef<{ y: number; w: number; h: number } | null>(null);
  useEffect(() => {
    const f = (e: PointerEvent) => { mouse.current.x = e.clientX; mouse.current.y = e.clientY; };
    addEventListener('pointermove', f, { passive: true });
    return () => removeEventListener('pointermove', f);
  }, []);
  const ref = useCanvas((g, w, h, t) => {
    const box = g.canvas.getBoundingClientRect(), m = mouse.current;
    m.px += (m.x - box.left - m.px) * 0.022; m.py += (m.y - box.top - m.py) * 0.022;
    const brand = css('--accent'), ink = css('--ink'), now = performance.now() / 1000, open = still() ? 1 : Math.min(1, (now - born.current) / 2.2), e = 1 - (1 - open) ** 3;
    if (kind === 'dots') {
      for (let y = 14; y < h; y += 28) for (let x = 14; x < w; x += 28) {
        const d = Math.hypot(x - m.px, y - m.py), near = Math.max(0, 1 - d / 150);
        g.globalAlpha = (0.1 + near * 0.6) * e; g.fillStyle = near > 0.05 ? brand : ink;
        g.beginPath(); g.arc(x, y, 1 + near * 1.6, 0, 7); g.fill();
      }
      g.globalAlpha = 1; return;
    }
    // Loose on both sides, gathered through the composer in the middle like yarn through a loom.
    // In Live they let go of the message box and glide down to the one the avatar stands behind.
    const found = (document.querySelector('.stage > .talk:not(.is-mini) .live-box') ?? document.querySelector('.home .composer'))?.getBoundingClientRect(), at = found && { y: found.top + found.height / 2, w: found.width, h: found.height }, was = hold.current, k = still() || !was ? 1 : 0.07;
    if (at) hold.current = was ? { y: was.y + (at.y - was.y) * (Math.abs(at.y - was.y) < 90 ? 1 - (1 - k) * Math.min(1, Math.abs(at.y - was.y) / 90) : k), w: was.w + (at.w - was.w) * k, h: was.h + (at.h - was.h) * k } : at;
    const anchor = hold.current && { top: hold.current.y - hold.current.h / 2, width: hold.current.w, height: hold.current.h };
    const cy = anchor ? anchor.top - box.top + anchor.height / 2 : h * 0.5, half = anchor ? anchor.width / 2 : w * 0.25, gate = anchor ? anchor.height * 0.36 : 40;
    // On a phone there is no room beside the box, so the threads run down the screen instead.
    const tall = w < 700, n = tall ? 15 : 23, along = tall ? (anchor?.height ?? 90) / 2 : half, spread = tall ? w * 1.15 : h * 0.98, mouth = tall ? w * 0.34 : gate, mid = tall ? w / 2 : cy;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1) - 0.5, hot = i % 6 === 2;
      for (const side of [-1, 1]) {
        const from = (tall ? cy : w / 2) + side * along, reach = Math.max(120, tall ? (side < 0 ? from - 84 : h - from) : w / 2 - half), len = reach * e;
        g.beginPath();
        for (let d = 0; d <= len; d += 9) {
          const q = d / reach, a = from + side * d, loose = q * q * (3 - 2 * q);
          let c = mid + u * mouth * 2 + u * (spread - mouth * 2) * loose;
          c += Math.sin(q * 4.2 + t * 0.2 + i * 1.7 + side) * 17 * loose + Math.sin(q * 9 - t * 0.26 + i) * 4 * loose;
          for (const p of pulses) { const age = now - p.at; if (age < 4) { const front = age * 0.34; c += Math.sin((q - front) * 15 + i * 0.5) * 3.4 * p.force * Math.exp(-(((q - front) * 4.5) ** 2)) * (1 - age / 4) * Math.min(1, age * 2.5); } }
          const x = tall ? c : a, y = tall ? a : c, r = Math.hypot(x - m.px, y - m.py), push = r < 210 ? (1 - (r / 210) ** 2) ** 2 * 11 * loose : 0, soft = (n: number) => n / (Math.abs(n) + 48);
          const px = tall ? x + soft(x - m.px) * push : x, py = tall ? y : y + soft(y - m.py) * push;
          d === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
        }
        const fade = tall ? g.createLinearGradient(0, from, 0, from + side * reach) : g.createLinearGradient(from, 0, from + side * reach, 0), c = hot ? brand : ink;
        fade.addColorStop(0, `color-mix(in srgb, ${c} ${hot ? 90 : 34}%, transparent)`); fade.addColorStop(0.55, `color-mix(in srgb, ${c} ${hot ? 50 : 17}%, transparent)`); fade.addColorStop(1, `color-mix(in srgb, ${c} 0%, transparent)`);
        g.strokeStyle = fade; g.lineWidth = hot ? 1.5 : 1; g.stroke();
      }
    }
  }, [accent, theme, kind, motion]);
  return kind === 'none' ? null : <canvas ref={ref} className="weave-field" aria-hidden />;
}
