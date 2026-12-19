// Change notices: parts of the page listen for the topics they show, so a change redraws only
// what it affects.
type Listener<D> = (detail: D | undefined) => void;

export class Emitter<T extends string, D = string> {
  private readonly listeners = new Map<T, Set<Listener<D>>>();

  /** Calls `fn` on any of `topics`; returns the function that stops it. */
  on(topics: T | readonly T[], fn: Listener<D>): () => void {
    const list = typeof topics === 'string' ? [topics] : topics;
    for (const t of list) {
      let set = this.listeners.get(t);
      if (!set) this.listeners.set(t, (set = new Set()));
      set.add(fn);
    }
    return () => { for (const t of list) this.listeners.get(t)?.delete(fn); };
  }

  /** Tells every listener of each topic once, even if it listens to several of them. */
  emit(topics: T | readonly T[], detail?: D): void {
    const called = new Set<Listener<D>>();
    for (const t of typeof topics === 'string' ? [topics] : topics) {
      for (const fn of this.listeners.get(t) ?? []) {
        if (!called.has(fn)) { called.add(fn); fn(detail); }
      }
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
