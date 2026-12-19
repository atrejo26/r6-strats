// The saved strats, grouped by map, newest first, with Duplicate and a two-step Delete.
import { MAPS } from '../../data/maps';
import type { StratRepository } from '../../model/store';
import { copyStrat, sideName, type Strat } from '../../model/strat';
import { Component } from '../component';
import { clear, h } from '../dom';

const WHEN = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export class StratList extends Component {
  constructor(private readonly repo: StratRepository, private readonly open: (id: string) => void, private readonly notify: (m: string) => void) {
    super(h('div', { class: 'lib-list', id: 'lib-list' }));
  }

  render(): void {
    const all = this.repo.list();
    if (!all.length) {
      clear(this.el, h('div', { class: 'empty-state' },
        h('h2', {}, 'No strats yet'),
        h('p', {}, 'Start one above. Every operator, route and gadget you place is named by its callout, so the strat also reads as comms.')));
      return;
    }
    clear(this.el, MAPS.filter(m => all.some(s => s.map === m.id)).map(m => h('section', { class: 'lib-map' },
      h('h2', {}, m.name),
      h('ul', {}, all.filter(s => s.map === m.id).map(s => this.row(s))))));
  }

  private row(s: Strat): HTMLElement {
    const site = MAPS.find(m => m.id === s.map)?.sites.find(x => x.id === s.site);
    const n = s.phases.length;
    let armed = 0;
    const del = h('button', { class: 'small danger', onclick: () => {
      if (!armed) {
        del.textContent = 'Delete?';
        armed = window.setTimeout(() => { armed = 0; del.textContent = 'Delete'; }, 3000);
        return;
      }
      clearTimeout(armed);
      if (!this.repo.remove(s.id)) this.notify("Couldn't change the saved strats in this browser.");
      this.render();
    } }, 'Delete');
    const dup = () => {
      if (!this.repo.save(copyStrat(s, `${s.name} (copy)`))) this.notify("Couldn't save in this browser.");
      this.render();
    };
    return h('li', { 'data-id': s.id },
      h('button', { class: 'lib-open', onclick: () => this.open(s.id) },
        h('strong', {}, s.name),
        h('span', {}, `${sideName(s.side)}${site ? ` · ${site.floor} ${site.name}` : ''} · ${n} phase${n > 1 ? 's' : ''} · ${WHEN.format(s.updated)}`)),
      h('div', { class: 'lib-actions' }, h('button', { class: 'small', onclick: dup }, 'Duplicate'), del));
  }
}
