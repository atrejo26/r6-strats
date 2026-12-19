// The app shell: the library, an editor for a saved strat, or a shared strat from a link.
//   #               the library
//   #edit=<id>      a saved strat
//   #s=<data>       a shared strat, read-only until saved
import './fonts.css';
import './styles.css';
import { copyStrat, type Strat } from './model/strat';
import { decode, LINK_PREFIX } from './model/share';
import { createStore } from './model/store';
import { Editor } from './ui/editor';
import { library } from './ui/library';
import { toast } from './ui/dom';

const app = document.getElementById('app')!;
const store = createStore(toast);
let editor: Editor | null = null;
let shared: Strat | null = null;

function show(el: HTMLElement): void {
  editor?.destroy();
  editor = null;
  app.replaceChildren(el);
  window.scrollTo(0, 0);
}

function go(hash: string): void {
  if (location.hash.slice(1) === hash) route();
  else location.hash = hash;
}

function openEditor(s: Strat, readonly: boolean): void {
  editor?.destroy();
  editor = new Editor(s, {
    store,
    readonly,
    onExit: () => go(''),
    onSaveCopy: st => {
      const copy = copyStrat(st);
      store.save(copy);
      toast('Saved to your strats.');
      go(`edit=${copy.id}`);
    },
  });
  app.replaceChildren(editor.el);
  document.title = `${s.name} · R6 Strats`;
}

function route(): void {
  const hash = location.hash.slice(1);
  if (hash.startsWith(LINK_PREFIX)) {
    const s = decode(hash.slice(LINK_PREFIX.length));
    if (s) { openEditor(s, true); return; }
    toast("That link doesn't hold a strat this app can read.");
  } else if (hash === 'shared' && shared) {
    openEditor(shared, true);
    return;
  } else if (hash.startsWith('edit=')) {
    const s = store.get(hash.slice(5));
    if (s) { openEditor(structuredClone(s), false); return; }
    toast('That strat isn’t saved in this browser.');
  }
  document.title = 'R6 Strats';
  show(library(store, {
    open: id => go(`edit=${id}`),
    preview: s => { shared = s; go('shared'); },
  }));
}

window.addEventListener('hashchange', route);
route();
