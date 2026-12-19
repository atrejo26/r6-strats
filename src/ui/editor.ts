// The strat editor: the floor board, players, tools, phases and the comms text.
import { getFloor, getMap, imageUrl, type Floor, type GameMap, type Pt } from '../data/maps';
import { ATTACKERS, COLORS, DEFENDERS, ROLES, TEAM_COLOR, UTIL_BY_ID, utilityFor } from '../data/catalog';
import { describe } from '../model/geometry';
import { History } from '../model/history';
import { phaseLines, itemText, stratText } from '../model/comms';
import { DEFAULT_PHASES, LIMITS, newId, staleItems, type Item, type Strat } from '../model/strat';
import { linkFor } from '../model/share';
import type { Store } from '../model/store';
import { clear, copyText, download, h, s, slug, toast } from './dom';
import { arrowDefs, color, drawItem, drawSites } from './draw';
import { exportPng } from './export';

type Tool = 'select' | 'op' | 'route' | 'util' | 'note' | 'erase';
const TOOLS: { id: Tool; label: string; key: string; hint: string }[] = [
  { id: 'select', label: 'Select', key: 'V', hint: 'Click an item to select it, drag to move it. Drag empty space to pan.' },
  { id: 'op', label: 'Operator', key: 'O', hint: "Click to place the selected player's operator. One per player per phase." },
  { id: 'route', label: 'Route', key: 'R', hint: 'Click to add points. Enter or double-click finishes, Esc cancels.' },
  { id: 'util', label: 'Utility', key: 'U', hint: 'Pick a kind, then click to place it.' },
  { id: 'note', label: 'Note', key: 'N', hint: 'Type the note, then click where it goes.' },
  { id: 'erase', label: 'Erase', key: 'E', hint: 'Click an item to delete it.' },
];

interface View { x: number; y: number; w: number; h: number }

export interface EditorOptions {
  store: Store;
  readonly?: boolean;
  onSaveCopy?: (s: Strat) => void;
  onExit: () => void;
}

export class Editor {
  readonly el: HTMLElement;
  private s: Strat;
  private map: GameMap;
  private floor: Floor;
  private phase = 0;
  private tool: Tool = 'select';
  private player: number | null = 0;
  private util: string;
  private selected: string | null = null;
  private draft: Pt[] | null = null;
  private view: View;
  private history = new History();
  private saveTimer = 0;
  private drag: { id?: string; start: Pt; orig: Item | null; moved: boolean; pan?: View; px?: [number, number] } | null = null;

  // parts of the page
  private svg!: SVGSVGElement;
  private gSites!: SVGGElement;
  private gGhost!: SVGGElement;
  private gItems!: SVGGElement;
  private gDraft!: SVGGElement;
  private img!: SVGImageElement;
  private readout!: HTMLElement;
  private floorTabs!: HTMLElement;
  private phaseTabs!: HTMLElement;
  private toolsBox!: HTMLElement;
  private utilBox!: HTMLElement;
  private noteInput!: HTMLInputElement;
  private hintEl!: HTMLElement;
  private inspector!: HTMLElement;
  private comms!: HTMLElement;
  private playersBox!: HTMLElement;
  private headerInfo!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private nameInput!: HTMLInputElement;
  private phaseName!: HTMLInputElement;
  private notesInput!: HTMLTextAreaElement;
  private staleNote!: HTMLElement;
  private keyHandler = (e: KeyboardEvent) => this.onKey(e);
  private resize = new ResizeObserver(() => this.renderItems());

  constructor(strat: Strat, private o: EditorOptions) {
    this.s = strat;
    this.map = getMap(strat.map)!;
    const site = this.map.sites.find(x => x.id === strat.site);
    const firstOp = strat.phases[0].items.find(i => i.k !== 'route') as { floor: string } | undefined;
    this.floor = getFloor(this.map, site?.floor ?? firstOp?.floor ?? this.map.floors[0].name) ?? this.map.floors[0];
    this.view = { x: 0, y: 0, w: this.floor.w, h: this.floor.h };
    this.util = utilityFor(strat.side)[0].id;
    this.el = this.build();
    this.refreshAll();
    document.addEventListener('keydown', this.keyHandler);
    this.resize.observe(this.svg);
  }

