// A list of saved strats, grouped by map, newest first, with Duplicate, a two-step Delete, and
// any extra actions the library gives it (Share with team). The library shows one for the team's
// strats and one for this browser's.
import { MAPS } from '../../data/maps';
import type { StratRepository } from '../../model/store';
import { copyStrat, sideName, type Strat } from '../../model/strat';
import { Component } from '../component';
import { clear, h } from '../dom';

const WHEN = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export interface ListOptions {
  id: string;
  /** Which of the repository's strats this list shows. */
  shows(s: Strat): boolean;
  /** A heading, when there's more than one list. */
  title?: () => string | null;
  /** What to show with no strats. */
  empty: () => HTMLElement;
  /** More buttons on a row. */
  actions?: (s: Strat) => HTMLElement[];
  /** The label for Duplicate (a team strat duplicates into My strats). */
  duplicate?: string;
}

export class StratList extends Component {
  constructor(private readonly repo: StratRepository, private readonly open: (id: string) => void, private readonly notify: (m: string) => void, private readonly o: ListOptions) {
    super(h('div', { class: 'lib-list', id: o.id }));
  }

  render(): void {
    const all = this.repo.list().filter(s => this.o.shows(s));
    const title = this.o.title?.() ?? null;
    const head = title ? h('h2', { class: 'list-title' }, title) : null;
    if (!all.length) { clear(this.el, head, this.o.empty()); return; }
    clear(this.el, head, MAPS.filter(m => all.some(s => s.map === m.id)).map(m => h('section', { class: 'lib-map' },
      h('h3', {}, m.name),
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
      else if (this.o.duplicate) this.notify('Copied to My strats.');
      this.render();
    };
    const videos = s.videos.length + s.phases.reduce((a, p) => a + p.items.filter(i => i.k === 'video').length, 0);
    return h('li', { 'data-id': s.id },
      h('button', { class: 'lib-open', onclick: () => this.open(s.id) },
        h('strong', {}, s.name),
        h('span', {}, `${sideName(s.side)}${site ? ` · ${site.floor} ${site.name}` : ''} · ${n} phase${n > 1 ? 's' : ''}${videos ? ` · ▶ ${videos}` : ''} · ${WHEN.format(s.updated)}`)),
      h('div', { class: 'lib-actions' }, ...(this.o.actions?.(s) ?? []), h('button', { class: 'small', onclick: dup }, this.o.duplicate ?? 'Duplicate'), del));
  }
}
