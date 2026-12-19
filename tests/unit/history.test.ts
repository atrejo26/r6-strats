import { describe, expect, it } from 'vitest';
import { History } from '../../src/model/history';
import type { Strat } from '../../src/model/strat';

const at = (n: number) => ({ n }) as unknown as Strat;

describe('History', () => {
  it('undoes and redoes snapshots', () => {
    const h = new History();
    expect(h.canUndo).toBe(false);
    expect(h.undo(at(0))).toBeNull();
    h.push(at(1));
    h.push(JSON.stringify(at(2)));
    expect(h.undo(at(3))).toEqual({ n: 2 });
    expect(h.undo(at(2))).toEqual({ n: 1 });
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(true);
    expect(h.redo(at(1))).toEqual({ n: 2 });
    expect(h.redo(at(2))).toEqual({ n: 3 });
    expect(h.redo(at(3))).toBeNull();
  });

  it('forgets redo after a new change, and keeps at most its limit', () => {
    const h = new History(3);
    for (let i = 0; i < 5; i++) h.push(at(i));
    h.undo(at(5));
    h.push(at(9));
    expect(h.canRedo).toBe(false);
    const seen = [];
    let s: Strat | null = at(10);
    while ((s = h.undo(s!))) seen.push((s as unknown as { n: number }).n);
    expect(seen).toEqual([9, 3, 2]);
  });
});
