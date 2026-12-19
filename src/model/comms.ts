// The strat as text, in callouts: one line per player per phase, plus the team's items. What the
// comms panel shows, the PNG prints, and "Copy as text" puts on the clipboard.
import { getFloor, getMap, type GameMap } from '../data/maps';
import { FloorIndex } from './geometry';
import { kindOf } from './kinds';
import { PLAYERS } from './limits';
import { sideName, type Item, type Phase, type Strat } from './strat';
import { Video, videoTitle, type VideoLink } from './video';

export interface CommsLine { p: number | null; who: string; parts: string[] }

/** Who a slot is: "Valkyrie (Ana)", "Valkyrie", "Ana", "Player 3", or "Team" for null. */
export function playerLabel(s: Strat, p: number | null): string {
  if (p === null) return 'Team';
  const pl = s.players[p];
  if (pl.op && pl.name) return `${pl.op} (${pl.name})`;
  return pl.op || pl.name || `Player ${p + 1}`;
}

export class CommsWriter {
  private readonly map: GameMap | undefined;

  constructor(private readonly strat: Strat) {
    this.map = getMap(strat.map);
  }

  /** How one item reads: "2F Tuck in Archives", "2F Office → Tuck → Archives". */
  itemText(it: Item, withFloor = true): string {
    const floor = this.map && getFloor(this.map, it.floor);
    if (!this.map || !floor) return '';
    const tag = withFloor && this.map.floors.length > 1 ? `${it.floor} ` : '';
    return kindOf(it).describe(it, FloorIndex.of(floor), tag);
  }

  /** Where an item is: "2F Office" (its first point's callout). */
  place(it: Item): string {
    const floor = this.map && getFloor(this.map, it.floor);
    if (!this.map || !floor) return '';
    const tag = this.map.floors.length > 1 ? `${it.floor} ` : '';
    return tag + FloorIndex.of(floor).describe(kindOf(it).points(it)[0]).text;
  }

  /** One phase: each player's items (position first, then routes, utility, notes), then the team's. */
  phaseLines(phase: Phase): CommsLine[] {
    const lines: CommsLine[] = [];
    const slots: (number | null)[] = [...Array.from({ length: PLAYERS }, (_, i) => i), null];
    for (const p of slots) {
      const items = phase.items.filter(i => i.p === p).sort((a, b) => kindOf(a).commsOrder - kindOf(b).commsOrder);
      if (items.length) lines.push({ p, who: playerLabel(this.strat, p), parts: items.map(i => this.itemText(i)) });
    }
    return lines;
  }

  /** The whole strat, or one phase, as plain text ready to paste into Discord. */
  text(onlyPhase?: number): string {
    const s = this.strat, map = this.map;
    if (!map) return '';
    const site = map.sites.find(x => x.id === s.site);
    const out = [s.name, `${map.name} · ${sideName(s.side)}${site ? ` · ${site.floor} ${site.name}` : ''}`, ''];
    s.players.forEach((pl, i) => out.push(`${i + 1}. ${[pl.op, pl.name, pl.role].filter(Boolean).join(' · ') || `Player ${i + 1}`}`));
    s.phases.forEach((ph, i) => {
      if (onlyPhase !== undefined && onlyPhase !== i) return;
      out.push('', `${ph.name}:`);
      const lines = this.phaseLines(ph);
      if (!lines.length) out.push('  (nothing placed)');
      for (const l of lines) out.push(`  ${l.who}: ${l.parts.join('; ')}`);
    });
    if (s.notes.trim() && onlyPhase === undefined) out.push('', s.notes.trim());
    const videos = this.videoLines(onlyPhase);
    if (videos.length) out.push('', 'Videos:', ...videos);
    return out.join('\n');
  }

  /** Each video with its link: the strat's own list (for the whole strat), then those pinned on the map. */
  private videoLines(onlyPhase?: number): string[] {
    const line = (v: VideoLink, where = '') => `  ${videoTitle(v)}${where}: ${Video.read(v.url, v.start)?.watchUrl ?? v.url}`;
    const own = onlyPhase === undefined ? this.strat.videos.map(v => line(v)) : [];
    const pinned = this.strat.phases.flatMap((ph, i) => onlyPhase !== undefined && onlyPhase !== i ? [] : ph.items.flatMap(it => {
      const v = kindOf(it).video(it);
      return v ? [line(v, ` (${ph.name}, ${this.place(it)})`)] : [];
    }));
    return [...own, ...pinned];
  }
}
