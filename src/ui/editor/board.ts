// The floor plan: the floor image, bomb sites, the last phase's operators as ghosts, this phase's
// items, and the route being drawn. Presses go to the current tool; dragging empty space pans,
// the wheel zooms. Redraws only what a change affects: one item while it's dragged, the draft
// while a route is drawn, everything when the phase or floor changes.
import type { Pt } from '../../data/maps';
import { imageUrl } from '../../data/maps';
import type { EditorState } from '../../editor/state';
import { activeTool, type Drag } from '../../editor/tools';
import { Viewport, type Box } from '../../editor/viewport';
import { kindOf } from '../../model/kinds';
import { Component } from '../component';
import { clear, h, s } from '../dom';
import { arrowDefs, color, paintItem, paintSites } from '../paint';

export class Board extends Component {
  readonly readout = h('div', { class: 'readout', id: 'readout' }, ' ');
  private readonly svg = s('svg', { id: 'board', class: 'board', role: 'application', 'aria-label': 'Floor plan' });
  private readonly img = s('image', { x: 0, y: 0, preserveAspectRatio: 'none', decoding: 'async' });
  private readonly gSites = s('g');
  private readonly gGhost = s('g', { 'pointer-events': 'none' });
  private readonly gItems = s('g');
  private readonly gDraft = s('g', { 'pointer-events': 'none' });
  private readonly view: Viewport;
  private drag: Drag | null = null;
  private pan: { from: Box; x: number; y: number } | null = null;
  private frame = 0;
  private hover: Pt | null = null;

  constructor(private readonly state: EditorState) {
    super(h('div', { class: 'board-wrap' }));
    this.view = new Viewport(state.floor.w, state.floor.h);
    this.svg.append(arrowDefs(), this.img, this.gSites, this.gGhost, this.gItems, this.gDraft);
    this.el.append(this.svg, h('div', { class: 'zoom' },
      h('button', { onclick: () => this.zoom(1 / 1.4), 'aria-label': 'Zoom in' }, '+'),
      h('button', { onclick: () => this.zoom(1.4), 'aria-label': 'Zoom out' }, '−'),
      h('button', { onclick: () => { this.view.fit(); this.render(); }, 'aria-label': 'Fit floor' }, 'Fit')));

    const ev = state.events;
    this.own(ev.on(['items', 'phase', 'selection'], () => this.drawItems()));
    this.own(ev.on('floor', () => { this.view.fit(state.floor.w, state.floor.h); this.render(); }));
    this.own(ev.on(['draft', 'player'], () => this.drawDraft()));
    this.own(ev.on('tool', () => { this.svg.dataset.tool = activeTool(state).id; }));
    this.own(ev.on('moved', id => this.redrawOne(id)));
    this.listen();
    const resize = new ResizeObserver(() => this.later(() => this.drawItems()));
    resize.observe(this.svg);
    this.own(() => resize.disconnect());
    this.own(() => cancelAnimationFrame(this.frame));
  }

  render(): void {
    const f = this.state.floor;
    this.img.setAttribute('href', imageUrl(f));
    this.img.setAttribute('width', String(f.w));
    this.img.setAttribute('height', String(f.h));
    this.svg.dataset.tool = activeTool(this.state).id;
    this.svg.setAttribute('viewBox', this.view.viewBox);
    this.drawItems();
    this.drawDraft();
  }

  private get r(): number {
    return this.view.tokenRadius(this.svg.clientWidth);
  }

  private drawItems(): void {
    const { state } = this, f = state.floor, r = this.r, players = state.strat.players;
    clear(this.gSites, paintSites(state.map, f, state.strat.site, r * 0.8));
    const ghosts = state.phase > 0 ? state.itemsOnFloor(state.phase - 1).filter(i => i.k === 'op') : [];
    clear(this.gGhost, ghosts.map(it => paintItem(it, f, { r, players, ghost: true })));
    const items = [...state.itemsOnFloor()].sort((a, b) => kindOf(a).drawOrder - kindOf(b).drawOrder);
    clear(this.gItems, items.map(it => paintItem(it, f, { r, players, selected: it.id === state.selected, interactive: true })));
  }

  private redrawOne(id: string | undefined): void {
    const it = this.state.item(id ?? null);
    const old = id ? this.gItems.querySelector(`[data-id="${CSS.escape(id)}"]`) : null;
    if (!it || !old) { this.drawItems(); return; }
    old.replaceWith(paintItem(it, this.state.floor, { r: this.r, players: this.state.strat.players, selected: it.id === this.state.selected, interactive: true }));
  }

  private drawDraft(): void {
    const pts = this.state.draft, f = this.state.floor, r = this.r, c = color(this.state.player);
    clear(this.gDraft);
    if (!pts?.length) return;
    this.gDraft.append(
      s('polyline', { points: pts.map(([x, y]) => `${x * f.w},${y * f.h}`).join(' '), fill: 'none', stroke: c, 'stroke-width': r * 0.42, 'stroke-dasharray': `${r} ${r * 0.6}`, 'stroke-linecap': 'round' }),
      ...pts.map(([x, y]) => s('circle', { cx: x * f.w, cy: y * f.h, r: r * 0.35, fill: c })),
    );
  }

  /** Runs `fn` at the next frame, once however often it's asked for before then. */
  private later(fn: () => void): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(fn);
  }

  private toFloor(e: { clientX: number; clientY: number }): Pt {
    const m = this.svg.getScreenCTM();
    if (!m) return [0, 0];
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const f = this.state.floor;
    return [Math.min(1, Math.max(0, q.x / f.w)), Math.min(1, Math.max(0, q.y / f.h))];
  }

  private zoom(k: number, about?: [number, number]): void {
    this.view.zoom(k, about);
    this.svg.setAttribute('viewBox', this.view.viewBox);
    this.later(() => { this.drawItems(); this.drawDraft(); });
  }

  private listen(): void {
    const svg = this.svg;
    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const tool = activeTool(this.state);
      const hit = tool.picksItems ? (e.target as Element).closest<SVGElement>('[data-id]')?.dataset.id ?? null : null;
      const next = tool.press(this.state, this.toFloor(e), hit);
      if (!next) return;
      if (next === 'pan') this.pan = { from: this.view.snapshot(), x: e.clientX, y: e.clientY };
      else this.drag = next;
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', e => {
      const at = this.toFloor(e);
      this.hover = at;
      this.later(() => { if (this.hover) this.readout.textContent = `${this.state.floor.name} · ${this.state.index.describe(this.hover).text}`; });
      if (this.drag) this.drag.move(at);
      else if (this.pan) {
        const k = this.view.w / (svg.clientWidth || 1);
        this.view.panFrom(this.pan.from, (e.clientX - this.pan.x) * k, (e.clientY - this.pan.y) * k);
        svg.setAttribute('viewBox', this.view.viewBox);
      }
    });
    const stop = (e: PointerEvent) => {
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
      this.drag?.end();
      this.drag = null;
      this.pan = null;
    };
    svg.addEventListener('pointerup', stop);
    svg.addEventListener('pointercancel', stop);
    svg.addEventListener('pointerleave', () => { this.hover = null; this.readout.textContent = ' '; });
    svg.addEventListener('dblclick', e => { if (this.state.draft) { e.preventDefault(); this.state.finishDraft(); } });
    svg.addEventListener('wheel', e => {
      e.preventDefault();
      const [x, y] = this.toFloor(e);
      this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, [x * this.state.floor.w, y * this.state.floor.h]);
    }, { passive: false });
  }
}
