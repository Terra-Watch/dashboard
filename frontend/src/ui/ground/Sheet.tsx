// The reading's frame (BUILD_SPEC.md 2.20, concept A L315-324): the grid cell on a desk, the bottom sheet on a phone.
// On a phone it peeks (168 px, Around me 216 px) and opens (66 vh) from a 22 px handle; the ground section shows above the reading only when it is open.
// The handle has no effect on a desk (CSS hides it).
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { usePhone } from './Shell';

type Props = {
  children: ReactNode;
  /** The ground section for the phone; drawn only on a phone with the sheet open. On a desk the screen places it in the grid itself. */
  section?: ReactNode;
  /** 'tall' is the Around me peek (216 px). */
  peek?: 'normal' | 'tall';
  open?: boolean; onOpenChange?: (open: boolean) => void;
  label?: string;
};

const SWIPE_PX = 30;

export function Sheet({ children, section, peek = 'normal', open: controlled, onOpenChange, label = 'Reading' }: Props) {
  const phone = usePhone();
  const [own, setOwn] = useState(false);
  const open = controlled ?? own;
  const set = (value: boolean) => { setOwn(value); onOpenChange?.(value); };
  const handle = useRef<HTMLButtonElement>(null);
  const from = useRef<number | null>(null);

  // shortcut: swipe is a plain up or down travel of 30 px on the handle; no velocity, no dragging the sheet with the finger.
  const swiped = useRef(false);   // a swipe must not also count as a click
  const down = (e: PointerEvent<HTMLButtonElement>) => { from.current = e.clientY; swiped.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const up = (e: PointerEvent) => {
    if (from.current === null) return;
    const dy = e.clientY - from.current; from.current = null;
    if (Math.abs(dy) >= SWIPE_PX) swiped.current = true;
    if (dy <= -SWIPE_PX && !open) set(true); else if (dy >= SWIPE_PX && open) set(false);
  };
  const click = () => { if (swiped.current) { swiped.current = false; return; } set(!open); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && open && phone) { set(false); handle.current?.focus(); } };

  return (
    <aside id="insp" className={open ? 'open' : undefined} data-peek={peek} aria-label={label} onKeyDown={key}>
      <button ref={handle} type="button" className="handle" aria-expanded={open} aria-label="Show more of the reading" onClick={click} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; }}><i /></button>
      {phone && open && section}
      {children}
    </aside>
  );
}
