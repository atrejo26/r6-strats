// Where things are on a floor: which callout a point is in, what a route passes through, and
// which two rooms a wall marker sits between. Points are 0-1 image coordinates.
//
// FloorIndex is built once per floor and kept: each callout's outline gets a bounding box, so a
// lookup only runs the polygon test on the few callouts whose box holds the point.
import type { Callout, Floor, Pt, Zone } from '../data/maps';

/** Is (x, y) inside a zone: a list of rings, read even-odd so a room has holes where its spots are. */
export function inZone(z: Zone | null | undefined, x: number, y: number): boolean {
  if (!z) return false;
  let inside = false;
  for (const r of z) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

interface Box { x0: number; y0: number; x1: number; y1: number }
interface Area { c: Callout; zone: Zone; box: Box }

function boxOf(z: Zone): Box {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const r of z) for (const [x, y] of r) {
    b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
  }
  return b;
}

const inBox = (b: Box, x: number, y: number): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;

export interface Place { callout: Callout | null; text: string; near: boolean }

export class FloorIndex {
  private static readonly cache = new WeakMap<Floor, FloorIndex>();

  /** The index for a floor, built the first time it's asked for. */
  static of(floor: Floor): FloorIndex {
    let index = FloorIndex.cache.get(floor);
    if (!index) FloorIndex.cache.set(floor, (index = new FloorIndex(floor)));
    return index;
  }

  private readonly byId = new Map<string, Callout>();
  private readonly own: Area[] = [];    // each callout's own area (spots cut out of rooms)
  private readonly rooms: Area[] = [];  // each main room's whole outline

  private constructor(readonly floor: Floor) {
    for (const c of floor.callouts) {
      this.byId.set(c.id, c);
      if (c.zone) this.own.push({ c, zone: c.zone, box: boxOf(c.zone) });
      const outline = c.roomZone ?? c.zone;
      if (c.room && outline) this.rooms.push({ c, zone: outline, box: boxOf(outline) });
    }
  }

  get w(): number { return this.floor.w; }
  get h(): number { return this.floor.h; }

  callout(id: string | undefined): Callout | undefined {
    return id === undefined ? undefined : this.byId.get(id);
  }

  /** The callout whose own area holds the point. */
  calloutAt(x: number, y: number): Callout | null {
    for (const a of this.own) if (inBox(a.box, x, y) && inZone(a.zone, x, y)) return a.c;
    return null;
  }

  /** The main room a callout belongs to: itself for a room, its room for a spot. */
  roomOf(c: Callout): Callout {
    return c.room || !c.in ? c : this.byId.get(c.in) ?? c;
  }

  /** The main room whose whole outline holds the point. */
  roomAt(x: number, y: number): Callout | null {
    for (const a of this.rooms) if (inBox(a.box, x, y) && inZone(a.zone, x, y)) return a.c;
    const c = this.calloutAt(x, y);
    return c ? this.roomOf(c) : null;
  }

  /** Distance from (x, y) to a zone's edge, in pixels of the floor image. */
  edgeGap(z: Zone | null | undefined, x: number, y: number): number {
    if (!z) return Infinity;
    const { w, h } = this, px = x * w, py = y * h;
    let best = Infinity;
    for (const r of z) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const ax = r[j][0] * w, ay = r[j][1] * h, dx = r[i][0] * w - ax, dy = r[i][1] * h - ay;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(ax + t * dx - px, ay + t * dy - py));
      }
    }
    return best;
  }

  /** The callout nearest the point, within `within` of the image's longer side. */
  nearest(x: number, y: number, within = 0.05): Callout | null {
    const { w, h } = this;
    let best: Callout | null = null, d = within * Math.max(w, h);
    for (const c of this.floor.callouts) {
      const toLabel = Math.hypot((c.at[0] - x) * w, (c.at[1] - y) * h);
      if (toLabel < d) { d = toLabel; best = c; }
    }
    for (const a of this.own) {
      // the box is never further than the outline, so a box past the best can be skipped
      const gx = Math.max(a.box.x0 - x, 0, x - a.box.x1) * w, gy = Math.max(a.box.y0 - y, 0, y - a.box.y1) * h;
      if (Math.hypot(gx, gy) >= d) continue;
      const e = this.edgeGap(a.zone, x, y);
      if (e < d) { d = e; best = a.c; }
    }
    return best;
  }

  /** How a point is said: "Sandwich in Armory", "Archives", "near Tuck", "outside". */
  describe([x, y]: Pt): Place {
    const c = this.calloutAt(x, y);
    if (c) {
      const room = this.roomOf(c);
      return { callout: c, text: room === c ? c.name : `${c.name} in ${room.name}`, near: false };
    }
    const n = this.nearest(x, y);
    return n ? { callout: n, text: `near ${n.name}`, near: true } : { callout: null, text: 'outside', near: false };
  }

  /**
   * The callouts a route passes through, in order. Samples every 6 pixels and drops callouts the
   * line only clips (fewer than 3 samples), except where it starts and ends.
   */
  routeVia(pts: Pt[]): Callout[] {
    if (pts.length < 2) return pts.length ? [this.describe(pts[0]).callout].filter((c): c is Callout => !!c) : [];
    const runs: { c: Callout; k: number }[] = [];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const n = Math.max(2, Math.ceil(Math.hypot((x1 - x0) * this.w, (y1 - y0) * this.h) / 6));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const c = this.calloutAt(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
        if (!c) continue;
        const last = runs[runs.length - 1];
        if (last && last.c === c) last.k++;
        else runs.push({ c, k: 1 });
      }
    }
    const kept = runs.filter((r, i) => r.k >= 3 || i === 0 || i === runs.length - 1);
    return kept.filter((r, i) => i === 0 || r.c !== kept[i - 1].c).map(r => r.c);
  }

  /**
   * The two main rooms either side of a point on a wall or floor: the rooms found on a small
   * ring around it, the one it's in first. One room, or none, when it isn't between two.
   */
  between([x, y]: Pt, radius = 0.018): Callout[] {
    const found: Callout[] = [];
    const r = radius * Math.max(this.w, this.h);
    for (let a = 0; a < 16; a++) {
      const t = (a / 16) * Math.PI * 2;
      const c = this.roomAt(x + (Math.cos(t) * r) / this.w, y + (Math.sin(t) * r) / this.h);
      if (c && !found.includes(c)) found.push(c);
    }
    const centre = this.roomAt(x, y);
    if (centre) found.sort((a, b) => (a === centre ? -1 : b === centre ? 1 : 0));
    return found.slice(0, 2);
  }
}
