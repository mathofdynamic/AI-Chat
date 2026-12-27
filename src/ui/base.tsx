import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import { LOGO } from './logos';

export const ease = [0.22, 1, 0.36, 1] as const;

/** Icon button with a quiet label on hover. */
export function Tip({ label, children, side = 'top' }: { label: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'right' }) {
  return <span className="tip" data-side={side}>{children}<span className="tip-text" role="tooltip">{label}</span></span>;
}
export function IconBtn({ label, side, className = '', ...p }: { label: string; side?: 'top' | 'bottom' | 'right' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <Tip label={label} side={side}><button type="button" aria-label={label} className={`icon-btn ${className}`} {...p} /></Tip>;
}

/** Glass menu that opens from its button, stays inside the screen, and works with the keyboard. */
export function Pop({ button, children, align = 'start', width, className = '', up }: {
  button: (o: { open: boolean; toggle: () => void; ref: React.RefObject<any>; id: string }) => ReactNode; children: (close: () => void) => ReactNode; align?: 'start' | 'end'; width?: number; className?: string; up?: boolean;
}) {
  const [open, set] = useState(false), anchor = useRef<HTMLElement>(null), menu = useRef<HTMLDivElement>(null), id = useId();
  const [at, place] = useState<{ left: number; top?: number; bottom?: number; max: number; up: boolean }>();
  useLayoutEffect(() => {
    if (!open) return;
    const move = () => {
      const r = anchor.current?.getBoundingClientRect(), w = menu.current?.offsetWidth ?? width ?? 220, h = menu.current?.scrollHeight ?? 300;
      if (!r) return;
      const below = innerHeight - r.bottom - 16, above = r.top - 16, rtl = getComputedStyle(anchor.current!).direction === 'rtl', goUp = up ? above > 430 || above > below : below < Math.min(h, 320) && above > below;
      const left = Math.max(8, Math.min((align === 'end') !== rtl ? r.right - w : r.left, innerWidth - w - 8));
      place(goUp ? { left, bottom: innerHeight - r.top + 6, max: above, up: true } : { left, top: r.bottom + 6, max: below, up: false });
    };
    move();
    const out = (e: PointerEvent) => { const t = e.target as Element; if (!menu.current?.contains(t) && !anchor.current?.contains(t) && !t.closest?.('.pop')) set(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); set(false); anchor.current?.focus(); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(menu.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a, input') ?? [])];
      if ((document.activeElement as HTMLInputElement)?.type === 'range') return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    };
    addEventListener('pointerdown', out); addEventListener('keydown', key, true); addEventListener('resize', move); addEventListener('scroll', move, true);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', key, true); removeEventListener('resize', move); removeEventListener('scroll', move, true); };
  }, [open, align, width, up]);
  return <>{button({ open, toggle: () => set(!open), ref: anchor, id })}{createPortal(<AnimatePresence>{open && (
    <motion.div ref={menu} id={id} className={`pop glass ${className}`} style={{ width, left: at?.left, top: at?.top, bottom: at?.bottom, maxHeight: at?.max, transformOrigin: at?.up ? 'bottom' : 'top' }}
      initial={{ opacity: 0, scale: 0.96, y: at?.up ? 8 : -8 }} animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.26, ease } }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.13 } }}>{children(() => set(false))}</motion.div>)}</AnimatePresence>, document.body)}</>;
}
export function Item({ icon, children, note, on, danger, ...p }: { icon?: ReactNode; note?: ReactNode; on?: boolean; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`item${danger ? ' danger' : ''}${on ? ' on' : ''}`} {...p}>{icon && <i>{icon}</i>}<span dir="auto">{children}{note && <small dir="auto">{note}</small>}</span>{on && <Check className="tick" />}</button>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    setTimeout(() => (box.current?.querySelector<HTMLElement>('[autofocus], input, textarea') ?? box.current)?.focus(), 30);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab' || !box.current) return;
      const f = [...box.current.querySelectorAll<HTMLElement>('button, input, textarea, a, select')].filter((x) => !x.hasAttribute('disabled'));
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1]?.focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0]?.focus(); }
    };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); back?.focus?.(); };
  }, [open]);
  return createPortal(<AnimatePresence>{open && (
    <motion.div className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.28 } }} exit={{ opacity: 0, transition: { duration: 0.16 } }} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div ref={box} tabIndex={-1} role="dialog" aria-modal aria-label={title} className={`modal${wide ? ' wide' : ''}`} initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.4, ease } }} exit={{ opacity: 0, y: 10, scale: 0.985, transition: { duration: 0.16 } }}>
        <header><h2>{title}</h2><IconBtn label="Close" side="bottom" onClick={onClose}><X /></IconBtn></header>{children}
      </motion.div></motion.div>)}</AnimatePresence>, document.body);
}

export const Btn = ({ kind = 'plain', className = '', ...p }: { kind?: 'plain' | 'main' | 'danger' | 'quiet' } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className={`btn ${kind} ${className}`} {...p} />;

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  const id = useId();
  return <div className="segmented" role="radiogroup" aria-label={label}>{options.map((o) => <button type="button" role="radio" aria-checked={value === o.id} key={o.id} onClick={() => onChange(o.id)}>{value === o.id && <motion.i layoutId={id} transition={{ duration: 0.36, ease }} />}<span>{o.label}</span></button>)}</div>;
}
export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; note?: string }[]; onChange: (v: T) => void; label: string }) {
  return <Pop align="end" width={250} button={({ toggle, ref, open }) => <button type="button" ref={ref} aria-label={label} aria-expanded={open} className="select" onClick={toggle}><span dir="auto">{options.find((o) => o.id === value)?.label ?? 'Choose'}</span><ChevronDown /></button>}>
    {(close) => options.map((o) => <Item key={o.id} on={o.id === value} note={o.note} onClick={() => { onChange(o.id); close(); }}>{o.label}</Item>)}</Pop>;
}
/** Runs a dangerous action only after a second, clear click. */
export function Confirm({ label, sure, onYes, icon }: { label: string; sure: string; onYes: () => void; icon?: ReactNode }) {
  const [ask, set] = useState(false);
  useEffect(() => { if (!ask) return; const t = setTimeout(() => set(false), 4000); return () => clearTimeout(t); }, [ask]);
  return <Btn kind={ask ? 'danger' : 'plain'} onClick={() => { if (ask) { set(false); onYes(); } else set(true); }}>{icon}{ask ? sure : label}</Btn>;
}
export const Logo = ({ id, size = 16 }: { id: string; size?: number }) => {
  const p = LOGO[id.split(':')[0]!];
  return p ? <svg className={`logo ${id.split(':')[0]}`} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden><path d={p} /></svg>
    : <svg className="logo" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="3.500" y="4" width="17" height="6.500" rx="2" /><rect x="3.500" y="13.500" width="17" height="6.500" rx="2" /><path d="M7 7.250h.01M7 16.750h.01" strokeLinecap="round" /></svg>;
};
export function useMedia(q: string) {
  const [v, set] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return v;
}
