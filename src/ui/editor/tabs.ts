// The floor tabs (with how many items each floor has in this phase) and the phase tabs.
import type { EditorState } from '../../editor/state';
import { LIMITS } from '../../model/limits';
import { EditorPart } from '../component';
import { clear, h } from '../dom';

export class FloorTabs extends EditorPart {
  constructor(state: EditorState) {
    super(state, h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Floors' }), ['floor', 'items', 'phase']);
  }

  render(): void {
    const { state } = this;
    clear(this.el, state.map.floors.map(f => {
      const n = state.countOn(f.name);
      return h('button', { role: 'tab', 'aria-selected': String(f === state.floor), 'data-floor': f.name, onclick: () => state.showFloor(f.name) },
        f.name, n ? h('span', { class: 'count', 'aria-label': `${n} items` }, String(n)) : null);
    }));
  }
}

export class PhaseTabs extends EditorPart {
  constructor(state: EditorState) {
    super(state, h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Phases' }), ['phases', 'phase']);
  }

  render(): void {
    const { state } = this, phases = state.strat.phases, ro = state.readonly;
    clear(this.el,
      phases.map((ph, i) => h('button', { role: 'tab', 'aria-selected': String(i === state.phase), 'data-phase': i, onclick: () => state.showPhase(i) }, ph.name)),
      ro || phases.length >= LIMITS.phases ? null : h('button', { id: 'add-phase', class: 'add', title: 'Add a phase (copies operator positions)', onclick: () => state.addPhase() }, '+ Phase'),
      ro || phases.length < 2 ? null : h('button', { id: 'del-phase', class: 'add', title: 'Delete this phase', onclick: () => state.deletePhase() }, 'Delete phase'));
  }
}
