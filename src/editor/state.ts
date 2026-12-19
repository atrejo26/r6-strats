// Everything the editor knows, in one place: the strat being edited, the phase, floor, player,
// tool and selection, undo history and autosave. The parts of the page read it and change it
// only through its methods, and listen for the topics they show. It touches no DOM, so all of
// the editor's behaviour is unit-tested in Node (tests/unit/state.test.ts).
import { getFloor, getMap, type Floor, type GameMap, type Pt } from '../data/maps';
import { utilityFor } from '../data/catalog';
import { staleItems } from '../model/anchors';
import { CommsWriter } from '../model/comms';
import { FloorIndex } from '../model/geometry';
import { History } from '../model/history';
import { LIMITS, PLAYERS } from '../model/limits';
import { newId } from '../model/parse';
import type { StratRepository } from '../model/store';
import { nextPhaseName, type Item, type Phase, type Player, type Strat } from '../model/strat';
import { Video } from '../model/video';
import { Emitter } from './emitter';
import { VideoEditor, VIDEO_HELP } from './videos';

export type Topic =
  | 'meta'       // name, site, notes
  | 'videos'     // the strat's own list of videos
  | 'players'    // operators, names, roles
  | 'items'      // what's placed in the current phase
  | 'moved'      // one item moved while dragging (detail: its id)
  | 'phases'     // the list of phases
  | 'phase'      // which phase is shown
  | 'floor'      // which floor is shown
  | 'player'     // which player new items belong to
  | 'tool'       // the tool, utility kind, note text or video link
  | 'selection'  // the selected item
  | 'draft'      // the route being drawn
  | 'history'    // what undo and redo can do
  | 'notice';    // a message for the person (detail: the text)

export const SAVE_DELAY = 400;

export interface EditorOptions {
  readonly?: boolean;
  /** Where autosave writes; none for a shared strat that hasn't been saved. */
  repository?: StratRepository | null;
}

export class EditorState {
  readonly events = new Emitter<Topic>();
  readonly map: GameMap;
  readonly readonly: boolean;
  private s: Strat;
  private phaseIndex = 0;
  private floorRef: Floor;
  private playerSlot: number | null = 0;
  private toolId = 'select';
  private utilId: string;
  private note = '';
  private video = { url: '', title: '' };
  private selectedId: string | null = null;
  private draftPts: Pt[] | null = null;
  private readonly history = new History();
  private editStart: string | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly repository: StratRepository | null;
  /** The strat's own video list, and changes to pinned videos. */
  readonly videos = new VideoEditor(this);

  constructor(strat: Strat, o: EditorOptions = {}) {
    const map = getMap(strat.map);
    if (!map) throw new Error(`Unknown map ${strat.map}`);
    this.s = strat;
    this.map = map;
    this.readonly = !!o.readonly;
    this.repository = this.readonly ? null : o.repository ?? null;
    const site = map.sites.find(x => x.id === strat.site);
    const first = strat.phases[0]?.items[0];
    this.floorRef = getFloor(map, site?.floor ?? first?.floor ?? '') ?? map.floors[0];
    this.utilId = utilityFor(strat.side)[0].id;
  }

  // ---------------------------------------------------------------- reading ----

  get strat(): Readonly<Strat> { return this.s; }
  get phase(): number { return this.phaseIndex; }
  get currentPhase(): Phase { return this.s.phases[this.phaseIndex]; }
  get items(): Item[] { return this.currentPhase.items; }
  get floor(): Floor { return this.floorRef; }
  get index(): FloorIndex { return FloorIndex.of(this.floorRef); }
  get player(): number | null { return this.playerSlot; }
  get tool(): string { return this.toolId; }
  get util(): string { return this.utilId; }
  get noteText(): string { return this.note; }
  get videoDraft(): Readonly<{ url: string; title: string }> { return this.video; }
  get selected(): string | null { return this.selectedId; }
  get draft(): readonly Pt[] | null { return this.draftPts; }
  get canUndo(): boolean { return this.history.canUndo; }
  get canRedo(): boolean { return this.history.canRedo; }

  item(id: string | null): Item | undefined {
    return id === null ? undefined : this.items.find(i => i.id === id);
  }

  /** Items on the shown floor in the shown phase. */
  itemsOnFloor(phase = this.phaseIndex): Item[] {
    return (this.s.phases[phase]?.items ?? []).filter(i => i.floor === this.floorRef.name);
  }

  countOn(floor: string): number {
    return this.items.filter(i => i.floor === floor).length;
  }

  comms(): CommsWriter {
    return new CommsWriter(this.s);
  }

  staleCount(): number {
    return staleItems(this.s).length;
  }

  // ---------------------------------------------------------------- changes ----