  destroy(): void {
    this.flushSave();
    document.removeEventListener('keydown', this.keyHandler);
    this.resize.disconnect();
  }

  // ---------- building the page ----------

  private build(): HTMLElement {
    const ro = this.o.readonly;
    this.nameInput = h('input', { id: 'strat-name', class: 'title-input', value: this.s.name, maxlength: LIMITS.name, 'aria-label': 'Strat name', disabled: ro });
    this.bindText(this.nameInput, v => { this.s.name = v.trim() || 'Untitled strat'; });
    this.headerInfo = h('div', { class: 'meta' });
    this.undoBtn = h('button', { id: 'undo', onclick: () => this.undo(), title: 'Undo (Ctrl+Z)' }, 'Undo');
    this.redoBtn = h('button', { id: 'redo', onclick: () => this.redo(), title: 'Redo (Ctrl+Shift+Z)' }, 'Redo');
    const header = h('header', { class: 'bar' },
      h('button', { id: 'back', class: 'ghost', onclick: () => this.o.onExit() }, '← Strats'),
      h('div', { class: 'title' }, this.nameInput, this.headerInfo),
      h('div', { class: 'actions' },
        ro ? null : this.undoBtn, ro ? null : this.redoBtn,
        h('button', { id: 'share', onclick: () => this.share() }, 'Share link'),
        h('button', { id: 'copy-text', onclick: () => this.copyAll() }, 'Copy as text'),
        h('button', { id: 'png', onclick: () => this.png() }, 'PNG'),
        h('button', { id: 'json', onclick: () => this.json() }, 'File'),
        ro ? h('button', { id: 'save-copy', class: 'primary', onclick: () => this.o.onSaveCopy?.(this.s) }, 'Save to my strats') : null,
      ),
    );

    this.svg = s('svg', { id: 'board', class: 'board', role: 'application', 'aria-label': 'Floor plan' });
    this.img = s('image', { x: 0, y: 0, preserveAspectRatio: 'none' });
    this.gSites = s('g');
    this.gGhost = s('g', { 'pointer-events': 'none' });
    this.gItems = s('g');
    this.gDraft = s('g', { 'pointer-events': 'none' });
    this.svg.append(arrowDefs(), this.img, this.gSites, this.gGhost, this.gItems, this.gDraft);
    this.svg.addEventListener('pointerdown', e => this.onDown(e));
    this.svg.addEventListener('pointermove', e => this.onMove(e));
    this.svg.addEventListener('pointerup', e => this.onUp(e));
    this.svg.addEventListener('pointercancel', () => { this.drag = null; });
    this.svg.addEventListener('pointerleave', () => { this.readout.textContent = ' '; });
    this.svg.addEventListener('dblclick', e => { if (this.tool === 'route') { e.preventDefault(); this.finishRoute(); } });
    this.svg.addEventListener('wheel', e => this.onWheel(e), { passive: false });

    this.floorTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Floors' });
    this.phaseTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Phases' });
    this.readout = h('div', { class: 'readout', id: 'readout' }, ' ');
    const zoom = h('div', { class: 'zoom' },
      h('button', { onclick: () => this.zoomBy(1 / 1.4), 'aria-label': 'Zoom in' }, '+'),
      h('button', { onclick: () => this.zoomBy(1.4), 'aria-label': 'Zoom out' }, '−'),
      h('button', { onclick: () => this.resetView(), 'aria-label': 'Fit floor' }, 'Fit'),
    );
    const boardCol = h('section', { class: 'board-col' },
      h('div', { class: 'board-top' }, this.floorTabs, this.phaseTabs),
      h('div', { class: 'board-wrap' }, this.svg, zoom),
      this.readout,
      h('p', { class: 'credit' }, "Floor art: R6Calls, built on Ubisoft's maps. Callouts: Paltry's call sheets via R6 Callout Drill."),
    );

    this.playersBox = h('div', { class: 'players', id: 'players' });
    this.toolsBox = h('div', { class: 'seg tools', role: 'toolbar', 'aria-label': 'Tools' });
    this.utilBox = h('div', { class: 'util-pick', id: 'util-pick' });
    this.noteInput = h('input', { id: 'note-text', placeholder: 'Note text, then click the map', maxlength: LIMITS.text });
    this.hintEl = h('p', { class: 'hint' });
    this.inspector = h('div', { class: 'inspector', id: 'inspector' });
    this.comms = h('div', { class: 'comms', id: 'comms' });
    this.phaseName = h('input', { id: 'phase-name', maxlength: LIMITS.phaseName, 'aria-label': 'Phase name', disabled: ro });
    this.bindText(this.phaseName, v => { this.s.phases[this.phase].name = v.trim() || 'Phase'; this.renderPhaseTabs(); });
    this.notesInput = h('textarea', { id: 'strat-notes', rows: 4, maxlength: LIMITS.notes, placeholder: 'Notes for the whole strat: calls, timings, what to do if an operator is banned…', disabled: ro });
    this.bindText(this.notesInput, v => { this.s.notes = v; });
    this.staleNote = h('p', { class: 'stale', hidden: true });

    const panel = h('aside', { class: 'panel' },
      ro ? h('p', { class: 'banner' }, 'A shared strat. Nothing is saved until you save it to your strats.') : null,
      this.staleNote,
      h('h2', {}, 'Players'),
      this.playersBox,
      ro ? null : h('div', { class: 'tool-section' },
        h('h2', {}, 'Tools'), this.toolsBox, this.utilBox, this.noteInput, this.hintEl),
      this.inspector,
      h('div', { class: 'comms-head' }, h('h2', {}, 'Comms'), h('button', { class: 'small', id: 'copy-phase', onclick: () => this.copyPhase() }, 'Copy phase')),
      h('label', { class: 'field' }, h('span', {}, 'Phase name'), this.phaseName),
      this.comms,
      h('h2', {}, 'Notes'),
      this.notesInput,
    );
    return h('div', { class: 'editor' }, header, h('main', { class: 'editor-main' }, boardCol, panel));
  }

