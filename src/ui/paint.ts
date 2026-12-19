// Drawing items as SVG, one Painter per kind of item. The board and the PNG export both use
// these, so they look the same. `r` is a token's radius in floor-image pixels.
import type { Floor, GameMap, Pt } from '../data/maps';
import { COLORS, TEAM_COLOR, UTIL_BY_ID } from '../data/catalog';
import type { Item, ItemKey, NoteItem, OpItem, Player, RouteItem, UtilItem, VideoItem } from '../model/strat';
import { videoTitle } from '../model/video';
import { s } from './dom';
import { FONTS, HIGHLIGHT, INK } from './theme';

export const color = (p: number | null): string => (p === null ? TEAM_COLOR : COLORS[p] ?? TEAM_COLOR);

const FONT = FONTS.display;
/** What marks the selected item: a highlighter outline. */
const SELECTED = HIGHLIGHT;
const px = (floor: Floor, [x, y]: Pt): [number, number] => [x * floor.w, y * floor.h];

/** Arrowheads in each player's colour, for routes. */
export function arrowDefs(): SVGDefsElement {
  return s('defs', {}, [...COLORS, TEAM_COLOR].map((c, i) =>
    s('marker', { id: `arrow${i}`, viewBox: '0 0 10 10', refX: '6', refY: '5', markerWidth: '3.2', markerHeight: '3.2', orient: 'auto-start-reverse' },
      s('path', { d: 'M0 0L10 5L0 10z', fill: c }))));
}

function label(x: number, y: number, text: string, size: number, anchor = 'middle'): SVGTextElement {
  return s('text', {
    x, y, 'font-size': size, 'font-family': FONT, 'font-stretch': 'condensed', 'font-weight': 600, 'text-anchor': anchor, 'dominant-baseline': 'central',
    fill: '#fff', stroke: INK, 'stroke-width': size * 0.28, 'paint-order': 'stroke', 'stroke-linejoin': 'round',
  }, text);
}

function code(x: number, y: number, text: string, size: number, fill = INK): SVGTextElement {
  return s('text', { x, y, 'font-size': size, 'font-family': FONT, 'font-stretch': 'condensed', 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill }, text);
}

/** Up to two letters for a token: "Va" for Valkyrie, or the slot number. */
export function initials(name: string, fallback: string): string {
  const t = name.trim();
  if (!t) return fallback;
  return t.length <= 2 ? t : t[0].toUpperCase() + t[1];
}

export interface PaintOptions {
  r: number;
  players: readonly Player[];
  selected?: boolean;
  ghost?: boolean;
  /** Whether it can be clicked: it gets data-id, and routes a wide hit line. */
  interactive?: boolean;
}

export abstract class Painter<T extends Item> {
  abstract readonly k: T['k'];

  /** The shapes that draw the item. */
  protected abstract shapes(it: T, floor: Floor, o: PaintOptions): SVGElement[];

  /** The item as one SVG group, with data-id when it can be clicked. */
  paint(it: T, floor: Floor, o: PaintOptions): SVGGElement {
    return s('g', {
      'data-id': o.interactive ? it.id : undefined,
      class: `item ${it.k}${o.selected ? ' selected' : ''}`,
      opacity: o.ghost ? 0.32 : undefined,
    }, this.shapes(it, floor, o));
  }
}

class OperatorPainter extends Painter<OpItem> {
  readonly k = 'op';

  protected shapes(it: OpItem, floor: Floor, { r, players, selected, ghost }: PaintOptions): SVGElement[] {
    const [x, y] = px(floor, it.at);
    const pl = players[it.p];
    const out: SVGElement[] = [];
    if (selected) out.push(s('circle', { cx: x, cy: y, r: r * 1.45, fill: 'none', stroke: SELECTED, 'stroke-width': r * 0.22 }));
    out.push(s('circle', { cx: x, cy: y, r, fill: color(it.p), stroke: INK, 'stroke-width': r * 0.2 }), code(x, y, initials(pl?.op ?? '', String(it.p + 1)), r * 0.95));
    if (!ghost && (pl?.op || pl?.name)) out.push(label(x, y + r * 1.75, pl.op || pl.name, r * 0.85));
    return out;
  }
}

class RoutePainter extends Painter<RouteItem> {
  readonly k = 'route';

  protected shapes(it: RouteItem, floor: Floor, { r, selected, interactive }: PaintOptions): SVGElement[] {
    const points = it.pts.map(q => px(floor, q).join(',')).join(' ');
    const line = { points, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    const out: SVGElement[] = [];
    if (selected) out.push(s('polyline', { ...line, stroke: SELECTED, 'stroke-width': r * 0.75 }));
    out.push(s('polyline', { ...line, stroke: color(it.p), 'stroke-width': r * 0.42, 'marker-end': `url(#arrow${it.p ?? COLORS.length})` }));
    // a wide invisible line, easier to click
    if (interactive) out.push(s('polyline', { ...line, stroke: 'transparent', 'stroke-width': r * 1.6, 'pointer-events': 'stroke' }));
    return out;
  }
}

class UtilityPainter extends Painter<UtilItem> {
  readonly k = 'util';

