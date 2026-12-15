// Label declutter (MAP_PLAN.md 5.8). A mark never disappears: only its label (class `hidelab`) is hidden, when its box overlaps the box of a mark with higher priority.
export type LabelBox = { id: string; x: number; y: number; w: number; h: number; pri: number; keep?: boolean };

const overlap = (a: LabelBox, b: LabelBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The ids whose label must be hidden. Highest priority first; a kept (chosen) label is never hidden, and a lower one yields to it. */
export function hiddenLabels(boxes: readonly LabelBox[]): Set<string> {
  const placed: LabelBox[] = []; const hidden = new Set<string>();
  for (const box of [...boxes].sort((a, b) => Number(!!b.keep) - Number(!!a.keep) || b.pri - a.pri || a.id.localeCompare(b.id))) {
    if (!box.keep && placed.some(other => overlap(box, other))) hidden.add(box.id); else placed.push(box);
  }
  return hidden;
}

/** Reads the marks inside `root`, hides what overlaps. Run on `moveend`, not on `move`. */
export function applyDeclutter(root: ParentNode): void {
  const marks = Array.from(root.querySelectorAll<HTMLElement>('[data-pri]'));
  marks.forEach(m => m.classList.remove('hidelab'));
  const boxes: LabelBox[] = marks.map((m, i) => { const r = m.getBoundingClientRect(); return { id: String(i), x: r.left, y: r.top, w: r.width, h: r.height, pri: Number(m.dataset.pri), keep: m.classList.contains('sel') }; });
  const hide = hiddenLabels(boxes);
  marks.forEach((m, i) => { if (hide.has(String(i))) m.classList.add('hidelab'); });
}
