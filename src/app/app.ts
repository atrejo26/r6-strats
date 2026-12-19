// The app shell: reads the address, shows the screen for it, and moves between screens. This is
// the only code that reads or changes the address (tests/unit/structure.test.ts checks).
import { LinkCodec } from '../model/codecs';
import type { AssetStore } from '../model/assets';
import type { StratRepository } from '../model/store';
import type { Strat } from '../model/strat';
import { toast } from '../ui/dom';
import { EditorView } from '../ui/editor/editor-view';
import { LibraryView } from '../ui/library/library-view';
import type { Navigator, Services, View } from '../ui/view';
import { hashFor, parseRoute, type Route } from './routes';

export class App {
  private view: View | null = null;
  private previewed: Strat | null = null;
  private readonly links = new LinkCodec();
  private readonly services: Services;

  constructor(private readonly root: HTMLElement, repository: StratRepository, assets: AssetStore) {
    const nav: Navigator = {
      library: () => this.go({ kind: 'library' }),
      edit: id => this.go({ kind: 'edit', id }),
      preview: s => { this.previewed = s; this.go({ kind: 'shared' }); },
    };
    this.services = { repository, assets, nav, notify: toast, pageUrl: () => location.href.split('#')[0] };
  }

  start(): void {
    window.addEventListener('hashchange', () => this.show());
    this.show();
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