  /** A change with one undo step. Returns false (and changes nothing) when read-only. */
  change(fn: (s: Strat) => void, topics: readonly Topic[] = ['items']): boolean {
    if (this.readonly) return false;
    this.history.push(this.s);
    fn(this.s);
    this.changed([...topics, 'history']);
    return true;
  }

  /** Starts an edit made of many small changes (typing, dragging): one undo step for all. */
  beginEdit(): void {
    if (!this.readonly) this.editStart = JSON.stringify(this.s);
  }

  /** A small change within an edit: saved and shown, with no undo step of its own. */
  edit(fn: (s: Strat) => void, topics: readonly Topic[]): void {
    if (this.readonly) return;
    fn(this.s);
    this.changed(topics);
  }

  /** Ends the edit; the undo step is kept only if something changed. */
  endEdit(topics: readonly Topic[] = []): void {
    const start = this.editStart;
    this.editStart = null;
    if (start === null || start === JSON.stringify(this.s)) return;
    this.history.push(start);
    this.events.emit([...topics, 'history']);
  }

  setName(v: string): void { this.edit(() => { this.s.name = v.trim().slice(0, LIMITS.name) || 'Untitled strat'; }, ['meta']); }
  setNotes(v: string): void { this.edit(() => { this.s.notes = v.slice(0, LIMITS.notes); }, ['meta']); }
  setPhaseName(v: string): void { this.edit(() => { this.currentPhase.name = v.trim().slice(0, LIMITS.phaseName) || 'Phase'; }, ['phases']); }

  setPlayer(slot: number, field: keyof Player, v: string): void {
    if (slot < 0 || slot >= PLAYERS) return;
    const topics: Topic[] = field === 'role' ? ['players'] : ['players', 'items'];
    const set = () => { this.s.players[slot][field] = v.trim().slice(0, LIMITS.player); };
    if (field === 'role') this.change(set, topics); else this.edit(set, topics);
  }

  setSite(id: string | null): void {
    const site = this.map.sites.find(x => x.id === id) ?? null;
    this.change(() => { this.s.site = site?.id ?? null; }, ['meta', 'items']);
    if (site) this.showFloor(site.floor);
  }

  // ------------------------------------------------------------- what's shown ----

  showPlayer(p: number | null): void {
    this.playerSlot = p !== null && (p < 0 || p >= PLAYERS) ? 0 : p;
    this.events.emit(['player', 'draft']);
  }

  setTool(id: string): void {
    if (id === this.toolId) return;
    this.finishDraft();
    this.toolId = id;
    if (id !== 'select') this.selectedId = null;
    this.events.emit(['tool', 'selection']);
  }

  setUtil(id: string): void { this.utilId = id; this.events.emit('tool'); }
  setNoteText(v: string): void { this.note = v.slice(0, LIMITS.text); }
  setVideoDraft(url: string, title: string): void { this.video = { url: url.slice(0, LIMITS.url), title: title.slice(0, LIMITS.videoTitle) }; }

  select(id: string | null): void {
    if (id === this.selectedId) return;
    this.selectedId = id && this.item(id) ? id : null;
    this.events.emit('selection');
  }

  showFloor(name: string): void {
    const f = getFloor(this.map, name);
    if (!f || f === this.floorRef) return;
    this.finishDraft();
    this.floorRef = f;
    this.selectedId = null;
    this.events.emit(['floor', 'items', 'selection']);
  }

  showPhase(i: number): void {
    if (i < 0 || i >= this.s.phases.length) return;
    this.finishDraft();
    this.phaseIndex = i;
    this.selectedId = null;
    this.events.emit(['phase', 'phases', 'items', 'selection']);
  }

  /** A new phase after this one, starting from this phase's operator positions. */
  addPhase(): void {
    if (this.s.phases.length >= LIMITS.phases) { this.notice(`A strat has at most ${LIMITS.phases} phases.`); return; }
    const ops = this.items.filter(i => i.k === 'op').map(i => ({ ...structuredClone(i), id: newId() }));
    const at = this.phaseIndex + 1;
    if (this.change(() => { this.s.phases.splice(at, 0, { name: nextPhaseName(this.s.side, this.s.phases.length), items: ops }); }, ['phases'])) this.showPhase(at);
  }

  deletePhase(): void {
    if (this.s.phases.length < 2) return;
    const at = this.phaseIndex;
    if (this.change(() => { this.s.phases.splice(at, 1); }, ['phases'])) {
      this.phaseIndex = -1;
      this.showPhase(Math.max(0, at - 1));
      this.notice('Phase deleted. Undo brings it back.');
    }
  }

  // ------------------------------------------------------------------ items ----

  /** Adds an item to the shown phase, if there's room. */
  add(it: Item): boolean {
    if (this.items.length >= LIMITS.items) { this.notice(`A phase holds at most ${LIMITS.items} items.`); return false; }
    return this.change(() => { this.items.push(it); });
  }

