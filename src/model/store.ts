// Where strats are kept. The app depends on StratRepository, not on where it writes: today that
// is the browser's local storage, and a team server can be another implementation later.
// Everything read back goes through sanitize(): a damaged or hand-edited save loses what doesn't
// fit, and never breaks the app.
import { anchor } from './anchors';
import type { Strat } from './strat';
import { sanitize } from './validate';

export interface StratRepository {
  /** Every strat, most recently changed first. */
  list(): Strat[];
  /** A copy of one strat, to edit; saving it is what changes the store. */
  get(id: string): Strat | undefined;
  /** Saves a strat (setting its updated time and anchors); false when the storage refused it. */
  save(s: Strat): boolean;
  remove(id: string): boolean;
}

/** The part of the Web Storage API the store uses, so tests and blocked browsers can stand in. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Storage kept in memory: for tests, and for browsers that block local storage. */
export class MemoryStorage implements KeyValueStorage {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}

export class LocalStratStore implements StratRepository {
  static readonly KEY = 'r6strats.v1';
  private cache: Strat[];

  constructor(private readonly storage: KeyValueStorage) {
    this.cache = this.read();
  }

  list(): Strat[] {
    return [...this.cache].sort((a, b) => b.updated - a.updated);
  }

  get(id: string): Strat | undefined {
    const s = this.cache.find(x => x.id === id);
    return s && structuredClone(s);
  }

  save(s: Strat): boolean {
    s.updated = Date.now();
    anchor(s);
    this.cache = [structuredClone(s), ...this.cache.filter(x => x.id !== s.id)];
    return this.write();
  }

  remove(id: string): boolean {
    this.cache = this.cache.filter(x => x.id !== id);
    return this.write();
  }

  private read(): Strat[] {
    try {
      const raw: unknown = JSON.parse(this.storage.getItem(LocalStratStore.KEY) ?? '[]');
      if (!Array.isArray(raw)) return [];
      const seen = new Set<string>();
      return raw.map(sanitize).filter((s): s is Strat => !!s && !seen.has(s.id) && !!seen.add(s.id));
    } catch {
      return [];
    }
  }

  private write(): boolean {
    try {
      this.storage.setItem(LocalStratStore.KEY, JSON.stringify(this.cache));
      return true;
    } catch {
      return false;
    }
  }
}
