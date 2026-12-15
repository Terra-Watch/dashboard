/** Day, Night and Sunlight (full contrast, for use in direct sun). `system` follows the device: Night when the device is dark, Day otherwise. Sunlight is never chosen automatically. */
export type ThemeChoice = 'system' | 'day' | 'night' | 'sun';
export type ThemeMode = Exclude<ThemeChoice, 'system'>;
export const THEME_KEY = 'tw_theme';

/** Old stored values `light` and `dark` (before the redesign) are read as Day and Night. */
export function parseTheme(value: string | null): ThemeChoice {
  if (value === 'light') return 'day';
  if (value === 'dark') return 'night';
  return value === 'day' || value === 'night' || value === 'sun' ? value : 'system';
}

export const resolveTheme = (choice: ThemeChoice, deviceIsDark: boolean): ThemeMode => (choice === 'system' ? (deviceIsDark ? 'night' : 'day') : choice);

export function readTheme(): ThemeChoice {
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return 'system'; }
}

/** `system` removes the override so the palette follows prefers-color-scheme. */
export function applyTheme(choice: ThemeChoice, announce = true): void {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', choice);
  try { if (choice === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, choice); } catch { /* private mode: the choice just lasts this visit */ }
  if (announce) window.dispatchEvent(new Event('tw-theme'));   // lets the map redraw in the new colours
}
