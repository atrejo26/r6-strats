import { getFloor, getMap, type Floor, type GameMap, type Pt } from '../../src/data/maps';
import { newId, type Item } from '../../src/model/strat';

export function border(): { map: GameMap; f2: Floor } {
  const map = getMap('border')!;
  return { map, f2: getFloor(map, '2F')! };
}

// Border 2F spots from src/data/maps.json
export const OFFICE: Pt = [0.6975, 0.4037];
export const TUCK: Pt = [0.663, 0.3026];      // a spot inside Archives
export const ARCHIVES: Pt = [0.5517, 0.2391];

export const op = (p: number, at: Pt, floor = '2F'): Item => ({ id: newId(), k: 'op', p, at, floor });
export const route = (p: number | null, pts: Pt[], floor = '2F'): Item => ({ id: newId(), k: 'route', p, pts, floor });
export const util = (p: number | null, u: string, at: Pt, floor = '2F'): Item => ({ id: newId(), k: 'util', p, u, at, floor });
export const note = (p: number | null, at: Pt, text: string, floor = '2F'): Item => ({ id: newId(), k: 'note', p, at, text, floor });
