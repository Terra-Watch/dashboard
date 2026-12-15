import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Swatch, type SwatchKind } from '../../ui/ground/Level';

type Status = 'built' | 'replay' | 'illus';
const STATUS_WORD: Record<Status, string> = { built: 'Built', replay: 'Replay only', illus: 'Illustrative' };

/** The status word in its box: solid ink, dashed archive style, or grey. The word carries the meaning. */
export function St({ s }: { s: Status }) {
  const { t } = useTranslation();
  return <span className={`pb-st ${s}`}>{t(`landing.v7.st_${s}`, STATUS_WORD[s])}</span>;
}

const LEVELS: [SwatchKind, string, string][] = [['extreme', 'Extreme', '60% or more'], ['high', 'High', '30% or more'], ['moderate', 'Moderate', '10% or more'], ['none', 'None', 'under 10%']];
const TRUST: [string, string, string][] = [
  ['tested', 'Tested on a year it did not learn from', 'The forecast and the spread outlook were tested on 2025, a year the models were not trained on.'],
  ['sat', 'Checked against satellites, not the ground', 'The truth is satellite data, not a field-checked map. A level is a ranking that helps staff choose where to look; it is not a promise.'],
  ['one', 'One archived fire, as an example', 'On one archived fire in Karnataka, the outlook’s top band held 79% of the 6.2 km² that burned. One fire shows how to read the outlook; it is not a test result.'],
  ['stations', 'Stations are not tested in the field', 'The station network has been tested in simulation only. When stations exist, a reading will be a prompt for a person to check, not a fire.'],
];
const NOT: [string, string][] = [
  ['verify', 'It never verifies a fire, assigns a crew, dispatches or announces. A person does each of these, and model output never changes a status, an assignment or a notice.'],
  ['when', 'It does not say when a fire will arrive, how big it will be or how long it will burn.'],
  ['drop', 'It does not drop satellite detections. Every detection is kept and shown in a group with its reason in words; groups only sort.'],
  ['public', 'It does not show the public anything staff have not verified.'],
  ['call', 'It does not replace an emergency call. If anyone is in danger, call 112 first.'],
];

/** The four numbered sections of the sheet: a label column and a text column, rows split by rules. */
export function Sections() {
  const { t } = useTranslation();
  const head = (n: number, key: string, title: string, sub: string) => (
    <header><p className="n">{n}</p><h2 id={`pb-s${n}`}>{t(`landing.v7.${key}.h`, title)}</h2><p className="lim">{t(`landing.v7.${key}.sub`, sub)}</p></header>
  );
  return (
    <div className="pb-doc">
      <section className="pb-sec" aria-labelledby="pb-s1">
        {head(1, 's1', 'What it tells you for tomorrow', 'For a forest officer planning the next day’s patrols.')}
        <div className="body cols">
          <ul className="rows">
            <li>
              <h3>{t('landing.v7.s1.a_h', 'A level for every forest area')}<St s="built" /></h3>
              <p>{t('landing.v7.s1.a', 'The level ranks the areas of your state for the next day. Each level carries a calibrated chance that a fire is detected in the area.')}</p>
              <table className="lv">
                <thead><tr><th scope="col">{t('landing.v7.s1.th1', 'Level')}</th><th scope="col">{t('landing.v7.s1.th2', 'Chance of a fire detected next day')}</th></tr></thead>
                <tbody>{LEVELS.map(([id, word, from]) => <tr key={id}><td className="w"><Swatch kind={id} />{t(`landing.v7.lvl_${id}`, word)}</td><td className="c">{t(`landing.v7.from_${id}`, from)}</td></tr>)}</tbody>
              </table>
            </li>
            <li>
              <h3>{t('landing.v7.s1.b_h', 'Places to look first')}<St s="built" /></h3>
              <p>{t('landing.v7.s1.b', 'Inside an area, the forest cells with the highest chance, each named by the nearest village.')}</p>
            </li>
          </ul>
          <ul className="rows">
            <li>
              <h3>{t('landing.v7.s1.c_h', 'Where a burning fire may go')}<St s="replay" /></h3>
              <p>{t('landing.v7.s1.c', 'The spread outlook ranks the forest cells within 8 km that are most likely to burn in the next one to two days, in three bands: Most likely, Likely, Possible. It is a ranking of where, not a time and not a probability. Today it replays four archived fires of 2025; it does not run on live fires.')}</p>
              <figure className="pic">
                <img src="/landing/outlook-chhuipani.jpg" width={704} height={368} loading="lazy" alt={t('landing.v7.s1.pic_alt', 'Spread outlook map of an archived fire near Chhuipani, Odisha: bands of forest cells marked Most likely, Likely and Possible around the detected fire.')} />
                <figcaption className="lim">{t('landing.v7.s1.pic_cap', 'Archived fire near Chhuipani, Odisha, 5 March 2025, as the outlook ranked it then. Picture from the product’s spread outlook screen.')}</figcaption>
              </figure>
            </li>
          </ul>
        </div>
      </section>

      <section className="pb-sec" aria-labelledby="pb-s2">
        {head(2, 's2', 'How far to trust it', 'What was checked, and against what.')}
        <div className="body"><ul className="rows g2">{TRUST.map(([id, h, p]) => <li key={id}><h3>{t(`landing.v7.s2.${id}_h`, h)}</h3><p>{t(`landing.v7.s2.${id}`, p)}</p></li>)}</ul></div>
      </section>

      <section className="pb-sec" aria-labelledby="pb-s3">
        {head(3, 's3', 'What it does not do', 'Software suggests; people decide.')}
        <div className="body"><ul className="rows g2">{NOT.map(([id, p]) => <li key={id} className="mk"><i aria-hidden="true" /><p>{t(`landing.v7.s3.${id}`, p)}</p></li>)}</ul></div>
      </section>

      <section className="pb-sec" aria-labelledby="pb-s4" id="access">
        {head(4, 's4', 'Who it is for', 'Staff see only the states they are assigned to, and every access is written to an audit log.')}
        <div className="body pbwho">
          <div><h3>{t('landing.v7.s4.a_h', 'Forest department officers')}</h3><p>{t('landing.v7.s4.a', 'Ask for access for your state. An administrator sets up your state and the roles of your staff.')}</p><div className="acts"><Link className="btn pri" to="/request-access">{t('landing.v7.request', 'Request access')}</Link></div></div>
          <div><h3>{t('landing.v7.s4.b_h', 'Rangers and the control room')}</h3><p>{t('landing.v7.s4.b', 'Sign in with the account your department gave you. The installed app opens on your own workspace.')}</p><div className="acts"><Link className="btn" to="/login">{t('app.signin', 'Sign in')}</Link></div></div>
          <div><h3>{t('landing.v7.s4.c_h', 'Citizens')}</h3><p>{t('landing.v7.s4.c', 'Report smoke or fire with place, time and photos. Staff check every report before anything is announced. See verified fire areas near you.')}</p><div className="acts"><Link className="btn" to="/login?next=/citizen/report">{t('landing.hero.report', 'Report a fire')}</Link></div></div>
        </div>
      </section>
    </div>
  );
}
