// The map data: floors, callouts with their outlined areas, and bomb sites.
// Built by tools/import_drill.py and tools/extract_sites.py; all positions are in
// 0-1 coordinates of each floor's in-game image.
import raw from './maps.json';

export type Pt = [number, number];
export type Zone = Pt[][];

export interface Callout {
  id: string;
  name: string;
  room: boolean;
  at: Pt;
  full?: string;
  what?: string;
  note?: string;
  short?: string;
  aliases?: string[];
  zone: Zone | null;
  roomZone?: Zone;
  in?: string; // the main room a spot sits in
}

export interface Floor {
  name: string;
  image: string;
  w: number;
  h: number;
  callouts: Callout[];
}

export interface Bomb { label: string; at: Pt; callout: string }
export interface Site { id: string; floor: string; name: string; bombs: Bomb[] }
export interface GameMap { id: string; name: string; floors: Floor[]; sites: Site[] }

export const MAPS: GameMap[] = (raw as unknown as { maps: GameMap[] }).maps;
export const SOURCE = (raw as unknown as { source: Record<string, string> }).source;

const byId = new Map(MAPS.map(m => [m.id, m]));

export function getMap(id: string): GameMap | undefined {
  return byId.get(id);
}

export function getFloor(map: GameMap, name: string): Floor | undefined {
  return map.floors.find(f => f.name === name);
}

export function getCallout(floor: Floor, id: string | undefined): Callout | undefined {
  return id ? floor.callouts.find(c => c.id === id) : undefined;
}

export function imageUrl(floor: Floor): string {
  return import.meta.env.BASE_URL + floor.image;
}
