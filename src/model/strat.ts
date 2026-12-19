// A strat is data, not a picture: players, phases, and items placed on floors. Every
// item is anchored to the callout it sits in (`c`, and `via` for a route) whenever the
// strat is saved, so a later map update can tell which strats it affects.
import { MAPS, getFloor, getMap, type GameMap, type Pt } from '../data/maps';
import { UTIL_BY_ID, type Side } from '../data/catalog';
import { describe, routeVia } from './geometry';

export interface Player { name: string; op: string; role: string }

interface Base { id: string; floor: string; c?: string }
export interface OpItem extends Base { k: 'op'; p: number; at: Pt }
export interface RouteItem extends Base { k: 'route'; p: number | null; pts: Pt[]; via?: string[] }
export interface UtilItem extends Base { k: 'util'; p: number | null; u: string; at: Pt }
export interface NoteItem extends Base { k: 'note'; p: number | null; at: Pt; text: string }
export type Item = OpItem | RouteItem | UtilItem | NoteItem;

export interface Phase { name: string; items: Item[] }

export interface Strat {
  v: 1;
  id: string;
  name: string;
  map: string;
  side: Side;
  site: string | null;
  players: Player[];
  phases: Phase[];
  notes: string;
  created: number;
  updated: number;
}

export const LIMITS = {
  name: 80, player: 40, text: 280, notes: 4000, phases: 8, phaseName: 40, items: 400, routePts: 64,
} as const;

export const DEFAULT_PHASES = { atk: ['Prep', 'Execute', 'Post-plant'], def: ['Setup', 'Round start', 'Retake'] };

export function newId(): string {
  const b = new Uint8Array(9);
  crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

export function createStrat(mapId: string, side: Side, siteId: string | null, name = ''): Strat {
  const map = getMap(mapId) ?? MAPS[0];
  const site = map.sites.find(s => s.id === siteId) ?? null;
  const now = Date.now();
  return {
    v: 1,
    id: newId(),
    name: name || `${map.name} ${side === 'atk' ? 'attack' : 'defence'}${site ? `, ${site.name}` : ''}`,
    map: map.id,
    side,
    site: site?.id ?? null,
    players: Array.from({ length: 5 }, () => ({ name: '', op: '', role: '' })),
    phases: [{ name: DEFAULT_PHASES[side][0], items: [] }],
    notes: '',
    created: now,
    updated: now,
  };
}

/** A copy with a new id and name, for "Duplicate" and for saving a shared strat. */
export function copyStrat(s: Strat, name = s.name): Strat {
  const now = Date.now();
  return { ...structuredClone(s), id: newId(), name: name.slice(0, LIMITS.name), created: now, updated: now };
}

/** Fill in each item's callout anchors from the map data. */
export function anchor(s: Strat): Strat {
  const map = getMap(s.map);
  if (!map) return s;
  for (const ph of s.phases) {
    for (const it of ph.items) {
      const floor = getFloor(map, it.floor);
      if (!floor) continue;
      if (it.k === 'route') {
        const via = routeVia(floor, it.pts);
        it.via = via.map(c => c.id);
        it.c = via[0]?.id;
      } else {
        it.c = describe(floor, it.at).callout?.id;
      }
    }
  }
  return s;
}

/** Items whose anchored callout no longer exists in the map data (after a rename or rework). */
export function staleItems(s: Strat): Item[] {
  const map = getMap(s.map);
  if (!map) return [];
  const out: Item[] = [];
  for (const ph of s.phases) {
    for (const it of ph.items) {
      const floor = getFloor(map, it.floor);
      const ids = new Set(floor?.callouts.map(c => c.id));
      const anchors = it.k === 'route' ? (it.via ?? []) : it.c ? [it.c] : [];
      if (!floor || anchors.some(a => !ids.has(a))) out.push(it);
    }
  }
  return out;
}

// ---------- validation: everything loaded or decoded goes through here ----------

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '');
const num01 = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : null);
const pt = (x: unknown): Pt | null => {
  if (!Array.isArray(x) || x.length !== 2) return null;
  const a = num01(x[0]), b = num01(x[1]);
  return a === null || b === null ? null : [a, b];
};
const slot = (x: unknown): number | null => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < 5 ? (x as number) : null);
const idStr = (x: unknown): string => (typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x) ? x : newId());

