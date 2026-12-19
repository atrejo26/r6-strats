// Where things are: which callout a point is in, what a route passes through, and
// which two rooms a wall marker sits between. Points are 0-1 image coordinates.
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

/** Distance from (x, y) to a zone's edge, in pixels of the floor image. */
export function edgeGap(floor: Floor, z: Zone | null | undefined, x: number, y: number): number {
  if (!z) return Infinity;
  const { w, h } = floor, px = x * w, py = y * h;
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

/** The callout whose own area holds the point (spots are cut out of their rooms). */
export function calloutAt(floor: Floor, x: number, y: number): Callout | null {
  return floor.callouts.find(c => inZone(c.zone, x, y)) ?? null;
}

/** The main room a callout belongs to: itself for a room, its room for a spot. */
export function roomOf(floor: Floor, c: Callout): Callout {
  if (c.room || !c.in) return c;
  return floor.callouts.find(o => o.id === c.in) ?? c;
}

/** The main room whose whole outline holds the point. */
export function roomAt(floor: Floor, x: number, y: number): Callout | null {
  const room = floor.callouts.find(c => c.room && inZone(c.roomZone ?? c.zone, x, y));
  if (room) return room;
  const c = calloutAt(floor, x, y);
  return c ? roomOf(floor, c) : null;
}

/** The callout nearest the point, within `within` of the image's longer side. */
export function nearest(floor: Floor, x: number, y: number, within = 0.05): Callout | null {
  const limit = within * Math.max(floor.w, floor.h);
  let best: Callout | null = null, d = limit;
  for (const c of floor.callouts) {
    const e = Math.min(edgeGap(floor, c.zone, x, y), Math.hypot((c.at[0] - x) * floor.w, (c.at[1] - y) * floor.h));
    if (e < d) { d = e; best = c; }
  }
  return best;
}

export interface Place { callout: Callout | null; text: string; near: boolean }

/** How a point is said: "Sandwich in Armory", "Archives", "near Tuck", "outside". */
export function describe(floor: Floor, [x, y]: Pt): Place {
  const c = calloutAt(floor, x, y);
  if (c) {
    const room = roomOf(floor, c);
    return { callout: c, text: room === c ? c.name : `${c.name} in ${room.name}`, near: false };
  }
  const n = nearest(floor, x, y);
  return n ? { callout: n, text: `near ${n.name}`, near: true } : { callout: null, text: 'outside', near: false };
}

/**
 * The callouts a route passes through, in order. Samples every few pixels and drops
 * callouts the line only clips (fewer than 3 samples), except where it starts and ends.
 */
export function routeVia(floor: Floor, pts: Pt[]): Callout[] {
  if (pts.length < 2) return pts.length ? [describe(floor, pts[0]).callout].filter((c): c is Callout => !!c) : [];
  const runs: { c: Callout; k: number }[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    const n = Math.max(2, Math.ceil(Math.hypot((x1 - x0) * floor.w, (y1 - y0) * floor.h) / 6));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const c = calloutAt(floor, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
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
 * The two main rooms on either side of a point on a wall or floor: the rooms found
 * on a small ring around it. One room, or none, when it isn't between two.
 */
export function between(floor: Floor, [x, y]: Pt, radius = 0.018): Callout[] {
  const found: Callout[] = [];
  const r = radius * Math.max(floor.w, floor.h);
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2;
    const c = roomAt(floor, x + (Math.cos(t) * r) / floor.w, y + (Math.sin(t) * r) / floor.h);
    if (c && !found.includes(c)) found.push(c);
  }
  const centre = roomAt(floor, x, y);
  if (centre) found.sort((a, b) => (a === centre ? -1 : b === centre ? 1 : 0));
  return found.slice(0, 2);
}
