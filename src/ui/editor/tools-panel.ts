// The toolbar, the utility kinds, the note text box and the line of help.
import { utilityFor } from '../../data/catalog';
import type { EditorState } from '../../editor/state';
import { activeTool, TOOLS } from '../../editor/tools';
import { LIMITS } from '../../model/limits';
import { EditorPart } from '../component';
import { h } from '../dom';

export class ToolsPanel extends EditorPart {
  private readonly buttons = TOOLS.map(t => h('button', { 'data-tool': t.id, title: `${t.label} (${t.key})`, onclick: () => this.pick(t.id) }, t.label));
  private readonly utils: HTMLButtonElement[];
  private readonly palette: HTMLElement;
  private readonly note = h('input', { id: 'note-text', placeholder: 'Note text, then click the map', maxlength: LIMITS.text, 'aria-label': 'Note text' });
  private readonly hint = h('p', { class: 'hint' });

  constructor(state: EditorState) {
    super(state, h('div', { class: 'tool-section' }), ['tool', 'draft']);
    this.utils = utilityFor(state.strat.side).map(u => h('button', { 'data-util': u.id, onclick: () => state.setUtil(u.id) }, h('b', {}, u.code), u.label));
    this.palette = h('div', { class: 'util-pick', id: 'util-pick' }, this.utils);
    this.note.addEventListener('input', () => state.setNoteText(this.note.value));
    this.note.addEventListener('keydown', e => { if (e.key === 'Enter') this.note.blur(); });
    this.el.append(h('h2', {}, 'Tools'), h('div', { class: 'seg tools', role: 'toolbar', 'aria-label': 'Tools' }, this.buttons), this.palette, this.note, this.hint);
  }

  private pick(id: string): void {
    this.state.setTool(id);
    if (activeTool(this.state).takesText) this.note.focus();
  }

  render(): void {
    const { state } = this, tool = activeTool(state);
    this.buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool.id)));
    this.utils.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.util === state.util)));
    this.palette.hidden = !tool.takesUtility;
    this.note.hidden = !tool.takesText;
    if (document.activeElement !== this.note) this.note.value = state.noteText;
    this.hint.textContent = tool.hint(state);
  }
}
