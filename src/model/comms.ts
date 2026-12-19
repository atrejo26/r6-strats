// The strat as text, in callouts: one line per player per phase, plus team items.
import { getFloor, getMap, type Floor, type GameMap } from '../data/maps';
import { UTIL_BY_ID } from '../data/catalog';
import { between, describe, routeVia } from './geometry';
import type { Item, Phase, Strat } from './strat';

export interface CommsLine { p: number | null; who: string; parts: string[] }

function floorTag(map: GameMap, floor: string): string {
  return map.floors.length > 1 ? `${floor} ` : '';
}

/** How one item reads: "Tuck in Archives", "Office → Tuck → Archives", "reinforce Armory / Archives". */
export function itemText(map: GameMap, it: Item, withFloor = true): string {
  const floor = getFloor(map, it.floor) as Floor;
  const tag = withFloor ? floorTag(map, it.floor) : '';
  switch (it.k) {
    case 'op':
      return tag + describe(floor, it.at).text;
    case 'route': {
      const via = routeVia(floor, it.pts).map(c => c.name);
      return tag + (via.length > 1 ? via.join(' → ') : `move ${describe(floor, it.pts[it.pts.length - 1]).text}`);
    }
    case 'util': {
      const kind = UTIL_BY_ID.get(it.u);
      const label = (kind?.label ?? it.u).toLowerCase();
      if (kind?.wall) {
        const rooms = between(floor, it.at);
        if (rooms.length === 2) return `${label} ${tag}${rooms[0].name} / ${rooms[1].name}`;
      }
      return `${label} ${tag}${describe(floor, it.at).text}`;
    }
    case 'note':
      return `“${it.text}” (${tag}${describe(floor, it.at).text})`;
  }
}

export function playerLabel(s: Strat, p: number | null): string {
  if (p === null) return 'Team';
  const pl = s.players[p];
  if (pl.op && pl.name) return `${pl.op} (${pl.name})`;
  return pl.op || pl.name || `Player ${p + 1}`;
}

/** The lines for one phase: each player's position first, then their routes, utility and notes. */
export function phaseLines(s: Strat, phase: Phase): CommsLine[] {
  const map = getMap(s.map);
  if (!map) return [];
  const order: Item['k'][] = ['op', 'route', 'util', 'note'];
  const lines: CommsLine[] = [];
  for (const p of [0, 1, 2, 3, 4, null]) {
    const items = phase.items.filter(i => i.p === p).sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
    if (!items.length) continue;
    lines.push({ p, who: playerLabel(s, p), parts: items.map(i => itemText(map, i)) });
  }
  return lines;
}

/** The whole strat as plain text, ready to paste into Discord. */
export function stratText(s: Strat, onlyPhase?: number): string {
  const map = getMap(s.map);
  if (!map) return '';
  const site = map.sites.find(x => x.id === s.site);
  const head = [s.name, `${map.name} · ${s.side === 'atk' ? 'Attack' : 'Defence'}${site ? ` · ${site.floor} ${site.name}` : ''}`];
  const roster = s.players.map((pl, i) => [pl.op, pl.name, pl.role].filter(Boolean).join(' · ') || `Player ${i + 1}`);
  const out = [...head, '', ...roster.map((r, i) => `${i + 1}. ${r}`)];
  s.phases.forEach((ph, i) => {
    if (onlyPhase !== undefined && onlyPhase !== i) return;
    out.push('', `${ph.name}:`);
    const lines = phaseLines(s, ph);
    if (!lines.length) out.push('  (nothing placed)');
    for (const l of lines) out.push(`  ${l.who}: ${l.parts.join('; ')}`);
  });
  if (s.notes.trim() && onlyPhase === undefined) out.push('', s.notes.trim());
  return out.join('\n');
}