  /** Text fields write straight into the strat; one undo step per edit, taken on focus. */
  private bindText(el: HTMLInputElement | HTMLTextAreaElement, set: (v: string) => void): void {
    let before: string | null = null;
    el.addEventListener('focus', () => { before = JSON.stringify(this.s); });
    el.addEventListener('input', () => { set(el.value); this.scheduleSave(); this.renderComms(); });
    el.addEventListener('change', () => {
      if (before && before !== JSON.stringify(this.s)) { this.history.push(JSON.parse(before)); this.renderUndo(); }
      before = JSON.stringify(this.s);
      this.renderItems();
    });
  }

  // ---------- rendering ----------

  private refreshAll(): void {
    this.nameInput.value = this.s.name;
    this.notesInput.value = this.s.notes;
    this.renderHeader();
    this.renderPlayers();
    this.renderFloorTabs();
    this.renderPhaseTabs();
    this.renderTools();
    this.renderBoard();
    this.renderPanel();
  }

  private renderPanel(): void {
    this.renderInspector();
    this.renderComms();
    this.renderUndo();
    const stale = staleItems(this.s);
    this.staleNote.hidden = !stale.length;
    this.staleNote.textContent = stale.length ? `${stale.length} item(s) were placed on callouts this map no longer has. Check them.` : '';
  }

