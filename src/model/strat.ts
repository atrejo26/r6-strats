// A strat is data, not a picture: players, phases, and items placed on floors. Each item is
// anchored to the callout it sits in (`c`, and `via` for a route) whenever the strat is saved,
// so a later map update can tell which strats it affects (see ItemKind.anchor).
import { MAPS, getMap, type Pt } from '../data/maps';
import type { Side } from '../data/catalog';
import { LIMITS, PLAYERS } from './limits';
import { newId } from './parse';
import type { VideoLink } from './video';

export interface Player { name: string; op: string; role: string }

export interface ItemBase { id: string; floor: string; c?: string }
export interface OpItem extends ItemBase { k: 'op'; p: number; at: Pt }
export interface RouteItem extends ItemBase { k: 'route'; p: number | null; pts: Pt[]; via?: string[] }
export interface UtilItem extends ItemBase { k: 'util'; p: number | null; u: string; at: Pt }
export interface NoteItem extends ItemBase { k: 'note'; p: number | null; at: Pt; text: string }
export interface VideoItem extends ItemBase, VideoLink { k: 'video'; p: number | null; at: Pt }
export type Item = OpItem | RouteItem | UtilItem | NoteItem | VideoItem;
export type ItemKey = Item['k'];

/** A phase. `ref` names a picture kept on this device (from imported slides) to redraw it from. */
export interface Phase { name: string; items: Item[]; ref?: string }

/** A video in the strat's own list: one that explains the whole strat rather than one spot. */
export interface StratVideo extends VideoLink { id: string }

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
  videos: StratVideo[];
  created: number;
  updated: number;
}

export const DEFAULT_PHASES: Record<Side, readonly string[]> = {
  atk: ['Prep', 'Execute', 'Post-plant'],
  def: ['Setup', 'Round start', 'Retake'],
};

export const sideName = (side: Side): string => (side === 'atk' ? 'Attack' : 'Defence');

export function emptyPlayers(): Player[] {
  return Array.from({ length: PLAYERS }, () => ({ name: '', op: '', role: '' }));
}

export function createStrat(mapId: string, side: Side, siteId: string | null, name = ''): Strat {
  const map = getMap(mapId) ?? MAPS[0];
  const site = map.sites.find(s => s.id === siteId) ?? null;
  const now = Date.now();
  const auto = `${map.name} ${side === 'atk' ? 'attack' : 'defence'}${site ? `, ${site.name}` : ''}`;
  return {
    v: 1,
    id: newId(),
    name: (name.trim() || auto).slice(0, LIMITS.name),
    map: map.id,
    side,
    site: site?.id ?? null,
    players: emptyPlayers(),
    phases: [{ name: DEFAULT_PHASES[side][0], items: [] }],
    notes: '',
    videos: [],
    created: now,
    updated: now,
  };
}

/** A copy with a new id and name, for "Duplicate" and for saving a shared strat. */
export function copyStrat(s: Strat, name = s.name): Strat {
  const now = Date.now();
  return { ...structuredClone(s), id: newId(), name: name.slice(0, LIMITS.name), created: now, updated: now };
}

/** The name a phase added after `count` phases gets. */
export function nextPhaseName(side: Side, count: number): string {
  return DEFAULT_PHASES[side][count] ?? `Phase ${count + 1}`;
}