  /** Puts the selected player's operator at a point (moving it if it's already placed). */
  placeOperator(at: Pt): void {
    const p = this.playerSlot;
    if (p === null) { this.notice('Pick a player (1 to 5) to place their operator.'); return; }
    const floor = this.floorRef.name;
    const existing = this.items.find(i => i.k === 'op' && i.p === p);
    if (existing) this.change(() => { Object.assign(existing, { at, floor }); });
    else this.add({ id: newId(), k: 'op', p, floor, at });
  }

  placeUtility(at: Pt): void {
    this.add({ id: newId(), k: 'util', p: this.playerSlot, floor: this.floorRef.name, u: this.utilId, at });
  }

  placeNote(at: Pt): boolean {
    const text = this.note.trim();
    if (!text) { this.notice('Type the note first, then click where it goes.'); return false; }
    const ok = this.add({ id: newId(), k: 'note', p: this.playerSlot, floor: this.floorRef.name, at, text });
    if (ok) { this.note = ''; this.events.emit('tool'); }
    return ok;
  }

  /** Pins the video link being typed at a point, for the selected player or the team. */
  placeVideo(at: Pt): boolean {
    const v = Video.read(this.video.url);
    if (!v) { this.notice(VIDEO_HELP); return false; }
    const { url, start } = v, title = this.video.title.trim();
    const ok = this.add({ id: newId(), k: 'video', p: this.playerSlot, floor: this.floorRef.name, at, url, start, title });
    if (ok) { this.video = { url: '', title: '' }; this.events.emit('tool'); }
    return ok;
  }

  remove(id: string): void {
    if (!this.item(id)) return;
    const ph = this.currentPhase;
    this.change(() => { ph.items = ph.items.filter(i => i.id !== id); });
    if (this.selectedId === id) { this.selectedId = null; this.events.emit('selection'); }
  }

  /** Swaps an item for a changed copy during a drag: shown at once, one undo step at the end. */
  replace(next: Item): void {
    const list = this.items, i = list.findIndex(x => x.id === next.id);
    if (i < 0 || this.readonly) return;
    list[i] = next;
    this.events.emit('moved', next.id);
  }

  /** Gives an item to a player, or the team (null). Operators always belong to their player. */
  assign(id: string, p: number | null): void {
    const it = this.item(id);
    if (!it || it.k === 'op') return;
    this.change(() => { it.p = p; }, ['items', 'selection']);
  }

  setNoteItemText(id: string, v: string): void {
    const it = this.item(id);
    const text = v.trim().slice(0, LIMITS.text);
    if (it?.k === 'note' && text) this.edit(() => { it.text = text; }, ['items']);
  }

  // ------------------------------------------------------------------ routes ----

  /** Adds a point to the route being drawn; a full route is finished instead. */
  addRoutePoint(at: Pt): void {
    if (this.readonly) return;
    if (this.draftPts && this.draftPts.length >= LIMITS.routePts) { this.finishDraft(); return; }
    this.draftPts = [...(this.draftPts ?? []), at];
    this.events.emit('draft');
  }

  /** Turns the route being drawn into an item (two points or more), or drops it. */
  finishDraft(): void {
    const pts = this.draftPts;
    if (!pts) return;
    this.draftPts = null;
    if (pts.length >= 2) this.add({ id: newId(), k: 'route', p: this.playerSlot, floor: this.floorRef.name, pts });
    this.events.emit('draft');
  }

  cancelDraft(): void {
    if (!this.draftPts) return;
    this.draftPts = null;
    this.events.emit('draft');
  }

  // ------------------------------------------------------------- undo, save ----

  undo(): void {
    this.cancelDraft();
    const prev = this.history.undo(this.s);
    if (prev) this.restore(prev);
  }

  redo(): void {
    const next = this.history.redo(this.s);
    if (next) this.restore(next);
  }

  /** Writes any change waiting for autosave now. */
  flush(): void {
    if (this.saveTimer === null) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.repository && !this.repository.save(this.s)) {
      this.notice("Couldn't save in this browser (storage full or blocked). Download the file to keep this strat.");
    }
  }

  dispose(): void {
    this.flush();
    this.events.clear();
  }

  notice(text: string): void {
    this.events.emit('notice', text);
  }

  private restore(s: Strat): void {
    this.s = s;
    this.phaseIndex = Math.min(this.phaseIndex, s.phases.length - 1);
    if (!this.item(this.selectedId)) this.selectedId = null;
    this.changed(['meta', 'players', 'phases', 'phase', 'items', 'selection', 'history']);
  }

  private changed(topics: readonly Topic[]): void {
    this.scheduleSave();
    this.events.emit(topics);
  }

  private scheduleSave(): void {
    if (!this.repository) return;
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DELAY);
  }
}
