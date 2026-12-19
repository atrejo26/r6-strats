// The library screen: a new strat, opening one from a file or link, and the saved strats.
import { copyStrat, type Strat } from '../../model/strat';
import { h } from '../dom';
import { View, type Services } from '../view';
import { ImportBox } from './import-box';
import { NewStratForm } from './new-strat-form';
import { StratList } from './strat-list';

export class LibraryView extends View {
  readonly el: HTMLElement;
  readonly title = 'R6 Strats';
  private readonly form: NewStratForm;
  private readonly list: StratList;

  constructor(services: Services) {
    super(services);
    const { repository: repo, nav, notify } = services;
    const keep = (s: Strat) => {
      const saved = repo.get(s.id) ? copyStrat(s) : s;  // a file opened twice is a copy, not an overwrite
      if (repo.save(saved)) nav.edit(saved.id); else notify("Couldn't save in this browser (storage full or blocked).");
    };
    this.form = new NewStratForm(keep);
    this.list = new StratList(repo, id => nav.edit(id), notify);
    const imports = new ImportBox({ opened: keep, previewed: s => nav.preview(s), failed: notify });
    this.el = h('div', { class: 'library' },
      h('header', { class: 'lib-head band' },
        h('h1', {}, 'R6 Strats'),
        h('p', { class: 'lede' }, 'Plan strats on maps that know their callouts. Saved in this browser; share by link or file.')),
      h('section', { class: 'new band' }, h('h2', {}, 'New strat'), this.form.el, imports.el),
      h('div', { class: 'band' }, this.list.el),
      h('footer', { class: 'band foot' },
        "Floor art: R6Calls (r6calls.com), built on Ubisoft's maps. Callouts: Paltry's R6 Map Call Sheets via R6 Callout Drill. Unofficial fan project."));
  }

  mounted(): void {
    this.form.render();
    this.list.render();
  }
}
