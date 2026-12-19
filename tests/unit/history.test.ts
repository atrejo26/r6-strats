import { describe, expect, it } from 'vitest';
import { History } from '../../src/model/history';

describe('History', () => {
  it('undoes and redoes snapshots', () => {
    const h = new History();
    const at = (n: number) => ({ n }) as never;
    expect(h.canUndo).toBe(false);
    h.push(at(1));
    h.push(at(2));
    expect(h.undo(at(3))).toEqual({ n: 2 });
    expect(h.undo(at(2))).toEqual({ n: 1 });
    expect(h.canUndo).toBe(false);
    expect(h.redo(at(1))).toEqual({ n: 2 });
  });
});
