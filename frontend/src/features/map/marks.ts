// Map marks as HTML elements for MapLibre markers (BUILD_SPEC.md 2.23, concept A L168-187). Neutral: only fire meaning carries colour. Styles are in styles/ground.css.
const el = (tag: string, cls: string, text?: string): HTMLElement => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };

/** End of the ground section line, "X" or "X′". */
export const cutEnd = (label: string): HTMLElement => el('div', 'cutend', label);

/** A place to look: a flag with a name and a small line. A button, so it can be reached and read. */
export function flag(name: string, sub: string, onClick: () => void, selected = false): HTMLButtonElement {
  const b = el('button', `flag${selected ? ' sel' : ''}`) as HTMLButtonElement;
  b.type = 'button'; b.setAttribute('aria-label', `Place to look: ${name}`);
  const cloth = el('span', 'cloth', name); if (sub) cloth.append(el('small', '', sub));
  b.append(cloth, el('span', 'pole'));
  b.addEventListener('click', onClick);
  return b;
}

/** Grid reference of a 11 km square on the 2D sheet. */
export const gridRef = (text: string): HTMLElement => el('div', 'gref', text);

/** A satellite detection nobody has confirmed: a dashed blue diamond, always. */
export const detection = (): HTMLElement => el('div', 'det');

/** The person, after they tapped Locate. */
export function me(): HTMLElement { const m = el('div', 'me'); m.setAttribute('role', 'img'); m.setAttribute('aria-label', 'You'); return m; }

/** The ring round the person (concept A L1082-1085): 150 px, 36 ticks, an N and a sight line that turns to the chosen target. Lies on the map (MapMarker `flat`). */
export function ring(): HTMLElement {
  const wrap = el('div', 'brg-ring'); wrap.setAttribute('aria-hidden', 'true');
  const ink = 'var(--m-ink)', paper = 'var(--m-paper)';
  const ticks = Array.from({ length: 36 }, (_, i) => `<line y1="-${i % 9 === 0 ? 47 : 52}" y2="-57" transform="rotate(${i * 10})" stroke="${ink}" stroke-width="${i % 9 === 0 ? 2 : 1}"/>`).join('');
  wrap.innerHTML = `<svg viewBox="-80 -80 160 160" width="150" height="150"><circle r="57" fill="none" stroke="${paper}" stroke-width="5"/><circle r="57" fill="none" stroke="${ink}" stroke-width="1.3"/>${ticks}<g class="sight" style="transform:rotate(0deg)"><line y1="-12" y2="-74" stroke="${paper}" stroke-width="5"/><line y1="-12" y2="-74" stroke="${ink}" stroke-width="2.2"/><path d="M0-80 5-70h-10Z" fill="${ink}"/></g><text y="-62" text-anchor="middle" font-family="Atk" font-weight="800" font-size="14" fill="${ink}" stroke="${paper}" stroke-width="3" paint-order="stroke">N</text></svg>`;
  return wrap;
}
/** Turns the ring's sight line to a bearing, .5 s unless the person asked for less motion. */
export function aimRing(wrap: HTMLElement, deg: number, instant: boolean): void {
  const sight = wrap.querySelector<SVGGElement>('.sight'); if (!sight) return;
  sight.style.transition = instant ? '' : 'transform .5s cubic-bezier(.25,.6,.2,1)';
  sight.style.transform = `rotate(${deg}deg)`;
}

/** A lookout station mast with its name; `state` says how it is doing in words as well as shape. */
export function mast(name: string, state: 'ok' | 'gap' | 'chk', selected = false): HTMLElement {
  const m = el('div', `mast${selected ? ' sel' : ''}`), head = el('div', `head ${state}`);
  head.append(el('i', ''), document.createTextNode(name));
  m.append(head, el('div', 'stem'));
  return m;
}
