// The app's look, for the places CSS can't reach: SVG drawn on the board, the PNG export, and
// switching the page between dark (the default) and light. The page itself is styled by the
// variables at the top of styles.css; keep the two in step.
// R6 Strats looks like a coach's playbook (paper, ink and a highlighter) so it can't be
// mistaken for the other R6 tools, which are dark with amber, copper or cyan.
import type { Theme } from '../model/appearance';
import { s } from './dom';

export const FONTS = {
  display: "'Bricolage Grotesque', 'Arial Narrow', Arial, sans-serif",
  body: "'Instrument Sans', 'Helvetica Neue', Arial, sans-serif",
} as const;

/** Ink: text on paper, and the outline of every token on the board. */
export const INK = '#1d1b17';
/** The highlighter: primary actions, the selection on the board, the logo. */
export const HIGHLIGHT = '#d8f34e';

/** The paper panel beside the floor in a PNG export. */
export const PAPER = {
  bg: '#f3f0e8',
  text: INK,
  soft: '#3b3832',
  muted: '#645e54',
  line: '#d6cfbf',
} as const;

/** The mark: a route drawn in ink on a highlighter tile, from an operator's dot to an arrow. */
export function logo(size = 40): SVGSVGElement {
  return s('svg', { class: 'logo', width: size, height: size, viewBox: '0 0 32 32', 'aria-hidden': 'true' },
    s('rect', { width: 32, height: 32, rx: 9, fill: HIGHLIGHT }),
    s('path', { d: 'M8.5 23.5C11 15 17 23 21.5 11.5', fill: 'none', stroke: INK, 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    s('path', { d: 'M17.6 12.6L22.2 9.4L23.6 14.8', fill: 'none', stroke: INK, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    s('circle', { cx: 8.5, cy: 23.5, r: 3.4, fill: INK }));
}

/** The browser bar's colour for each theme: the page background. */
const BAR: Record<Theme, string> = { dark: '#171613', light: PAPER.bg };

/** Puts the page in a theme: styles.css keys its colours off data-theme on <html>. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
}
