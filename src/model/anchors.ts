// Callout anchors: which callouts each item sat in when the strat was last saved.
import { getFloor, getMap } from '../data/maps';
import { FloorIndex } from './geometry';
import { kindOf } from './kinds';
import type { Item, Strat } from './strat';

/** Records each item's callouts from the map data. Returns the same strat. */
export function anchor(s: Strat): Strat {
  const map = getMap(s.map);
  if (!map) return s;
  for (const ph of s.phases) {
    for (const it of ph.items) {
      const floor = getFloor(map, it.floor);
      if (floor) kindOf(it).anchor(it, FloorIndex.of(floor));
    }
  }
  return s;
}

/** Items anchored to a callout the map data no longer has (after a rename or a rework). */
export function staleItems(s: Strat): Item[] {
  const map = getMap(s.map);
  if (!map) return [];
  const out: Item[] = [];
  for (const ph of s.phases) {
    for (const it of ph.items) {
      const floor = getFloor(map, it.floor);
      const index = floor && FloorIndex.of(floor);
      if (!index || kindOf(it).anchorIds(it).some(id => !index.callout(id))) out.push(it);
    }
  }
  return out;
}
