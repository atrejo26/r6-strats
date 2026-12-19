// The form for a new strat: map, side, site and an optional name.
import { getMap, MAPS } from '../../data/maps';
import type { Side } from '../../data/catalog';
import { LIMITS } from '../../model/limits';
import { createStrat, sideName, type Strat } from '../../model/strat';
import { Component } from '../component';
import { clear, h } from '../dom';

export class NewStratForm extends Component {
  private side: Side = 'atk';
  private readonly map = h('select', { id: 'new-map', 'aria-label': 'Map' }, MAPS.map(m => h('option', { value: m.id }, m.name)));
  private readonly site = h('select', { id: 'new-site', 'aria-label': 'Site' });
  private readonly name = h('input', { id: 'new-name', placeholder: 'Name (optional)', maxlength: LIMITS.name });
  private readonly sides = (['atk', 'def'] as Side[]).map(sd => h('button', { 'data-side': sd, onclick: () => { this.side = sd; this.render(); } }, sideName(sd)));

  constructor(create: (s: Strat) => void) {
    super(h('div', { class: 'new-row' }));
    this.map.addEventListener('change', () => this.render());
    this.el.append(
      h('label', { class: 'field' }, h('span', {}, 'Map'), this.map),
      h('div', { class: 'field' }, h('span', {}, 'Side'), h('div', { class: 'seg' }, this.sides)),
      h('label', { class: 'field' }, h('span', {}, 'Site'), this.site),
      h('label', { class: 'field grow' }, h('span', {}, 'Name'), this.name),
      h('button', { class: 'primary', id: 'create', onclick: () => create(createStrat(this.map.value, this.side, this.site.value || null, this.name.value)) }, 'Create'));
  }

  render(): void {
    this.sides.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.side === this.side)));
    const m = getMap(this.map.value) ?? MAPS[0];
    if (this.site.dataset.map === m.id) return;
    this.site.dataset.map = m.id;
    clear(this.site, h('option', { value: '' }, 'Any site'), m.sites.map(s => h('option', { value: s.id }, `${s.floor} ${s.name}`)));
  }
}
