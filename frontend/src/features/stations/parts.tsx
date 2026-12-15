// Pieces of the Stations reading (BUILD_SPEC.md 2.22, 2.25; concept A L1118-1129). Status is a mark and a word, never colour alone.
import { useTranslation } from 'react-i18next';
import { Note } from '../../ui/ground/Reading';
import { ageLabel, fmt, soundName, type SoundEvent, type Station } from './model';

type MarkKind = 'ok' | 'chk' | 'gap';
/** The 26 px row mark: filled square (reporting), dashed blue diamond (a check), hatched square (silent). */
export function StationMark({ kind }: { kind: MarkKind }) {
  return (
    <svg className="brg" viewBox="-11 -11 22 22" aria-hidden="true">
      {kind === 'ok' && <rect x="-5" y="-5" width="10" height="10" fill="var(--c-ink)" />}
      {kind === 'chk' && <rect x="-5" y="-5" width="10" height="10" transform="rotate(45)" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" />}
      {kind === 'gap' && <rect x="-5" y="-5" width="10" height="10" fill="url(#sp-look)" stroke="var(--c-ink)" />}
    </svg>
  );
}

/** Link status as a chip with a leading mark (2.25): filled = reporting, open = late, hatched = silent or never heard. */
export function StatusChip({ s }: { s: Pick<Station, 'status' | 'age_s'> }) {
  const { t } = useTranslation();
  const word = s.status === 'online' ? t('stations.online', 'Online') : s.status === 'late' ? t('stations.late', 'Late') : s.status === 'never' ? t('stations.never', 'Never heard') : t('stations.offline', 'Offline');
  const age = ageLabel(s.age_s);
  return (
    <span className="chip">
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><rect x=".5" y=".5" width="7" height="7" fill={s.status === 'online' ? 'var(--c-ink)' : s.status === 'late' ? 'none' : 'url(#sp-look)'} stroke="var(--c-ink)" /></svg>
      <b>{word}</b>{age && s.status !== 'online' ? ` · ${t('stations.heard_ago', { age, defaultValue: 'heard {{age}} ago' })}` : ''}
    </span>
  );
}

/** The figures of one station as rows of label and value. PM2.5 is told against the station's own normal; nothing is a score. */
export function Readings({ s }: { s: Station }) {
  const { t } = useTranslation();
  return (
    <dl className="kv">
      <dt>{t('stations.pm25', 'PM2.5 (smoke particles)')}</dt>
      <dd>{fmt(s.pm25, 0, ' µg/m³')}{s.pm25_vs_normal !== null ? ` · ${t('stations.vs_normal', { x: s.pm25_vs_normal.toFixed(1), normal: fmt(s.pm25_normal, 0), defaultValue: '{{x}}× this station\'s normal (about {{normal}})' })}` : ` · ${t('stations.no_normal', 'No normal yet for this station')}`}</dd>
      <dt>{t('stations.pm10', 'PM10')}</dt><dd>{fmt(s.pm10, 0, ' µg/m³')}</dd>
      <dt>{t('stations.temp', 'Temperature')}</dt><dd>{fmt(s.temp_c, 1, ' °C')}</dd>
      <dt>{t('stations.humidity', 'Humidity')}</dt><dd>{fmt(s.humidity_pct, 0, ' %')}</dd>
    </dl>
  );
}

/** What the station's microphone classifier reported in the last 24 h. A prompt to check, not a person's report. */
export function Sounds({ items }: { items: SoundEvent[] }) {
  const { t } = useTranslation();
  if (!items.length) return null;
  return (
    <section className="blk" aria-label={t('stations.sounds', 'What it heard')}>
      <h3>{t('stations.sounds', 'What it heard')}</h3>
      <Note>{t('stations.sounds_note', 'A sound classifier on the station, not a person: a prompt to check. It can be wrong.')}</Note>
      <ul className="lim" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        {items.slice(0, 6).map(e => <li key={e.at + e.kind}><b>{t(`stations.sound_${e.kind}`, soundName(e.kind))}</b> · {e.confidence} % {t('stations.sure', 'sure')} · {new Date(e.at).toLocaleString()}</li>)}
      </ul>
    </section>
  );
}
