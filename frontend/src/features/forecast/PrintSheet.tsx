// Print patrol sheet (BUILD_SPEC.md 2.24, derived, not drawn): one A4 landscape page for one area. It exists in the page only while an area is open and a picture
// has been taken; on screen it is hidden, in print it is the only thing shown (styles/ground.css `.print-sheet`).
// shortcut: the map picture is the screen's map in the current mode (Sunlight tokens apply to the text and frame, not the picture); a Night picture prints dark.
import { createPortal } from 'react-dom';
import { LEVEL_FROM, LEVEL_WORD } from '../../ui/ground/Level';
import { stateName } from '../citizen/format';
import { actionLines, areaTitle, gridRefFor, hhmm, inWords, shortDate, LEVELS, type Action, type Area } from './model';
import { useTt } from './tt';
import { BrandMarkPaths } from '../../components/Brand';

/** What the map showed when the person asked to print: the canvas picture and the sheet frame's drawing (numbers and fixed letters only). */
export type PrintShot = { map: string; frame: string; frameBox: string };

export function PrintSheet({ area, date, issuedAt, actions, shot, archived }: { area: Area; date: string; issuedAt: string; actions: Action[]; shot: PrintShot | null; archived: boolean }) {
  const tt = useTt();
  if (!shot) return null;
  const lines = actionLines(area, actions), looks = area.look ?? [];
  return createPortal(
    <div className="print-sheet" data-testid="print-sheet">
      <header>
        <p className="ps-top"><svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" style={{ verticalAlign: '-4px', marginRight: 6, color: '#000' }}><BrandMarkPaths mono /></svg>{tt('forecast.print_top', 'TerraWatch patrol sheet')}</p>
        <h2>{areaTitle(area)} <span>{LEVEL_WORD[area.level]}</span></h2>
        <p>{stateName(area.state)} · {archived ? tt('forecast.print_example', 'past example') : tt('forecast.print_for', 'forecast for')} {shortDate(date)}, {tt('forecast.issued_at', 'issued')} {hhmm(issuedAt)}</p>
      </header>
      <div className="ps-cols">
        <div className="ps-map">
          <img src={shot.map} alt="" />
          <svg viewBox={shot.frameBox} aria-hidden="true" fontFamily="Atk, system-ui, sans-serif" dangerouslySetInnerHTML={{ __html: shot.frame }} />
        </div>
        <div className="ps-side">
          <h3>{tt('forecast.what_to_do', 'What to do')}</h3>
          {(lines.length ? lines : [tt('forecast.no_extra', 'Nothing extra from the forecast at this level.')]).map(x => <p key={x} className="ps-act">{x}</p>)}
          {looks.length > 0 && <>
            <h3>{tt('forecast.places_look', 'Places to look · 11 km squares')}</h3>
            <ol>{looks.map(l => <li key={l.cell_id}><b>{gridRefFor(area, l)}</b> {l.place?.name ?? tt('forecast.forest_square', 'Forest square')}<small>{l.inside ? `${l.inside.name}, ${l.inside.kind.toLowerCase()}` : tt('forecast.forest_land', 'forest land')} · {inWords(l.chance)}</small></li>)}</ol>
          </>}
          <h3>{tt('forecast.print_key', 'Levels')}</h3>
          <ul>{LEVELS.map(l => <li key={l}><b>{LEVEL_WORD[l]}</b> {LEVEL_FROM[l]}</li>)}</ul>
          <p className="ps-adv">{tt('forecast.print_adv', 'Advisory forecast. Confirm with field observations.')} {tt('forecast.print_data', 'It does not say where inside the area, how big or how long. Map: © OpenStreetMap contributors, Protomaps.')}</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
