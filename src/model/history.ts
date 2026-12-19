// Undo and redo for one editing session, as snapshots of the strat (JSON text, so a snapshot
// can't be changed by later edits and costs one string).
import type { Strat } from './strat';

export class History {
  private past: string[] = [];
  private future: string[] = [];

  constructor(private readonly limit = 200) {}

  /** Records the state before a change. */
  push(s: Strat | string): void {
    this.past.push(typeof s === 'string' ? s : JSON.stringify(s));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: Strat): Strat | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(JSON.stringify(current));
    return JSON.parse(prev) as Strat;
  }

  redo(current: Strat): Strat | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(JSON.stringify(current));
    return JSON.parse(next) as Strat;
  }

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
}
