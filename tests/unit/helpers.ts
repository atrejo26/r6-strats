import { getFloor, getMap, type Floor, type GameMap, type Pt } from '../../src/data/maps';
import { FloorIndex } from '../../src/model/geometry';
import { newId } from '../../src/model/parse';
import { createStrat, type Item, type NoteItem, type OpItem, type RouteItem, type Strat, type UtilItem, type VideoItem } from '../../src/model/strat';
import { validated } from './validated';

export function border(): { map: GameMap; f2: Floor; ix: FloorIndex } {
  const map = getMap('border')!;
  const f2 = getFloor(map, '2F')!;
  return { map, f2, ix: FloorIndex.of(f2) };
}

// Border 2F spots from src/data/maps.json
export const OFFICE: Pt = [0.6975, 0.4037];
export const TUCK: Pt = [0.663, 0.3026];      // a spot inside Archives
export const ARCHIVES: Pt = [0.5517, 0.2391];
export const WALL: Pt = [0.62, 0.36];         // between Fountain and Office

export const op = (p: number, at: Pt, floor = '2F'): OpItem => ({ id: newId(), k: 'op', p, at, floor });
export const route = (p: number | null, pts: Pt[], floor = '2F'): RouteItem => ({ id: newId(), k: 'route', p, pts, floor });
export const util = (p: number | null, u: string, at: Pt, floor = '2F'): UtilItem => ({ id: newId(), k: 'util', p, u, at, floor });
export const video = (p: number | null, at: Pt, url: string, title = '', start = 0, floor = '2F'): VideoItem => ({ id: newId(), k: 'video', p, at, url, title, start, floor });
export const note = (p: number | null, at: Pt, text: string, floor = '2F'): NoteItem => ({ id: newId(), k: 'note', p, at, text, floor });

/** Border defence on 2F Armory / Archives, with Valkyrie (and Mira as player 2) and one of each item. */
export function sample(): Strat {
  const s = createStrat('border', 'def', '4');
  s.players[0].op = 'Valkyrie';
  s.players[1] = { name: 'Bo', op: 'Mira', role: '' };
  const items: Item[] = [op(0, OFFICE), route(0, [OFFICE, TUCK, ARCHIVES]), util(1, 'shield', TUCK), note(null, ARCHIVES, 'hold')];
  s.phases[0].items.push(...items);
  return validated(s);
}
