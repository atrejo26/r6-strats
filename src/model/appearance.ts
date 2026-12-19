// The look the person picked: dark (the default) or light, kept between visits. DOM-free: the
// page applies it (src/ui/theme.ts) and main.ts picks where it's kept.
import type { KeyValueStorage } from './store';

export type Theme = 'dark' | 'light';

export class Appearance {
  static readonly KEY = 'r6strats.theme.v1';
  static readonly DEFAULT: Theme = 'dark';
  private current: Theme;
  private readonly listeners = new Set<(t: Theme) => void>();

  constructor(private readonly storage: KeyValueStorage) {
    let saved: string | null = null;
    try { saved = storage.getItem(Appearance.KEY); } catch { /* blocked storage: the default */ }
    this.current = saved === 'light' || saved === 'dark' ? saved : Appearance.DEFAULT;
  }

  get theme(): Theme {
    return this.current;
  }

  set(theme: Theme): void {
    if (theme === this.current) return;
    this.current = theme;
    // a full or blocked storage keeps the choice for this visit only
    try { this.storage.setItem(Appearance.KEY, theme); } catch { /* ignore */ }
    for (const fn of [...this.listeners]) fn(theme);
  }

  /** Switches to the other theme and returns it. */
  toggle(): Theme {
    this.set(this.current === 'dark' ? 'light' : 'dark');
    return this.current;
  }

  /** Calls `fn` after every change; returns the call that stops it. */
  on(fn: (t: Theme) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
}
