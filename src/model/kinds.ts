// The kinds of item a strat holds. Each kind knows, for its own items, how to read one from
// untrusted data, which callouts it sits in, how it reads in comms and how it moves. The rest
// of the app asks the item's kind (kindOf) and never switches on `k`, so a new kind is one
// new class here, its entry in KINDS, and a painter in ui/paint.ts: tests/unit/kinds.test.ts
// and tests/unit/structure.test.ts check nothing is missed.
import type { Callout, Pt } from '../data/maps';
import { UTIL_BY_ID } from '../data/catalog';
import type { FloorIndex } from './geometry';
import { LIMITS } from './limits';
import { clamp01, pt, slot, str, type Raw } from './parse';
import type { Item, ItemBase, ItemKey, NoteItem, OpItem, RouteItem, UtilItem, VideoItem } from './strat';
import { formatTime, readVideoLink, videoTitle, type VideoLink } from './video';

const shift = ([x, y]: Pt, dx: number, dy: number): Pt => [clamp01(x + dx), clamp01(y + dy)];

export abstract class ItemKind<T extends Item = Item> {
  abstract readonly k: T['k'];
  /** What the item is called on its own: "Operator", "Route". */
  abstract readonly label: string;
  /** Its place in a player's comms line, and on the board (higher is drawn on top). */
  abstract readonly commsOrder: number;
  abstract readonly drawOrder: number;

  /** The item from untrusted data, or null when it doesn't fit. `base` is already checked. */
  abstract parse(raw: Raw, base: ItemBase): T | null;
  /** The callouts it sits in: one for a point, the ones it passes through for a route. */
  abstract anchors(item: T, floor: FloorIndex): Callout[];
  /** How it reads in comms. `tag` is the floor ("2F ") on maps with more than one. */
  abstract describe(item: T, floor: FloorIndex, tag: string): string;
  /** The points it is drawn through, in floor coordinates. */
  abstract points(item: T): Pt[];
  /** A copy moved by (dx, dy), kept on the floor. */
  abstract moved(item: T, dx: number, dy: number): T;

  /** The inspector's heading for this item. */
  title(_item: T): string {
    return this.label;
  }

  /** Items with the same key can't share a phase; the last one wins. */
  uniqueKey(_item: T): string | null {
    return null;
  }

  /** The video it links to, if it is one: listed with its link when the strat is copied as text. */
  video(_item: T): VideoLink | null {
    return null;
  }

  /** Records the callouts the item sits in, so a later map update can find it. */
  anchor(item: T, floor: FloorIndex): void {
    item.c = this.anchors(item, floor)[0]?.id;
  }

  /** The callout ids it was anchored to when last saved. */
  anchorIds(item: T): string[] {
    return item.c ? [item.c] : [];
  }

  /** The item without anchors: they're rebuilt from the map data when it's read back. */
  bare(item: T): T {
    const copy = structuredClone(item);
    delete copy.c;
    return copy;
  }
}

/** A kind placed at one point. */
abstract class PointKind<T extends OpItem | UtilItem | NoteItem | VideoItem> extends ItemKind<T> {
  anchors(item: T, floor: FloorIndex): Callout[] {
    const c = floor.describe(item.at).callout;
    return c ? [c] : [];
  }

  points(item: T): Pt[] {
    return [item.at];
  }

  moved(item: T, dx: number, dy: number): T {
    return { ...item, at: shift(item.at, dx, dy) };
  }
}

export class OperatorKind extends PointKind<OpItem> {
  readonly k = 'op';
  readonly label = 'Operator';
  readonly commsOrder = 0;
  readonly drawOrder = 3;

  parse(raw: Raw, base: ItemBase): OpItem | null {
    const at = pt(raw.at), p = slot(raw.p);
    return at && p !== null ? { ...base, k: 'op', p, at } : null;
  }

  describe(item: OpItem, floor: FloorIndex, tag: string): string {
    return tag + floor.describe(item.at).text;
  }

  /** One operator per player per phase. */
  uniqueKey(item: OpItem): string {
    return `op:${item.p}`;
  }
}

export class RouteKind extends ItemKind<RouteItem> {
  readonly k = 'route';
  readonly label = 'Route';
  readonly commsOrder = 1;
  readonly drawOrder = 0;

  parse(raw: Raw, base: ItemBase): RouteItem | null {
    if (!Array.isArray(raw.pts) || raw.pts.length > LIMITS.routePts) return null;
    const pts = raw.pts.map(pt);
    if (pts.length < 2 || pts.some(q => !q)) return null;
    return { ...base, k: 'route', p: slot(raw.p), pts: pts as Pt[] };
  }

