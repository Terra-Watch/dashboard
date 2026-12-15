import { useState } from 'react';
import { applyTheme, readTheme, resolveTheme, type ThemeChoice, type ThemeMode } from '../theme';

const MODES: Array<{ id: ThemeMode; label: string }> = [{ id: 'day', label: 'Day' }, { id: 'night', label: 'Night' }, { id: 'sun', label: 'Sunlight' }];
const deviceIsDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;

/** Day, Night, Sunlight, and "Follow the device" (Night when the device is dark, Day otherwise; Sunlight is never automatic). Used by the account menu and More. */
export function LightControl() {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  const shown = resolveTheme(choice, deviceIsDark());
  const set = (next: ThemeChoice) => { setChoice(next); applyTheme(next); };
  return (
    <div>
      <div className="seg" role="group" aria-label="Light">
        {MODES.map(mode => <button key={mode.id} type="button" data-it aria-pressed={shown === mode.id} onClick={() => set(mode.id)}>{mode.label}</button>)}
      </div>
      <button type="button" data-it className="tg" aria-pressed={choice === 'system'} onClick={() => set(choice === 'system' ? shown : 'system')}><i aria-hidden="true" />Follow the device</button>
    </div>
  );
}
