// The library screen: a new strat, importing strats (files, decks, pictures, links), the saved
// strats, and a backup of them all.
import { BookCodec } from '../../model/codecs';
import { copyStrat, type Strat } from '../../model/strat';
import { download, h } from '../dom';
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
    // a file opened twice is a copy, not an overwrite
    const store = (s: Strat): Strat | null => { const saved = repo.get(s.id) ? copyStrat(s) : s; return repo.save(saved) ? saved : null; };
    const keep = (s: Strat) => {
      const saved = store(s);
      if (saved) nav.edit(saved.id); else notify("Couldn't save in this browser (storage full or blocked).");
    };
    const keepAll = (strats: Strat[]) => {
      const n = strats.filter(s => store(s)).length;
      notify(n === strats.length ? `Imported ${n} strat${n === 1 ? '' : 's'}.` : `Imported ${n} of ${strats.length}; this browser's storage is full.`);
      this.list.render();
    };
    const backup = () => {
      const all = repo.list();
      if (!all.length) { notify('No strats to download yet.'); return; }
      download(`r6-strats-${new Date().toISOString().slice(0, 10)}.json`, new Blob([new BookCodec().encode(all)], { type: 'application/json' }));
    };
    this.form = new NewStratForm(keep);
    this.list = new StratList(repo, id => nav.edit(id), notify);
    const imports = new ImportBox({ opened: keep, previewed: s => nav.preview(s), saved: keepAll, failed: notify }, services.assets);
    this.el = h('div', { class: 'library' },
      h('header', { class: 'lib-head band' },
        h('h1', {}, 'R6 Strats'),
        h('p', { class: 'lede' }, 'Plan strats on maps that know their callouts. Saved in this browser; share by link or file.')),
      h('section', { class: 'new band' }, h('h2', {}, 'New strat'), this.form.el, imports.el),
      h('div', { class: 'band' }, this.list.el,
        h('p', { class: 'hint' }, h('button', { class: 'small', id: 'backup', onclick: backup }, 'Download all strats'), ' One file with every strat, to keep or to import on another device.')),
      h('footer', { class: 'band foot' },
        "Floor art: R6Calls (r6calls.com), built on Ubisoft's maps. Callouts: Paltry's R6 Map Call Sheets via R6 Callout Drill. Unofficial fan project."));
  }

  mounted(): void {
    this.form.render();
    this.list.render();
  }
}
