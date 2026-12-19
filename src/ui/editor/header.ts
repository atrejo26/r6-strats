// The editor's top bar: back to the library, the strat's name, map, side and site, undo and redo,
// and a button for each exporter.
import type { EditorState } from '../../editor/state';
import { LIMITS } from '../../model/limits';
import { sideName } from '../../model/strat';
import { bindEdit, EditorPart } from '../component';
import { clear, h } from '../dom';
import { logo } from '../theme';
import { ThemeToggle } from '../theme-toggle';
import type { Services } from '../view';
import { EXPORTERS } from './exporters';

export class Header extends EditorPart {
  private readonly name: HTMLInputElement;
  private readonly meta = h('div', { class: 'meta' });
  private readonly undo = h('button', { id: 'undo', title: 'Undo (Ctrl+Z)', onclick: () => this.state.undo() }, 'Undo');
  private readonly redo = h('button', { id: 'redo', title: 'Redo (Ctrl+Shift+Z)', onclick: () => this.state.redo() }, 'Redo');

  constructor(state: EditorState, services: Services, onSaveCopy: () => void) {
    super(state, h('header', { class: 'bar' }), ['meta', 'history']);
    const ro = state.readonly;
    this.name = h('input', { id: 'strat-name', class: 'title-input', maxlength: LIMITS.name, 'aria-label': 'Strat name', disabled: ro });
    bindEdit(state, this.name, v => state.setName(v));
    const theme = new ThemeToggle(services.appearance);
    this.own(() => theme.dispose());
    this.el.append(
      h('button', { id: 'back', class: 'ghost', 'aria-label': 'Back to strats', onclick: () => services.nav.library() }, logo(26), 'Strats'),
      h('div', { class: 'title' }, this.name, this.meta),
      h('div', { class: 'actions' },
        ro ? null : [this.undo, this.redo],
        EXPORTERS.map(x => h('button', { id: x.id, onclick: () => void x.run(state, services) }, x.label)),
        ro ? h('button', { id: 'save-copy', class: 'primary', onclick: onSaveCopy }, 'Save to my strats') : null,
        theme.el));
  }

  render(): void {
    const { state } = this, s = state.strat;
    if (document.activeElement !== this.name) this.name.value = s.name;
    this.undo.disabled = !state.canUndo;
    this.redo.disabled = !state.canRedo;
    const site = h('select', { id: 'site', 'aria-label': 'Site', disabled: state.readonly, onchange: (e: Event) => state.setSite((e.target as HTMLSelectElement).value || null) },
      h('option', { value: '', selected: !s.site }, 'No site'),
      state.map.sites.map(st => h('option', { value: st.id, selected: st.id === s.site }, `${st.floor} ${st.name}`)));
    clear(this.meta, `${state.map.name} · ${sideName(s.side)} · `, site);
  }
}