  private renderHeader(): void {
    const site = this.map.sites.find(x => x.id === this.s.site);
    const siteSel = h('select', { id: 'site', 'aria-label': 'Site', disabled: this.o.readonly, onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value;
      this.change(() => { this.s.site = v || null; });
      const st = this.map.sites.find(x => x.id === v);
      if (st) this.setFloor(st.floor);
    } },
    h('option', { value: '', selected: !site }, 'No site'),
    this.map.sites.map(st => h('option', { value: st.id, selected: st.id === this.s.site }, `${st.floor} ${st.name}`)));
    clear(this.headerInfo, `${this.map.name} · ${this.s.side === 'atk' ? 'Attack' : 'Defence'} · `, siteSel);
  }

  private renderUndo(): void {
    this.undoBtn.disabled = !this.history.canUndo;
    this.redoBtn.disabled = !this.history.canRedo;
  }

  private renderPlayers(): void {
    const ops = this.s.side === 'atk' ? ATTACKERS : DEFENDERS;
    const list = h('datalist', { id: 'ops' }, ops.map(o => h('option', { value: o })));
    const rows = this.s.players.map((pl, i) => {
      const pick = h('button', { class: 'pick', 'data-p': i, 'aria-pressed': String(this.player === i), title: `Select player ${i + 1} (key ${i + 1})`, onclick: () => this.setPlayer(i) },
        h('i', { class: 'dot' }), String(i + 1));
      (pick.firstChild as HTMLElement).style.background = COLORS[i];
      const op = h('input', { class: 'op', value: pl.op, list: 'ops', placeholder: 'Operator', maxlength: LIMITS.player, 'aria-label': `Player ${i + 1} operator`, disabled: this.o.readonly });
      this.bindText(op, v => { this.s.players[i].op = v.trim(); });
      const name = h('input', { class: 'who', value: pl.name, placeholder: 'Player', maxlength: LIMITS.player, 'aria-label': `Player ${i + 1} name`, disabled: this.o.readonly });
      this.bindText(name, v => { this.s.players[i].name = v.trim(); });
      const roles = ROLES[this.s.side];
      const role = h('select', { class: 'role', 'aria-label': `Player ${i + 1} role`, disabled: this.o.readonly, onchange: (e: Event) => {
        const v = (e.target as HTMLSelectElement).value;
        this.change(() => { this.s.players[i].role = v; });
      } }, h('option', { value: '' }, 'Role'), roles.map(r => h('option', { value: r, selected: pl.role === r }, r)),
      pl.role && !(roles as readonly string[]).includes(pl.role) ? h('option', { value: pl.role, selected: true }, pl.role) : null);
      return h('div', { class: 'player' }, pick, op, name, role);
    });
    const team = h('button', { class: 'pick team', 'aria-pressed': String(this.player === null), title: 'Team-wide items (key T)', onclick: () => this.setPlayer(null) }, h('i', { class: 'dot' }), 'Team');
    (team.firstChild as HTMLElement).style.background = TEAM_COLOR;
    clear(this.playersBox, list, rows, team);
  }

  private renderFloorTabs(): void {
    clear(this.floorTabs, this.map.floors.map(f => h('button', {
      role: 'tab', 'aria-selected': String(f === this.floor), 'data-floor': f.name, onclick: () => this.setFloor(f.name),
    }, f.name, this.countOn(f.name) ? h('span', { class: 'count' }, String(this.countOn(f.name))) : null)));
  }

  private countOn(floor: string): number {
    return this.s.phases[this.phase].items.filter(i => i.floor === floor).length;
  }

  private renderPhaseTabs(): void {
    const ro = this.o.readonly;
    clear(this.phaseTabs,
      this.s.phases.map((ph, i) => h('button', { role: 'tab', 'aria-selected': String(i === this.phase), 'data-phase': i, onclick: () => this.setPhase(i) }, ph.name)),
      ro || this.s.phases.length >= LIMITS.phases ? null : h('button', { id: 'add-phase', class: 'add', title: 'Add a phase (copies operator positions)', onclick: () => this.addPhase() }, '+ Phase'),
      ro || this.s.phases.length < 2 ? null : h('button', { id: 'del-phase', class: 'add', title: 'Delete this phase', onclick: () => this.deletePhase() }, 'Delete phase'),
    );
    this.phaseName.value = this.s.phases[this.phase].name;
  }

  private renderTools(): void {
    if (this.o.readonly) return;
    clear(this.toolsBox, TOOLS.map(t => h('button', {
      'data-tool': t.id, 'aria-pressed': String(this.tool === t.id), title: `${t.label} (${t.key})`, onclick: () => this.setTool(t.id),
    }, t.label)));
    this.utilBox.hidden = this.tool !== 'util';
    clear(this.utilBox, utilityFor(this.s.side).map(u => h('button', {
      'data-util': u.id, 'aria-pressed': String(this.util === u.id), onclick: () => { this.util = u.id; this.renderTools(); },
    }, h('b', {}, u.code), u.label)));
    this.noteInput.hidden = this.tool !== 'note';
    const t = TOOLS.find(x => x.id === this.tool)!;
    this.hintEl.textContent = this.tool === 'route' && this.draft ? `${this.draft.length} point(s). Enter or double-click to finish.` : t.hint;
  }

  private renderBoard(): void {
    const f = this.floor;
    this.img.setAttribute('href', imageUrl(f));
    this.img.setAttribute('width', String(f.w));
    this.img.setAttribute('height', String(f.h));
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
    this.svg.dataset.tool = this.tool;
    this.renderItems();
  }

  /** Token radius in image pixels, so tokens stay the same size on screen at any zoom. */
  private radius(): number {
    const px = this.svg.clientWidth || 800;
    return Math.max(4, Math.min(28, 12 * (this.view.w / px))) * (this.view.w / px < 0.6 ? 1.2 : 1);
  }

  private renderItems(): void {
    const r = this.radius();
    const f = this.floor;
    clear(this.gSites, drawSites(this.map, f, this.s.site, r * 0.8));
    const prev = this.phase > 0 ? this.s.phases[this.phase - 1].items.filter(i => i.k === 'op' && i.floor === f.name) : [];
    clear(this.gGhost, prev.map(it => drawItem(this.s, f, it, { r, ghost: true })));
    const items = this.s.phases[this.phase].items.filter(i => i.floor === f.name);
    const order: Item['k'][] = ['route', 'util', 'note', 'op'];
    items.sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
    clear(this.gItems, items.map(it => drawItem(this.s, f, it, { r, selected: this.selected, interactive: true })));
    clear(this.gDraft);
    if (this.draft?.length) {
      const pts = this.draft.map(([x, y]) => `${x * f.w},${y * f.h}`).join(' ');
      this.gDraft.append(
        s('polyline', { points: pts, fill: 'none', stroke: color(this.player), 'stroke-width': r * 0.42, 'stroke-dasharray': `${r} ${r * 0.6}`, 'stroke-linecap': 'round' }),
        ...this.draft.map(([x, y]) => s('circle', { cx: x * f.w, cy: y * f.h, r: r * 0.35, fill: color(this.player) })),
      );
    }
  }

  private renderInspector(): void {
    const it = this.findItem(this.selected);
    if (!it) { clear(this.inspector); this.inspector.hidden = true; return; }
    this.inspector.hidden = false;
    const ro = this.o.readonly;
    const kind = it.k === 'op' ? 'Operator' : it.k === 'route' ? 'Route' : it.k === 'note' ? 'Note' : UTIL_BY_ID.get(it.u)?.label ?? 'Utility';
    const assign = it.k === 'op' ? null : h('select', { id: 'item-player', 'aria-label': 'Whose', disabled: ro, onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value;
      this.change(() => { (it as Exclude<Item, { k: 'op' }>).p = v === '' ? null : Number(v); });
    } }, h('option', { value: '', selected: it.p === null }, 'Team'),
    this.s.players.map((_, i) => h('option', { value: i, selected: it.p === i }, `${i + 1}. ${this.s.players[i].op || this.s.players[i].name || 'Player ' + (i + 1)}`)));
    let text: HTMLInputElement | null = null;
    if (it.k === 'note') {
      text = h('input', { id: 'item-text', value: it.text, maxlength: LIMITS.text, 'aria-label': 'Note text', disabled: ro });
      this.bindText(text, v => { if (v.trim()) it.text = v.trim(); });
    }
    clear(this.inspector,
      h('div', { class: 'insp-head' }, h('h2', {}, kind), ro ? null : h('button', { class: 'small danger', id: 'delete-item', onclick: () => this.removeItem(it.id) }, 'Delete')),
      h('p', { class: 'insp-text' }, itemText(this.map, it)),
      text, assign ? h('label', { class: 'field' }, h('span', {}, 'Whose'), assign) : null,
    );
  }

  private renderComms(): void {
    const lines = phaseLines(this.s, this.s.phases[this.phase]);
    if (!lines.length) {
      clear(this.comms, h('p', { class: 'empty' }, 'Place operators, routes and utility; each line here names its callouts.'));
      return;
    }
    clear(this.comms, h('ul', {}, lines.map(l => {
      const dot = h('i', { class: 'dot' });
      dot.style.background = color(l.p);
      return h('li', {}, dot, h('div', {}, h('strong', {}, l.who), l.parts.map(p => h('span', { class: 'part' }, p))));
    })));
  }

  // ---------- state changes ----------

  /** A change with one undo step, then save and redraw. */
  private change(fn: () => void): void {
    if (this.o.readonly) return;
    this.history.push(this.s);
    fn();
    this.scheduleSave();
    this.renderFloorTabs();
    this.renderItems();
    this.renderPanel();
  }

  private scheduleSave(): void {
    if (this.o.readonly) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.flushSave(), 250);
  }

  private flushSave(): void {
    if (this.o.readonly || !this.saveTimer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = 0;
    this.o.store.save(this.s);
  }

  private undo(): void {
    this.cancelRoute();
    const prev = this.history.undo(this.s);
    if (prev) this.restore(prev);
  }

  private redo(): void {
    const next = this.history.redo(this.s);
    if (next) this.restore(next);
  }

  private restore(st: Strat): void {
    this.s = st;
    this.phase = Math.min(this.phase, st.phases.length - 1);
    if (!this.findItem(this.selected)) this.selected = null;
    this.scheduleSave();
    this.refreshAll();
  }

  private setPlayer(p: number | null): void {
    this.player = p;
    this.renderPlayers();
    this.renderItems();
  }

  private setTool(t: Tool): void {
    if (this.tool === 'route' && t !== 'route') this.finishRoute();
    this.tool = t;
    if (t !== 'select') this.selected = null;
    this.svg.dataset.tool = t;
    this.renderTools();
    this.renderItems();
    this.renderInspector();
    if (t === 'note') this.noteInput.focus();
  }

  private setFloor(name: string): void {
    const f = getFloor(this.map, name);
    if (!f || f === this.floor) return;
    this.finishRoute();
    this.floor = f;
    this.selected = null;
    this.view = { x: 0, y: 0, w: f.w, h: f.h };
    this.renderFloorTabs();
    this.renderBoard();
    this.renderInspector();
  }

  private setPhase(i: number): void {
    this.finishRoute();
    this.phase = i;
    this.selected = null;
    this.renderPhaseTabs();
    this.renderFloorTabs();
    this.renderItems();
    this.renderPanel();
  }

  private addPhase(): void {
    const names = DEFAULT_PHASES[this.s.side];
    const ops = this.s.phases[this.phase].items.filter(i => i.k === 'op').map(i => ({ ...structuredClone(i), id: newId() }));
    this.change(() => {
      this.s.phases.splice(this.phase + 1, 0, { name: names[this.s.phases.length] ?? `Phase ${this.s.phases.length + 1}`, items: ops });
    });
    this.setPhase(this.phase + 1);
  }

  private deletePhase(): void {
    if (this.s.phases.length < 2) return;
    this.change(() => { this.s.phases.splice(this.phase, 1); });
    this.setPhase(Math.max(0, this.phase - 1));
    toast('Phase deleted. Undo brings it back.');
  }

  private items(): Item[] {
    return this.s.phases[this.phase].items;
  }

  private findItem(id: string | null): Item | undefined {
    return id ? this.items().find(i => i.id === id) : undefined;
  }

  private removeItem(id: string): void {
    this.change(() => {
      const ph = this.s.phases[this.phase];
      ph.items = ph.items.filter(i => i.id !== id);
    });
    if (this.selected === id) { this.selected = null; this.renderInspector(); }
  }

  private add(it: Item): void {
    if (this.items().length >= LIMITS.items) { toast(`A phase holds at most ${LIMITS.items} items.`); return; }
    this.change(() => { this.items().push(it); });
  }

  private placeAt(at: Pt): void {
    const floor = this.floor.name;
    switch (this.tool) {
      case 'op': {
        if (this.player === null) { toast('Pick a player (1 to 5) to place their operator.'); return; }
        const p = this.player;
        const existing = this.items().find(i => i.k === 'op' && i.p === p);
        if (existing) this.change(() => { Object.assign(existing, { at, floor }); });
        else this.add({ id: newId(), k: 'op', p, floor, at });
        break;
      }
      case 'route':
        if (this.draft && this.draft.length >= LIMITS.routePts) { this.finishRoute(); return; }
        this.draft = [...(this.draft ?? []), at];
        this.renderItems();
        this.renderTools();
        break;
      case 'util':
        this.add({ id: newId(), k: 'util', p: this.player, floor, u: this.util, at });
        break;
      case 'note': {
        const text = this.noteInput.value.trim();
        if (!text) { toast('Type the note first, then click where it goes.'); this.noteInput.focus(); return; }
        this.add({ id: newId(), k: 'note', p: this.player, floor, at, text });
        this.noteInput.value = '';
        break;
      }
      default:
        break;
    }
  }

  private finishRoute(): void {
    if (this.draft && this.draft.length >= 2) {
      const pts = this.draft;
      this.draft = null;
      this.add({ id: newId(), k: 'route', p: this.player, floor: this.floor.name, pts });
    } else {
      this.draft = null;
      this.renderItems();
    }
    if (!this.o.readonly) this.renderTools();
  }

  private cancelRoute(): void {
    this.draft = null;
    this.renderItems();
    if (!this.o.readonly) this.renderTools();
  }

  // ---------- pointer, wheel and keys ----------

  private toImage(e: { clientX: number; clientY: number }): Pt {
    const p = this.svg.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(this.svg.getScreenCTM()!.inverse());
    return [Math.min(1, Math.max(0, q.x / this.floor.w)), Math.min(1, Math.max(0, q.y / this.floor.h))];
  }

  private onDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const at = this.toImage(e);
    const target = (e.target as Element).closest('[data-id]') as SVGElement | null;
    const id = target?.dataset.id;
    if (this.tool === 'erase' && id && !this.o.readonly) { this.removeItem(id); return; }
    if ((this.tool === 'select' || this.o.readonly) && id) {
      this.selected = id;
      this.renderItems();
      this.renderInspector();
      if (this.o.readonly) return;
      this.history.push(this.s);
      this.drag = { id, start: at, orig: structuredClone(this.findItem(id)!), moved: false };
      this.svg.setPointerCapture(e.pointerId);
      return;
    }
    if (this.tool === 'select' || this.o.readonly) {
      if (this.selected) { this.selected = null; this.renderItems(); this.renderInspector(); }
      this.drag = { start: at, orig: null, moved: false, pan: { ...this.view }, px: [e.clientX, e.clientY] };
      this.svg.setPointerCapture(e.pointerId);
      return;
    }
    if (this.tool !== 'erase') this.placeAt(at);
  }

  private onMove(e: PointerEvent): void {
    const at = this.toImage(e);
    this.readout.textContent = `${this.floor.name} · ${describe(this.floor, at).text}`;
    const d = this.drag;
    if (!d) return;
    if (d.pan && d.px) {
      const k = this.view.w / (this.svg.clientWidth || 1);
      const dx = (e.clientX - d.px[0]) * k, dy = (e.clientY - d.px[1]) * k;
      if (Math.abs(dx) + Math.abs(dy) > 0) d.moved = true;
      this.view = this.clampView({ ...d.pan, x: d.pan.x - dx, y: d.pan.y - dy });
      this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${this.view.h}`);
      return;
    }
    const it = this.findItem(d.id ?? null);
    if (!it || !d.orig) return;
    const dx = at[0] - d.start[0], dy = at[1] - d.start[1];
    if (!d.moved && Math.hypot(dx * this.floor.w, dy * this.floor.h) < 2) return;
    d.moved = true;
    const mv = ([x, y]: Pt): Pt => [Math.min(1, Math.max(0, x + dx)), Math.min(1, Math.max(0, y + dy))];
    if (it.k === 'route' && d.orig.k === 'route') it.pts = d.orig.pts.map(mv);
    else if (it.k !== 'route' && d.orig.k !== 'route') it.at = mv(d.orig.at);
    this.renderItems();
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (this.svg.hasPointerCapture(e.pointerId)) this.svg.releasePointerCapture(e.pointerId);
    if (!d || d.pan) return;
    if (!d.moved) { this.history.drop(); return; }
    this.scheduleSave();
    this.renderUndo();
    this.renderInspector();
    this.renderComms();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const [x, y] = this.toImage(e);
    this.zoomBy(e.deltaY > 0 ? 1.15 : 1 / 1.15, [x * this.floor.w, y * this.floor.h]);
  }

  private zoomBy(k: number, about?: [number, number]): void {
    const v = this.view;
    const c = about ?? [v.x + v.w / 2, v.y + v.h / 2];
    const w = Math.min(this.floor.w, Math.max(this.floor.w / 8, v.w * k));
    const s2 = w / v.w;
    this.view = this.clampView({ x: c[0] - (c[0] - v.x) * s2, y: c[1] - (c[1] - v.y) * s2, w, h: v.h * s2 });
    this.renderBoard();
  }

  private resetView(): void {
    this.view = { x: 0, y: 0, w: this.floor.w, h: this.floor.h };
    this.renderBoard();
  }

  private clampView(v: View): View {
    return { ...v, x: Math.min(this.floor.w - v.w, Math.max(0, v.x)), y: Math.min(this.floor.h - v.h, Math.max(0, v.y)) };
  }

  private onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement).tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); this.redo(); return; }
    if (typing || mod || e.altKey) {
      if (e.key === 'Enter' && (e.target as HTMLElement).id === 'note-text') (e.target as HTMLElement).blur();
      return;
    }
    if (e.key === 'Escape') { if (this.draft) this.cancelRoute(); else if (this.selected) { this.selected = null; this.renderItems(); this.renderInspector(); } return; }
    if (e.key === 'Enter' && this.draft) { this.finishRoute(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected && !this.o.readonly) { e.preventDefault(); this.removeItem(this.selected); return; }
    if (/^[1-5]$/.test(e.key)) { this.setPlayer(Number(e.key) - 1); return; }
    if (e.key.toLowerCase() === 't') { this.setPlayer(null); return; }
    const tool = TOOLS.find(t => t.key.toLowerCase() === e.key.toLowerCase());
    if (tool && !this.o.readonly) this.setTool(tool.id);
  }

  // ---------- sharing and export ----------

  private async share(): Promise<void> {
    this.flushSave();
    const url = linkFor(this.s);
    const ok = await copyText(url);
    const field = h('input', { value: url, readonly: true, 'aria-label': 'Share link', onfocus: (e: Event) => (e.target as HTMLInputElement).select() });
    const dlg = h('dialog', { class: 'dialog', id: 'share-dialog' },
      h('h2', {}, ok ? 'Link copied' : 'Share link'),
      h('p', {}, `The whole strat is inside the link (${url.length} characters). Anyone with it sees a read-only copy and can save their own. Nothing is uploaded.`),
      field,
      h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { dlg.close(); dlg.remove(); } }, 'Done')));
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    field.select();
  }

  private async copyAll(): Promise<void> {
    toast((await copyText(stratText(this.s))) ? 'Strat copied as text.' : "Couldn't copy here.");
  }

  private async copyPhase(): Promise<void> {
    toast((await copyText(stratText(this.s, this.phase))) ? `${this.s.phases[this.phase].name} copied as text.` : "Couldn't copy here.");
  }

  private async png(): Promise<void> {
    try {
      const blob = await exportPng(this.s, this.map, this.floor, this.phase);
      download(`${slug(this.s.name)}-${slug(this.s.phases[this.phase].name)}-${this.floor.name.toLowerCase()}.png`, blob);
    } catch {
      toast("Couldn't make the picture in this browser.");
    }
  }

  private json(): void {
    this.flushSave();
    download(`${slug(this.s.name)}.r6strat.json`, new Blob([JSON.stringify(this.s, null, 1)], { type: 'application/json' }));
  }
}
