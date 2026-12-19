// The five players (operator, name, role) and the Team slot; picking one says whose new items are.
import { ATTACKERS, COLORS, DEFENDERS, ROLES, TEAM_COLOR } from '../../data/catalog';
import type { EditorState } from '../../editor/state';
import { LIMITS } from '../../model/limits';
import { bindEdit, EditorPart } from '../component';
import { dot, h } from '../dom';

interface Row { pick: HTMLButtonElement; op: HTMLInputElement; name: HTMLInputElement; role: HTMLSelectElement }

export class PlayersPanel extends EditorPart {
  private readonly rows: Row[];
  private readonly team: HTMLButtonElement;

  constructor(state: EditorState) {
    super(state, h('div', { class: 'players', id: 'players' }), ['player', 'players']);
    const ro = state.readonly, side = state.strat.side;
    const roles: readonly string[] = ROLES[side];
    this.rows = state.strat.players.map((_, i) => {
      const op = h('input', { class: 'op', list: 'ops', placeholder: 'Operator', maxlength: LIMITS.player, 'aria-label': `Player ${i + 1} operator`, disabled: ro });
      const name = h('input', { class: 'who', placeholder: 'Player', maxlength: LIMITS.player, 'aria-label': `Player ${i + 1} name`, disabled: ro });
      const role = h('select', { class: 'role', 'aria-label': `Player ${i + 1} role`, disabled: ro, onchange: () => state.setPlayer(i, 'role', role.value) },
        h('option', { value: '' }, 'Role'), roles.map(r => h('option', { value: r }, r)));
      bindEdit(state, op, v => state.setPlayer(i, 'op', v));
      bindEdit(state, name, v => state.setPlayer(i, 'name', v));
      const pick = h('button', { class: 'pick', 'data-p': i, title: `Select player ${i + 1} (key ${i + 1})`, onclick: () => state.showPlayer(i) }, dot(COLORS[i]), String(i + 1));
      return { pick, op, name, role };
    });
    this.team = h('button', { class: 'pick team', title: 'Team-wide items (key T)', onclick: () => state.showPlayer(null) }, dot(TEAM_COLOR), 'Team');
    this.el.append(
      h('datalist', { id: 'ops' }, (side === 'atk' ? ATTACKERS : DEFENDERS).map(o => h('option', { value: o }))),
      ...this.rows.map(r => h('div', { class: 'player' }, r.pick, r.op, r.name, r.role)),
      this.team);
  }

  render(): void {
    const { state } = this, focus = document.activeElement;
    state.strat.players.forEach((pl, i) => {
      const r = this.rows[i];
      r.pick.setAttribute('aria-pressed', String(state.player === i));
      if (focus !== r.op) r.op.value = pl.op;
      if (focus !== r.name) r.name.value = pl.name;
      // a role from another list (a file made for the other side) still shows
      if (pl.role && ![...r.role.options].some(o => o.value === pl.role)) r.role.append(h('option', { value: pl.role }, pl.role));
      r.role.value = pl.role;
    });
    this.team.setAttribute('aria-pressed', String(state.player === null));
  }
}
