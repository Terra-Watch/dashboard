// Concept A's icon set (docs/redesign/v2/concept-a.html L834-842, L376-384): 20x20, stroke 1.6, square caps, miter joins (the .ic rule in styles/ground.css).
// Paths are copied from the concept. Entries marked "derived" were not drawn in the concept and follow the same drawing rules (BUILD_SPEC.md 1.13).
const PATHS = {
  queue: <path d="M3 5h14M3 10h14M3 15h9" />,
  map: <><path d="m2 5 5-2 6 2 5-2v12l-5 2-6-2-5 2Z" /><path d="M7 3v12M13 5v12" /></>,
  forecast: <><rect x="2.5" y="2.5" width="15" height="15" /><path d="M2.5 10h15M10 2.5v15" /><path d="M10 10h7.5v7.5H10Z" fill="currentColor" stroke="none" /></>,
  fires: <path d="M10 2.5 17.5 10 10 17.5 2.5 10Z" strokeDasharray="3 2" />,
  spread: <><path d="M3 17a14 14 0 0 1 14-14" /><path d="M3 17a9 9 0 0 1 9-9" /><path d="M3 17a4 4 0 0 1 4-4" /></>,
  stations: <><path d="M10 7v11M6 18h8M7 4a4 4 0 0 1 6 0M5 2a7 7 0 0 1 10 0" /><circle cx="10" cy="7" r="1.2" fill="currentColor" /></>,
  around: <><circle cx="10" cy="10" r="7" /><path d="M10 1v4M10 15v4M1 10h4M15 10h4" /><path d="m10 6 2 6h-4Z" fill="currentColor" /></>,
  field: <path d="M4 18V3M4 3h11l-3 4 3 4H4" />,
  notices: <path d="M3 4h14v10H8l-4 3v-3H3Z" />,
  tasks: <path d="M3 5h2M3 10h2M3 15h2M8 5h9M8 10h9M8 15h9" />,
  capture: <><rect x="2.5" y="5.5" width="15" height="11" /><circle cx="10" cy="11" r="3" /><path d="M7 5.5 8 3h4l1 2.5" /></>,
  more: <path d="M4 10h.01M10 10h.01M16 10h.01" strokeWidth="2.6" />,
  menu: <path d="M3 5h14M3 10h14M3 15h14" />,
  close: <path d="M5 5l10 10M15 5 5 15" />,
  // derived, not drawn
  home: <path d="M3 9 10 3l7 6v8H3Z" />,
  report: <path d="M10 4v12M4 10h12" />,
  community: <><path d="M3 4h14v9H9l-4 3v-3H3Z" /><path d="M7 8h6" /></>,
  account: <><circle cx="10" cy="7" r="3" /><path d="M4 17c1-3.5 3.5-5 6-5s5 1.5 6 5" /></>,
  plans: <path d="M4 3h12v14H4ZM7 7h6M7 10h6M7 13h4" />,
  admin: <path d="M10 2.5 16.5 5v5c0 4-3 6.5-6.5 7.5C6.5 16.5 3.5 14 3.5 10V5Z" />,
  back: <path d="M12 4 6 10l6 6" />,
  down: <path d="m4 7 6 6 6-6" />,
  view3d: <path d="M2 16 8 6l4 5 2-3 4 8Z" />,
  view2d: <><rect x="2.5" y="2.5" width="15" height="15" /><path d="M7.5 2.5v15M12.5 2.5v15M2.5 7.5h15M2.5 12.5h15" strokeWidth="1" /></>,
  layers: <><path d="M10 3 2 7l8 4 8-4Z" /><path d="m2 11 8 4 8-4" /></>,
  zoomIn: <path d="M10 4v12M4 10h12" />,
  zoomOut: <path d="M4 10h12" />,
  download: <path d="M10 3v10M5.5 9 10 13.5 14.5 9M3.5 17h13" />,
  trash: <path d="M3.5 5.5h13M8 5.5V3h4v2.5M5.5 5.5l.8 12h7.4l.8-12M8.5 9v5M11.5 9v5" />,
  locate: <><circle cx="10" cy="10" r="4" /><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4" /></>,
  northUp: <path d="M10 2.5 14 16l-4-3-4 3Z" />,
} as const;

export type IconName = keyof typeof PATHS;

/** Decorative by default (aria-hidden); the label next to it names the control. */
export function Icon({ name, size, className = '' }: { name: IconName; size?: number; className?: string }) {
  return <svg className={`ic ${className}`.trim()} viewBox="0 0 20 20" aria-hidden="true" {...(size ? { width: size, height: size } : {})}>{PATHS[name]}</svg>;
}
