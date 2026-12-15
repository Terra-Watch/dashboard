// One toast at a time, 2600 ms (BUILD_SPEC.md 2.13, concept A L165-166, L946). `toast(text)` from anywhere; mount `<Toast />` once inside the positioned stage.
// The sentence is announced through a hidden live region that is always present; the visible box is for the eyes only.
import { useSyncExternalStore } from 'react';

const SHOWN_MS = 2600;
let current: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

/** Shows `text`; a new toast replaces the old one and restarts the clock. */
export function toast(text: string): void {
  clearTimeout(timer);
  current = text; emit();
  timer = setTimeout(() => { current = null; emit(); }, SHOWN_MS);
}
/** Clears it now (tests, route changes). */
export function clearToast(): void { clearTimeout(timer); current = null; emit(); }

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function Toast() {
  const text = useSyncExternalStore(subscribe, () => current, () => null);
  return (
    <>
      <p className="vh" role="status">{text ?? ''}</p>
      <div className={`toast${text ? ' on' : ''}`} aria-hidden="true">{text}</div>
    </>
  );
}
