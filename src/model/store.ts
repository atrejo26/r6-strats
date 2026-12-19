// The strats saved in this browser. Everything read back is validated: a damaged or
// hand-edited save loses what doesn't fit, never breaks the app.
import { anchor, sanitize, type Strat } from './strat';

const KEY = 'r6strats.v1';

export interface Store {
  list(): Strat[];
  get(id: string): Strat | undefined;
  save(s: Strat): void;
  remove(id: string): void;
}

function read(): Strat[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw.map(sanitize).filter((s): s is Strat => !!s && !seen.has(s.id) && !!seen.add(s.id));
  } catch {
    return [];
  }
}

function write(all: Strat[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function createStore(onError: (msg: string) => void = () => {}): Store {
  let cache = read();
  return {
    list: () => [...cache].sort((a, b) => b.updated - a.updated),
    get: id => cache.find(s => s.id === id),
    save(s) {
      s.updated = Date.now();
      anchor(s);
      const copy = structuredClone(s);
      cache = [copy, ...cache.filter(x => x.id !== s.id)];
      if (!write(cache)) onError("Couldn't save in this browser (storage full or blocked). Export a file to keep this strat.");
    },
    remove(id) {
      cache = cache.filter(x => x.id !== id);
      write(cache);
    },
  };
}