function item(x: unknown, map: GameMap): Item | null {
  if (!isObj(x) || typeof x.floor !== 'string' || !getFloor(map, x.floor)) return null;
  const base = { id: idStr(x.id), floor: x.floor };
  switch (x.k) {
    case 'op': {
      const at = pt(x.at), p = slot(x.p);
      return at && p !== null ? { ...base, k: 'op', p, at } : null;
    }
    case 'route': {
      if (!Array.isArray(x.pts)) return null;
      const pts = x.pts.slice(0, LIMITS.routePts).map(pt);
      if (pts.length < 2 || pts.some(q => !q)) return null;
      return { ...base, k: 'route', p: slot(x.p), pts: pts as Pt[] };
    }
    case 'util': {
      const at = pt(x.at);
      return at && typeof x.u === 'string' && UTIL_BY_ID.has(x.u) ? { ...base, k: 'util', p: slot(x.p), u: x.u, at } : null;
    }
    case 'note': {
      const at = pt(x.at), text = str(x.text, LIMITS.text).trim();
      return at && text ? { ...base, k: 'note', p: slot(x.p), at, text } : null;
    }
    default:
      return null;
  }
}

/**
 * A well-formed strat from untrusted input (local storage, a shared link, a file), or
 * null. Unknown fields are dropped, numbers clamped, text cut to length; items that
 * don't fit the map are left out. Anchors are recomputed, never trusted.
 */
export function sanitize(x: unknown): Strat | null {
  if (!isObj(x) || x.v !== 1 || typeof x.map !== 'string') return null;
  const map = getMap(x.map);
  if (!map) return null;
  const side: Side | null = x.side === 'def' ? 'def' : x.side === 'atk' ? 'atk' : null;
  if (!side) return null;
  const players: Player[] = Array.from({ length: 5 }, (_, i) => {
    const p = Array.isArray(x.players) && isObj(x.players[i]) ? x.players[i] as Record<string, unknown> : {};
    return { name: str(p.name, LIMITS.player), op: str(p.op, LIMITS.player), role: str(p.role, LIMITS.player) };
  });
  const phases: Phase[] = (Array.isArray(x.phases) ? x.phases : []).slice(0, LIMITS.phases).filter(isObj).map(ph => {
    const items = (Array.isArray(ph.items) ? ph.items : []).slice(0, LIMITS.items).map(i => item(i, map)).filter((i): i is Item => !!i);
    // one operator token per player per phase: keep the last
    const seen = new Set<number>();
    const kept = items.reverse().filter(i => i.k !== 'op' || (!seen.has(i.p) && seen.add(i.p))).reverse();
    return { name: str(ph.name, LIMITS.phaseName) || 'Phase', items: kept };
  });
  if (!phases.length) phases.push({ name: DEFAULT_PHASES[side][0], items: [] });
  const ids = new Set<string>();
  for (const ph of phases) for (const it of ph.items) { while (ids.has(it.id)) it.id = newId(); ids.add(it.id); }
  const time = (t: unknown) => (typeof t === 'number' && Number.isFinite(t) && t > 0 ? Math.floor(t) : Date.now());
  const site = typeof x.site === 'string' && map.sites.some(s => s.id === x.site) ? x.site : null;
  return anchor({
    v: 1,
    id: idStr(x.id),
    name: str(x.name, LIMITS.name).trim() || 'Untitled strat',
    map: map.id,
    side,
    site,
    players,
    phases,
    notes: str(x.notes, LIMITS.notes),
    created: time(x.created),
    updated: time(x.updated),
  });
}