  anchors(item: RouteItem, floor: FloorIndex): Callout[] {
    return floor.routeVia(item.pts);
  }

  describe(item: RouteItem, floor: FloorIndex, tag: string): string {
    const via = floor.routeVia(item.pts).map(c => c.name);
    return tag + (via.length > 1 ? via.join(' → ') : `move ${floor.describe(item.pts[item.pts.length - 1]).text}`);
  }

  points(item: RouteItem): Pt[] {
    return item.pts;
  }

  moved(item: RouteItem, dx: number, dy: number): RouteItem {
    return { ...item, pts: item.pts.map(q => shift(q, dx, dy)) };
  }

  anchor(item: RouteItem, floor: FloorIndex): void {
    const via = this.anchors(item, floor);
    item.via = via.map(c => c.id);
    item.c = via[0]?.id;
  }

  anchorIds(item: RouteItem): string[] {
    return item.via ?? [];
  }

  bare(item: RouteItem): RouteItem {
    const copy = super.bare(item);
    delete copy.via;
    return copy;
  }
}

export class UtilityKind extends PointKind<UtilItem> {
  readonly k = 'util';
  readonly label = 'Utility';
  readonly commsOrder = 2;
  readonly drawOrder = 1;

  parse(raw: Raw, base: ItemBase): UtilItem | null {
    const at = pt(raw.at);
    return at && typeof raw.u === 'string' && UTIL_BY_ID.has(raw.u) ? { ...base, k: 'util', p: slot(raw.p), u: raw.u, at } : null;
  }

  /** A wall gadget reads as the two rooms it's between: "reinforce 2F Fountain / Office". */
  describe(item: UtilItem, floor: FloorIndex, tag: string): string {
    const def = UTIL_BY_ID.get(item.u);
    const label = (def?.label ?? item.u).toLowerCase();
    if (def?.wall) {
      const rooms = floor.between(item.at);
      if (rooms.length === 2) return `${label} ${tag}${rooms[0].name} / ${rooms[1].name}`;
    }
    return `${label} ${tag}${floor.describe(item.at).text}`;
  }

  title(item: UtilItem): string {
    return UTIL_BY_ID.get(item.u)?.label ?? this.label;
  }
}

export class NoteKind extends PointKind<NoteItem> {
  readonly k = 'note';
  readonly label = 'Note';
  readonly commsOrder = 3;
  readonly drawOrder = 2;

  parse(raw: Raw, base: ItemBase): NoteItem | null {
    const at = pt(raw.at), text = str(raw.text, LIMITS.text).trim();
    return at && text ? { ...base, k: 'note', p: slot(raw.p), at, text } : null;
  }

  describe(item: NoteItem, floor: FloorIndex, tag: string): string {
    return `“${item.text}” (${tag}${floor.describe(item.at).text})`;
  }
}

/** A video pinned where it shows something: "▶ Smoke the stairs (2F Office)". */
export class VideoKind extends PointKind<VideoItem> {
  readonly k = 'video';
  readonly label = 'Video';
  readonly commsOrder = 4;
  readonly drawOrder = 2;

  parse(raw: Raw, base: ItemBase): VideoItem | null {
    const at = pt(raw.at), link = readVideoLink(raw);
    return at && link ? { ...base, k: 'video', p: slot(raw.p), at, ...link } : null;
  }

  describe(item: VideoItem, floor: FloorIndex, tag: string): string {
    const from = item.start ? ` from ${formatTime(item.start)}` : '';
    return `▶ ${videoTitle(item)}${from} (${tag}${floor.describe(item.at).text})`;
  }

  video(item: VideoItem): VideoLink {
    return item;
  }
}

type KindTable = { [K in ItemKey]: ItemKind<Extract<Item, { k: K }>> };

/** Every kind of item, by its `k`. */
export const KINDS: KindTable = {
  op: new OperatorKind(),
  route: new RouteKind(),
  util: new UtilityKind(),
  note: new NoteKind(),
  video: new VideoKind(),
};

export const isItemKey = (k: unknown): k is ItemKey => typeof k === 'string' && Object.hasOwn(KINDS, k);

/** The kind that knows about this item. */
export function kindOf<T extends Item>(item: T): ItemKind<T> {
  return KINDS[item.k] as unknown as ItemKind<T>;
}
