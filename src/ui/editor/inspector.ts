// The selected item: what it is, how it reads, whose it is, its text for a note, a video's link
// and Play, and Delete.
import type { EditorState } from '../../editor/state';
import { playerLabel } from '../../model/comms';
import { kindOf } from '../../model/kinds';
import { LIMITS } from '../../model/limits';
import { bindEdit, EditorPart } from '../component';
import { clear, h } from '../dom';
import { videoFields } from './videos-panel';

export class Inspector extends EditorPart {
  private shown: string | null = null;
  private readonly says = h('p', { class: 'insp-text' });

  constructor(state: EditorState, private readonly host: string) {
    super(state, h('div', { class: 'inspector', id: 'inspector' }), ['selection', 'items', 'players']);
  }

  render(): void {
    const { state } = this, it = state.item(state.selected);
    this.el.hidden = !it;
    if (!it) { this.shown = null; clear(this.el); return; }
    this.says.textContent = state.comms().itemText(it);
    // while its note is being typed, only the line that reads it changes
    if (this.shown === it.id && this.el.contains(document.activeElement)) return;
    this.shown = it.id;
    const ro = state.readonly, kind = kindOf(it);
    let text: HTMLInputElement | null = null;
    if (it.k === 'note') {
      text = h('input', { id: 'item-text', value: it.text, maxlength: LIMITS.text, 'aria-label': 'Note text', disabled: ro });
      bindEdit(state, text, v => state.setNoteItemText(it.id, v));
    }
    const whose = it.k === 'op' ? null : h('select', { id: 'item-player', 'aria-label': 'Whose', disabled: ro, onchange: (e: Event) => {
      const v = (e.target as HTMLSelectElement).value;
      state.assign(it.id, v === '' ? null : Number(v));
    } }, h('option', { value: '', selected: it.p === null }, 'Team'),
    state.strat.players.map((_, i) => h('option', { value: i, selected: it.p === i }, `${i + 1}. ${playerLabel(state.strat, i)}`)));
    clear(this.el,
      h('div', { class: 'insp-head' }, h('h2', {}, kind.title(it)), ro ? null : h('button', { class: 'small danger', id: 'delete-item', onclick: () => state.remove(it.id) }, 'Delete')),
      this.says, text, it.k === 'video' ? videoFields(state, it, this.host) : null, whose ? h('label', { class: 'field' }, h('span', {}, 'Whose'), whose) : null);
  }
}
