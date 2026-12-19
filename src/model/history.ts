// Undo and redo for one editing session, as snapshots of the strat.
import type { Strat } from './strat';

export class History {
  private past: string[] = [];
  private future: string[] = [];
  constructor(private limit = 200) {}

  /** Record the state before a change. */
  push(s: Strat): void {
    this.past.push(JSON.stringify(s));
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  /** Forget the last push (a change that turned out to change nothing). */
  drop(): void {
    this.past.pop();
  }

  undo(current: Strat): Strat | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(JSON.stringify(current));
    return JSON.parse(prev);
  }

  redo(current: Strat): Strat | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(JSON.stringify(current));
    return JSON.parse(next);
  }

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
}
