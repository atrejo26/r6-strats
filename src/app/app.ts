// The app shell: reads the address, shows the screen for it, and moves between screens. This is
// the only code that reads or changes the address (tests/unit/structure.test.ts checks). It also
// keeps a joined team book in step: on start, every 30 seconds while the page is shown, soon
// after a change here, and when the page comes back into view. It applies the light or dark
// theme the person picked.
import type { Appearance } from '../model/appearance';
import type { AssetStore } from '../model/assets';
import { LinkCodec } from '../model/codecs';
import type { StratRepository } from '../model/store';
import type { Strat } from '../model/strat';
import type { TeamBook } from '../model/team';
import { decodeInvite, decodeStart } from '../model/team-client';
import { toast } from '../ui/dom';
import { EditorView } from '../ui/editor/editor-view';
import { LibraryView } from '../ui/library/library-view';
import { TeamView } from '../ui/team/team-view';
import { applyTheme } from '../ui/theme';
import type { Navigator, Services, View } from '../ui/view';
import { hashFor, parseRoute, type Route } from './routes';

const SYNC_EVERY = 30_000;
const SYNC_AFTER_CHANGE = 1_500;

export class App {
  private view: View | null = null;
  private previewed: Strat | null = null;
  private readonly links = new LinkCodec();
  private readonly services: Services;
  private syncTimer = 0;

  constructor(private readonly root: HTMLElement, repository: StratRepository, assets: AssetStore, private readonly team: TeamBook, private readonly appearance: Appearance) {
    const nav: Navigator = {
      library: () => this.go({ kind: 'library' }),
      edit: id => this.go({ kind: 'edit', id }),
      preview: s => { this.previewed = s; this.go({ kind: 'shared' }); },
      team: () => this.go({ kind: 'team' }),
    };
    this.services = { repository, team, assets, appearance, nav, notify: toast, pageUrl: () => location.href.split('#')[0] };
  }

  start(): void {
    applyTheme(this.appearance.theme);
    this.appearance.on(applyTheme);
    window.addEventListener('hashchange', () => this.show());
    this.show();
    this.keepInStep();
  }

  private keepInStep(): void {
    const { team } = this;
    const shown = () => document.visibilityState === 'visible';
    const soon = (ms: number) => {
      clearTimeout(this.syncTimer);
      this.syncTimer = window.setTimeout(() => { if (team.connected) void team.sync(); }, ms);
    };
    team.on(e => {
      if (e.kind === 'dirty') soon(SYNC_AFTER_CHANGE);
      if (e.kind === 'conflict') toast(`A teammate saved “${e.name}” while you were editing it. Your edits are kept in “${e.name} (my edits)” in My strats.`);
    });
    window.setInterval(() => { if (team.connected && shown()) void team.sync(); }, SYNC_EVERY);
    // coming back pulls teammates' changes; going away pushes ours
    document.addEventListener('visibilitychange', () => { if (team.connected && (shown() || team.pending)) void team.sync(); });
    if (team.connected) void team.sync();
  }

  private go(r: Route): void {
    const hash = hashFor(r);
    if (location.hash.replace(/^#/, '') === hash) this.show();
    else location.hash = hash;
  }

  /** The screen for the current address. */
  private viewFor(r: Route): View {
    const { services } = this;
    switch (r.kind) {
      case 'link': {
        const s = this.links.decode(r.data);
        if (s) return new EditorView(s, services, true);
        services.notify("That link doesn't hold a strat this app can read.");
        break;
      }
      case 'shared':
        if (this.previewed) return new EditorView(this.previewed, services, true);
        break;
      case 'edit': {
        const s = services.repository.get(r.id);
        if (s) return new EditorView(s, services);
        services.notify('That strat isn’t saved in this browser.');
        break;
      }
      case 'join': {
        const invite = decodeInvite(r.data);
        if (!invite) services.notify("That invite link is damaged. Ask for a new one.");
        // the invite's PIN leaves the address bar (and the history entry) at once
        history.replaceState(null, '', '#team');
        return new TeamView(services, { invite });
      }
      case 'start': {
        const start = decodeStart(r.data);
        if (!start) services.notify("That link to start a team book is damaged. Ask the server's owner for a new one.");
        // the access code leaves the address bar (and the history entry) at once
        history.replaceState(null, '', '#team');
        return new TeamView(services, { start });
      }
      case 'team':
        return new TeamView(services);
      case 'library':
        break;
    }
    return new LibraryView(services);
  }

  private show(): void {
    this.view?.dispose();
    const view = this.viewFor(parseRoute(location.hash));
    this.view = view;
    this.root.replaceChildren(view.el);
    document.title = view.title;
    window.scrollTo(0, 0);
    view.mounted();
  }
}
