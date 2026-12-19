// Starts the app. The one place that picks real browser storage (local storage for strats, the
// team book's copy and the theme, IndexedDB for pictures) and the network (src/app/http.ts), so everything else
// takes a KeyValueStorage, StratRepository, AssetStore or Http and can be tested without them.
import '../fonts.css';
import '../styles.css';
import { Appearance } from '../model/appearance';
import { keepable, MemoryAssets, refsIn, type AssetStore, type StoredImage } from '../model/assets';
import { Books } from '../model/books';
import { newId } from '../model/parse';
import { LocalStratStore, MemoryStorage, type KeyValueStorage } from '../model/store';
import { TeamBook } from '../model/team';
import { toast } from '../ui/dom';
import { App } from './app';
import { fetchHttp } from './http';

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

/** Pictures in IndexedDB, which holds far more than local storage. Anything read back is checked. */
class IdbAssets implements AssetStore {
  private static readonly STORE = 'images';
  private readonly db: Promise<IDBDatabase>;

  constructor() {
    this.db = new Promise((resolve, reject) => {
      const req = indexedDB.open('r6strats-assets', 1);
      req.onupgradeneeded = () => req.result.createObjectStore(IdbAssets.STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const req = fn(db.transaction(IdbAssets.STORE, mode).objectStore(IdbAssets.STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async put(img: StoredImage): Promise<string | null> {
    if (!keepable(img)) return null;
    const id = newId();
    try {
      await this.run('readwrite', s => s.put({ type: img.type, bytes: img.bytes }, id));
      return id;
    } catch {
      return null;
    }
  }

  async get(id: string): Promise<StoredImage | null> {
    try {
      const v: unknown = await this.run('readonly', s => s.get(id));
      const img = v as StoredImage | undefined;
      return img && typeof img.type === 'string' && img.bytes instanceof Uint8Array && keepable(img) ? { type: img.type, bytes: img.bytes } : null;
    } catch {
      return null;
    }
  }

  async prune(keep: ReadonlySet<string>): Promise<number> {
    try {
      const ids = await this.run('readonly', s => s.getAllKeys());
      const gone = ids.filter(k => typeof k !== 'string' || !keep.has(k));
      for (const k of gone) await this.run('readwrite', s => s.delete(k));
      return gone.length;
    } catch {
      return 0;
    }
  }
}

const root = document.getElementById('app');
if (root) {
  const storage = browserStorage();
  const local = new LocalStratStore(storage);
  const team = new TeamBook(storage, fetchHttp, local);
  const books = new Books(local, team);
  const assets: AssetStore = typeof indexedDB === 'undefined' ? new MemoryAssets() : new IdbAssets();
  // pictures no strat uses any more (the strat was deleted) are let go
  void assets.prune(refsIn(books.list()));
  new App(root, books, assets, team, new Appearance(storage)).start();
}
