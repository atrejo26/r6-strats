// The one way untrusted data becomes a strat: local storage, shared links and files all come
// through sanitize(). Unknown fields are dropped, numbers clamped, text cut to length, and items
// that don't fit the map are left out. Anchors are recomputed, never trusted.
import { getFloor, getMap, type GameMap } from '../data/maps';
import type { Side } from '../data/catalog';
import { anchor } from './anchors';
import { isItemKey, kindOf, KINDS } from './kinds';
import { LIMITS, PLAYERS } from './limits';
import { isId, isObj, newId, str, time } from './parse';
import { DEFAULT_PHASES, type Item, type Phase, type Player, type Strat, type StratVideo } from './strat';
import { readVideoLink } from './video';

function item(x: unknown, map: GameMap): Item | null {
  if (!isObj(x) || !isItemKey(x.k) || typeof x.floor !== 'string' || !getFloor(map, x.floor)) return null;
  return KINDS[x.k].parse(x, { id: isId(x.id) ? x.id : newId(), floor: x.floor });
}

function phase(x: Record<string, unknown>, map: GameMap): Phase {
  const raw = Array.isArray(x.items) ? x.items.slice(0, LIMITS.items) : [];
  const items = raw.map(i => item(i, map)).filter((i): i is Item => !!i);
  // items that can't share a phase (one operator per player): keep the last
  const seen = new Set<string>();
  const kept = items.reverse().filter(i => {
    const key = kindOf(i).uniqueKey(i);
    return key === null || (!seen.has(key) && !!seen.add(key));
  }).reverse();
  const ph: Phase = { name: str(x.name, LIMITS.phaseName).trim() || 'Phase', items: kept };
  if (isId(x.ref)) ph.ref = x.ref;
  return ph;
}

function videos(x: unknown): StratVideo[] {
  const raw = Array.isArray(x) ? x.slice(0, LIMITS.videos).filter(isObj) : [];
  const ids = new Set<string>();
  return raw.flatMap(v => {
    const link = readVideoLink(v);
    if (!link) return [];
    let id = isId(v.id) ? v.id : newId();
    while (ids.has(id)) id = newId();
    ids.add(id);
    return [{ id, ...link }];
  });
}

export function sanitize(x: unknown): Strat | null {
  if (!isObj(x) || x.v !== 1 || typeof x.map !== 'string') return null;
  const map = getMap(x.map);
  if (!map) return null;
  const side: Side | null = x.side === 'def' ? 'def' : x.side === 'atk' ? 'atk' : null;
  if (!side) return null;
  const players: Player[] = Array.from({ length: PLAYERS }, (_, i) => {
    const p = Array.isArray(x.players) && isObj(x.players[i]) ? (x.players[i] as Record<string, unknown>) : {};
    return { name: str(p.name, LIMITS.player).trim(), op: str(p.op, LIMITS.player).trim(), role: str(p.role, LIMITS.player).trim() };
  });
  const phases = (Array.isArray(x.phases) ? x.phases.slice(0, LIMITS.phases) : []).filter(isObj).map(ph => phase(ph, map));
  if (!phases.length) phases.push({ name: DEFAULT_PHASES[side][0], items: [] });
  // ids are unique across the strat
  const ids = new Set<string>();
  for (const ph of phases) for (const it of ph.items) { while (ids.has(it.id)) it.id = newId(); ids.add(it.id); }
  const now = Date.now();
  return anchor({
    v: 1,
    id: isId(x.id) ? x.id : newId(),
    name: str(x.name, LIMITS.name).trim() || 'Untitled strat',
    map: map.id,
    side,
    site: typeof x.site === 'string' && map.sites.some(s => s.id === x.site) ? x.site : null,
    players,
    phases,
    notes: str(x.notes, LIMITS.notes),
    videos: videos(x.videos),
    created: time(x.created, now),
    updated: time(x.updated, now),
  });
}
