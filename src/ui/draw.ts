// Drawing a phase's items on one floor, as SVG. Used by the board and by PNG export,
// so both look the same. `r` is a token's radius in floor-image pixels.
import type { GameMap, Floor, Pt } from '../data/maps';
import { COLORS, TEAM_COLOR, UTIL_BY_ID } from '../data/catalog';
import type { Item, Strat } from '../model/strat';
import { s } from './dom';

export const color = (p: number | null): string => (p === null ? TEAM_COLOR : COLORS[p]);

const P = (floor: Floor, [x, y]: Pt): [number, number] => [x * floor.w, y * floor.h];

export function arrowDefs(): SVGDefsElement {
  return s('defs', {}, [...COLORS, TEAM_COLOR].map((c, i) =>
    s('marker', { id: `arrow${i}`, viewBox: '0 0 10 10', refX: '6', refY: '5', markerWidth: '3.2', markerHeight: '3.2', orient: 'auto-start-reverse' },
      s('path', { d: 'M0 0L10 5L0 10z', fill: c }))));
}
const arrowId = (p: number | null) => `url(#arrow${p === null ? COLORS.length : p})`;

const FONT = "'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";

function label(x: number, y: number, text: string, size: number, fill = '#fff', anchor = 'middle'): SVGTextElement {
  return s('text', {
    x, y, 'font-size': size, 'font-family': FONT, 'font-weight': 600, 'text-anchor': anchor, 'dominant-baseline': 'central',
    fill, stroke: '#0b0c0e', 'stroke-width': size * 0.28, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
  }, text);
}

export function initials(name: string, fallback: string): string {
  const t = name.trim();
  if (!t) return fallback;
  return (t.length <= 2 ? t : t[0].toUpperCase() + t.slice(1, 2)).slice(0, 2);
}

export interface DrawOpts {
  r: number;
  selected?: string | null;
  ghost?: boolean;
  interactive?: boolean;
}

/** One item as an SVG group with data-id, so the board can find what was clicked. */
export function drawItem(strat: Strat, floor: Floor, it: Item, o: DrawOpts): SVGGElement {
  const g = s('g', { 'data-id': o.interactive ? it.id : undefined, class: `item ${it.k}${o.selected === it.id ? ' selected' : ''}`, opacity: o.ghost ? 0.32 : undefined });
  const c = color(it.p);
  const sel = o.selected === it.id;
  const r = o.r;
  switch (it.k) {
    case 'op': {
      const [x, y] = P(floor, it.at);
      const pl = strat.players[it.p];
      if (sel) g.append(s('circle', { cx: x, cy: y, r: r * 1.45, fill: 'none', stroke: '#fff', 'stroke-width': r * 0.22 }));
      g.append(
        s('circle', { cx: x, cy: y, r, fill: c, stroke: '#0b0c0e', 'stroke-width': r * 0.2 }),
        s('text', { x, y, 'font-size': r * 0.95, 'font-family': FONT, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#0b0c0e' },
          initials(pl.op, String(it.p + 1))),
      );
      if (!o.ghost && (pl.op || pl.name)) g.append(label(x, y + r * 1.75, pl.op || pl.name, r * 0.85));
      break;
    }
    case 'route': {
      const pts = it.pts.map(q => P(floor, q).join(',')).join(' ');
      if (sel) g.append(s('polyline', { points: pts, fill: 'none', stroke: '#fff', 'stroke-width': r * 0.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      g.append(s('polyline', { points: pts, fill: 'none', stroke: c, 'stroke-width': r * 0.42, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'marker-end': arrowId(it.p) }));
      // a wide invisible line, easier to click
      if (o.interactive) g.append(s('polyline', { points: pts, fill: 'none', stroke: 'transparent', 'stroke-width': r * 1.6, 'pointer-events': 'stroke' }));
      break;
    }
    case 'util': {
      const [x, y] = P(floor, it.at);
      const kind = UTIL_BY_ID.get(it.u);
      const d = r * 0.95;
      if (sel) g.append(s('rect', { x: x - d * 1.4, y: y - d * 1.4, width: d * 2.8, height: d * 2.8, fill: 'none', stroke: '#fff', 'stroke-width': r * 0.2, transform: `rotate(45 ${x} ${y})` }));
      g.append(
        s('rect', { x: x - d, y: y - d, width: d * 2, height: d * 2, rx: d * 0.2, fill: c, stroke: '#0b0c0e', 'stroke-width': r * 0.18, transform: `rotate(45 ${x} ${y})` }),
        s('text', { x, y, 'font-size': r * (kind && kind.code.length > 1 ? 0.72 : 0.9), 'font-family': FONT, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#0b0c0e' }, kind?.code ?? '?'),
      );
      break;
    }
    case 'note': {
      const [x, y] = P(floor, it.at);
      const text = it.text.length > 32 ? it.text.slice(0, 31) + '…' : it.text;
      g.append(
        s('path', { d: `M${x} ${y}l${-r * 0.55} ${-r * 0.9}h${r * 1.1}z`, fill: c, stroke: '#0b0c0e', 'stroke-width': r * 0.12 }),
        s('circle', { cx: x, cy: y - r * 1.25, r: r * 0.62, fill: c, stroke: sel ? '#fff' : '#0b0c0e', 'stroke-width': r * (sel ? 0.25 : 0.12) }),
        label(x + r * 0.95, y - r * 1.25, text, r * 0.85, '#fff', 'start'),
      );
      break;
    }
  }
  return g;
}

/** The bomb sites on a floor: small labelled squares, the strat's own site brighter. */
export function drawSites(map: GameMap, floor: Floor, siteId: string | null, r: number): SVGGElement {
  const g = s('g', { class: 'sites', 'pointer-events': 'none' });
  for (const site of map.sites) {
    if (site.floor !== floor.name) continue;
    const mine = site.id === siteId;
    for (const b of site.bombs) {
      const [x, y] = P(floor, b.at);
      const d = r * (mine ? 1.05 : 0.8);
      g.append(
        s('rect', { x: x - d, y: y - d, width: d * 2, height: d * 2, rx: d * 0.25, fill: mine ? '#ff5a4f' : 'rgba(255,90,79,.35)', stroke: '#0b0c0e', 'stroke-width': r * 0.12 }),
        s('text', { x, y, 'font-size': d * 0.95, 'font-family': FONT, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#fff' }, b.label),
      );
    }
  }
  return g;
}
