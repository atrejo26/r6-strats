// Starts the app. The one place that picks real browser storage, so everything else takes a
// KeyValueStorage and can be tested with MemoryStorage.
import '../fonts.css';
import '../styles.css';
import { LocalStratStore, MemoryStorage, type KeyValueStorage } from '../model/store';
import { toast } from '../ui/dom';
import { App } from './app';

/** Local storage, or memory when the browser blocks it (strats then last until the tab closes). */
function browserStorage(): KeyValueStorage {
  try {
    const ls = window.localStorage;
    ls.getItem(LocalStratStore.KEY);
    return ls;
  } catch {
    queueMicrotask(() => toast("This browser blocks saving, so strats last until the tab closes. Download files to keep them."));
    return new MemoryStorage();
  }
}

const root = document.getElementById('app');
if (root) new App(root, new LocalStratStore(browserStorage())).start();
