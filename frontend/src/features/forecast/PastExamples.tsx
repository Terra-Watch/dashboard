// Past examples (BUILD_SPEC.md 2.6, concept A L110-124, L881-885, L896-897, L974): archived days chosen because forecast and detections agreed.
// On the desk a text button in the context bar opens a popover; on a phone the same list is a block at the end of the reading.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Acts, Block, Btn, Lim } from '../../ui/ground/Reading';
import { dayMonthYear, type ExampleItem } from './model';

const NOTE = 'Examples are chosen because forecast and detections agreed well; a typical active day did less well. The live forecast never shows example data.';

export function PastExamplesMenu({ items, currentKey, onPick }: { items: ExampleItem[]; currentKey: string | null; onPick: (item: ExampleItem) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const arrows = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const its = Array.from(box.current?.querySelectorAll<HTMLElement>('button.it') ?? []), at = its.indexOf(document.activeElement as HTMLElement);
    e.preventDefault(); its[Math.min(its.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  return (
    <span ref={box} style={{ position: 'relative', display: 'inline-flex' }}>
      <button ref={trigger} type="button" className="tbtn" id="exBtn" aria-expanded={open} aria-controls="exPop" aria-pressed={currentKey !== null ? true : undefined} onClick={() => setOpen(v => !v)}>
        {t('forecast.past_examples', 'Past examples')}
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      <div className={`pop${open ? ' open' : ''}`} id="exPop" role="dialog" aria-label={t('forecast.past_examples', 'Past examples')} style={{ left: 0, top: 'calc(100% + 6px)' }} onKeyDown={arrows}>
        <h4>{t('forecast.past_examples_h', 'Past examples, archived')}</h4>
        {items.map(item => (
          <button key={item.key} type="button" className="it" aria-current={item.key === currentKey ? 'true' : undefined} onClick={() => { setOpen(false); onPick(item); }}>
            <span>{dayMonthYear(item.date)}<small>{item.sub}</small></span>
          </button>
        ))}
        <p>{t('forecast.past_note_menu', NOTE)}</p>
      </div>
    </span>
  );
}

/** The phone's version: a block at the end of the reading. */
export function PastExamplesBlock({ items, onPick }: { items: ExampleItem[]; onPick: (item: ExampleItem) => void }) {
  const { t } = useTranslation();
  if (!items.length) return null;
  return (
    <Block label={t('forecast.past_examples_h', 'Past examples, archived')} className="phone-only">
      <Acts>{items.map(item => <Btn key={item.key} onClick={() => onPick(item)}>{dayMonthYear(item.date)}</Btn>)}</Acts>
      <Lim>{t('forecast.past_note_block', 'Chosen because forecast and detections agreed well; a typical active day did less well. The live forecast never shows example data.')}</Lim>
    </Block>
  );
}