  protected shapes(it: UtilItem, floor: Floor, { r, selected }: PaintOptions): SVGElement[] {
    const [x, y] = px(floor, it.at);
    const def = UTIL_BY_ID.get(it.u);
    const d = r * 0.95, turn = `rotate(45 ${x} ${y})`;
    const out: SVGElement[] = [];
    if (selected) out.push(s('rect', { x: x - d * 1.4, y: y - d * 1.4, width: d * 2.8, height: d * 2.8, fill: 'none', stroke: SELECTED, 'stroke-width': r * 0.2, transform: turn }));
    out.push(
      s('rect', { x: x - d, y: y - d, width: d * 2, height: d * 2, rx: d * 0.2, fill: color(it.p), stroke: INK, 'stroke-width': r * 0.18, transform: turn }),
      code(x, y, def?.code ?? '?', r * (def && def.code.length > 1 ? 0.72 : 0.9)),
    );
    return out;
  }
}

class NotePainter extends Painter<NoteItem> {
  readonly k = 'note';

  protected shapes(it: NoteItem, floor: Floor, { r, selected }: PaintOptions): SVGElement[] {
    const [x, y] = px(floor, it.at);
    const c = color(it.p);
    const text = it.text.length > 32 ? `${it.text.slice(0, 31)}…` : it.text;
    return [
      s('path', { d: `M${x} ${y}l${-r * 0.55} ${-r * 0.9}h${r * 1.1}z`, fill: c, stroke: INK, 'stroke-width': r * 0.12 }),
      s('circle', { cx: x, cy: y - r * 1.25, r: r * 0.62, fill: c, stroke: selected ? SELECTED : INK, 'stroke-width': r * (selected ? 0.25 : 0.12) }),
      label(x + r * 0.95, y - r * 1.25, text, r * 0.85, 'start'),
    ];
  }
}

/** A video: a small screen with a play mark, and its title beside it. */
class VideoPainter extends Painter<VideoItem> {
  readonly k = 'video';

  protected shapes(it: VideoItem, floor: Floor, { r, selected, ghost }: PaintOptions): SVGElement[] {
    const [x, y] = px(floor, it.at);
    const w = r * 1.5, hgt = r * 1.1, t = videoTitle(it);
    const out: SVGElement[] = [
      s('rect', { x: x - w, y: y - hgt, width: w * 2, height: hgt * 2, rx: r * 0.35, fill: color(it.p), stroke: selected ? SELECTED : INK, 'stroke-width': r * (selected ? 0.28 : 0.16) }),
      s('path', { d: `M${x - r * 0.38} ${y - r * 0.55}L${x + r * 0.6} ${y}L${x - r * 0.38} ${y + r * 0.55}z`, fill: INK }),
    ];
    if (!ghost) out.push(label(x + w + r * 0.35, y, t.length > 28 ? `${t.slice(0, 27)}…` : t, r * 0.85, 'start'));
    return out;
  }
}

type PainterTable = { [K in ItemKey]: Painter<Extract<Item, { k: K }>> };

/** A painter for every kind of item (the structure test checks none is missing). */
export const PAINTERS: PainterTable = {
  op: new OperatorPainter(),
  route: new RoutePainter(),
  util: new UtilityPainter(),
  note: new NotePainter(),
  video: new VideoPainter(),
};

export function paintItem(it: Item, floor: Floor, o: PaintOptions): SVGGElement {
  return (PAINTERS[it.k] as unknown as Painter<Item>).paint(it, floor, o);
}

/** The bomb sites on a floor: small labelled squares, the strat's own site brighter. */
export function paintSites(map: GameMap, floor: Floor, siteId: string | null, r: number): SVGGElement {
  const g = s('g', { class: 'sites', 'pointer-events': 'none' });
  for (const site of map.sites) {
    if (site.floor !== floor.name) continue;
    const mine = site.id === siteId;
    for (const b of site.bombs) {
      const [x, y] = px(floor, b.at);
      const d = r * (mine ? 1.05 : 0.8);
      g.append(
        s('rect', { x: x - d, y: y - d, width: d * 2, height: d * 2, rx: d * 0.25, fill: mine ? '#ff5a4f' : 'rgba(255,90,79,.35)', stroke: INK, 'stroke-width': r * 0.12 }),
        code(x, y, b.label, d * 0.95, '#fff'),
      );
    }
  }
  return g;
}
