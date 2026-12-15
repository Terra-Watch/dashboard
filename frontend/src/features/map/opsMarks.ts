// Marks of the Ops Map and the Fires screen (MAP_PLAN.md 5.1-5.7): HTML elements for MapLibre markers. Every mark is a button with a name, and what nobody has confirmed
// says "not confirmed" in that name. The keyboard path is the list beside the map, so the marks are taken out of the tab order. Styles are in styles/ground.css.
const el = (tag: string, cls: string, text?: string): HTMLElement => { const e = document.createElement(tag); e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const NS = 'http://www.w3.org/2000/svg';

function button(cls: string, label: string, pri: number, kind: string, selected: boolean, onClick?: () => void): HTMLButtonElement {
  const b = el('button', `${cls}${selected ? ' sel' : ''}`) as HTMLButtonElement;
  b.type = 'button'; b.tabIndex = -1; b.setAttribute('aria-label', label); b.dataset.pri = String(pri + (selected ? 100 : 0)); b.dataset.kind = kind;
  if (onClick) b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

export type FlagKind = 'responding' | 'unc' | 'done';
/** Incident flag (5.1): ink cloth when a person has it, dashed blue "not confirmed" while only reported, ruled once contained. */
export function incidentFlag(title: string, sub: string, kind: FlagKind, label: string, onClick: () => void, selected = false, pri = 60): HTMLButtonElement {
  const b = button(`flag${kind === 'responding' ? '' : ` ${kind}`}`, label, pri + (kind === 'unc' ? 5 : 0), 'incident', selected, onClick);
  const cloth = el('span', 'cloth', title); cloth.append(el('small', '', sub));
  b.append(cloth, el('span', 'pole'));
  return b;
}

/** The three-diamond icon of a fire from satellite. */
function diamonds(): SVGElement {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 16 16'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M8 1 12 5 8 9 4 5Z M4 8 8 12 4 16 0 12Z M12 8 16 12 12 16 8 12Z" fill="none" stroke="var(--unconf)" stroke-width="1.3" stroke-dasharray="2.4 1.4"/>';
  return svg;
}
/** Fire from satellite (5.2): a tag on a dashed blue leader. `ink` is for a fire a person has marked as burning. */
export function fireTag(title: string, sub: string, label: string, onClick: () => void, selected = false, ink = false): HTMLButtonElement {
  const b = button(`ftag${ink ? ' ink' : ''}`, label, 50, 'fire', selected, onClick);
  const tag = el('span', 'tag'); const tx = el('span', 'tx', title); tx.append(el('small', '', sub)); tag.append(diamonds(), tx);
  b.append(el('span', 'lead'), tag);
  return b;
}

/** Outside alert (5.6): an open ink triangle and a tag. Context, never an event to check. */
export function alertMark(title: string, sub: string, label: string, onClick: () => void, selected = false): HTMLButtonElement {
  const b = button('alrt', label, 30, 'news', selected, onClick);
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 22'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M12 3 22 20H2Z" fill="var(--m-paper)" stroke="var(--m-ink)" stroke-width="1.5"/>';
  const tag = el('span', '', title); tag.append(el('small', '', sub));
  b.append(svg, tag);
  return b;
}
