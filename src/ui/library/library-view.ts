// The library screen: a new strat, importing strats (files, decks, pictures, links), the saved
// strats, and a backup of them all.
import { BookCodec } from '../../model/codecs';
import { copyStrat, type Strat } from '../../model/strat';
import { clear, download, h } from '../dom';
import { logo } from '../theme';
import { ThemeToggle } from '../theme-toggle';
import { View, type Services } from '../view';
import { ImportBox } from './import-box';
import { NewStratForm } from './new-strat-form';
import { StratList } from './strat-list';

export class LibraryView extends View {
  readonly el: HTMLElement;
  readonly title = 'R6 Strats';
  private readonly form: NewStratForm;
  private readonly list: StratList;
  private readonly teamList: StratList;
  private readonly teamLine = h('p', { class: 'team-line', id: 'team-line' });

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
      this.renderLists();
    };
    const backup = () => {
      const all = repo.list();
      if (!all.length) { notify('No strats to download yet.'); return; }
      download(`r6-strats-${new Date().toISOString().slice(0, 10)}.json`, new Blob([new BookCodec().encode(all)], { type: 'application/json' }));
    };
    this.form = new NewStratForm(keep);
    const { team } = services;
    const share = (s: Strat) => h('button', { class: 'small', 'data-share': '', onclick: () => {
      const moved = team.share(s);
      notify(moved ? `“${s.name}” is in the team book now.` : "Couldn't share it.");
      this.renderLists();
    } }, 'Share with team');
    this.teamList = new StratList(repo, id => nav.edit(id), notify, {
      id: 'team-list', shows: s => team.has(s.id), duplicate: 'Copy to mine',
      title: () => `Team strats · ${team.name}`,
      empty: () => h('p', { class: 'empty' }, 'No team strats yet. Use “Share with team” on one of yours, or import a deck.'),
    });
    this.list = new StratList(repo, id => nav.edit(id), notify, {
      id: 'lib-list', shows: s => !team.has(s.id),
      title: () => (team.connected ? 'My strats (this browser only)' : null),
      actions: s => (team.connected ? [share(s)] : []),
      empty: () => h('div', { class: 'empty-state' },
        h('h2', {}, team.connected ? 'Nothing here' : 'No strats yet'),
        h('p', {}, 'Start one above, or import your old ones. Every operator, route and gadget you place is named by its callout, so the strat also reads as comms.')),
    });
    this.own(team.on(e => { if (e.kind !== 'conflict') this.renderLists(); }));
    const theme = new ThemeToggle(services.appearance);
    this.own(() => theme.dispose());
    const imports = new ImportBox({ opened: keep, previewed: s => nav.preview(s), saved: keepAll, failed: notify }, services.assets);
    this.el = h('div', { class: 'library' },
      h('header', { class: 'lib-head band' },
        h('div', { class: 'brand' }, logo(48), h('h1', {}, 'R6 ', h('span', { class: 'mark' }, 'Strats')), theme.el),
        h('p', { class: 'lede' }, 'Plan strats on maps that know their callouts. Saved in this browser; share by link or file.')),
      h('section', { class: 'new band' }, h('h2', {}, 'New strat'), this.form.el, imports.el),
      h('div', { class: 'band' }, this.teamLine, this.teamList.el, this.list.el,
        h('p', { class: 'hint' }, h('button', { class: 'small', id: 'backup', onclick: backup }, 'Download all strats'), ' One file with every strat, to keep or to import on another device.')),
      h('footer', { class: 'band foot' },
        "Floor art: R6Calls (r6calls.com), built on Ubisoft's maps. Callouts: Paltry's R6 Map Call Sheets via R6 Callout Drill. Unofficial fan project."));
  }

  mounted(): void {
    this.form.render();
    this.renderLists();
  }

  private renderLists(): void {
    const { team, nav } = this.services;
    this.teamList.el.hidden = !team.connected;
    if (team.connected) this.teamList.render();
    this.list.render();
    const status = team.status === 'syncing' ? 'syncing…' : team.status === 'error' ? 'not synced: open for details'
      : team.pending ? `${team.pending} change${team.pending === 1 ? '' : 's'} to sync` : team.synced ? 'in sync' : '';
    clear(this.teamLine, team.connected
      ? h('button', { class: 'link', id: 'open-team', onclick: () => nav.team() }, `Team book: ${team.name}`, status ? ` · ${status}` : '')
      : h('button', { class: 'link', id: 'open-team', onclick: () => nav.team() }, 'Share strats with your team →'));
  }
}
