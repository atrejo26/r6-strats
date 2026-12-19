// The current phase as comms (each player's lines, in callouts), its name, and the strat's notes.
import type { EditorState } from '../../editor/state';
import { LIMITS } from '../../model/limits';
import { bindEdit, EditorPart } from '../component';
import { clear, copyText, dot, h } from '../dom';
import { color } from '../paint';
import type { Services } from '../view';

export class CommsPanel extends EditorPart {
  private readonly list = h('div', { class: 'comms', id: 'comms' });
  private readonly phaseName: HTMLInputElement;

  constructor(state: EditorState, services: Services) {
    super(state, h('section', { class: 'comms-section' }), ['items', 'players', 'phase', 'phases']);
    this.phaseName = h('input', { id: 'phase-name', maxlength: LIMITS.phaseName, 'aria-label': 'Phase name', disabled: state.readonly });
    bindEdit(state, this.phaseName, v => state.setPhaseName(v));
    const copy = async () => {
      const ph = state.currentPhase;
      services.notify((await copyText(state.comms().text(state.phase))) ? `${ph.name} copied as text.` : "Couldn't copy here.");
    };
    this.el.append(
      h('div', { class: 'comms-head' }, h('h2', {}, 'Comms'), h('button', { class: 'small', id: 'copy-phase', onclick: copy }, 'Copy phase')),
      h('label', { class: 'field' }, h('span', {}, 'Phase name'), this.phaseName),
      this.list);
  }

  render(): void {
    const { state } = this;
    if (document.activeElement !== this.phaseName) this.phaseName.value = state.currentPhase.name;
    const lines = state.comms().phaseLines(state.currentPhase);
    if (!lines.length) {
      clear(this.list, h('p', { class: 'empty' }, 'Place operators, routes and utility; each line here names its callouts.'));
      return;
    }
    clear(this.list, h('ul', {}, lines.map(l =>
      h('li', {}, dot(color(l.p)), h('div', {}, h('strong', {}, l.who), l.parts.map(p => h('span', { class: 'part' }, p)))))));
  }
}

export class NotesField extends EditorPart<HTMLTextAreaElement> {
  constructor(state: EditorState) {
    super(state, h('textarea', {
      id: 'strat-notes', rows: 4, maxlength: LIMITS.notes, disabled: state.readonly, 'aria-label': 'Notes',
      placeholder: 'Notes for the whole strat: calls, timings, what to do if an operator is banned…',
    }), ['meta']);
    bindEdit(state, this.el, v => state.setNotes(v));
  }

  render(): void {
    if (document.activeElement !== this.el) this.el.value = this.state.strat.notes;
  }
}

/** A warning when items sit on callouts the map data no longer has. */
export class StaleNote extends EditorPart {
  constructor(state: EditorState) {
    super(state, h('p', { class: 'stale', role: 'status' }), ['history', 'phases']);
  }

  render(): void {
    const n = this.state.staleCount();
    this.el.hidden = !n;
    this.el.textContent = n ? `${n} item(s) were placed on callouts this map no longer has. Check them.` : '';
  }
}
