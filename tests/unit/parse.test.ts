import { describe, expect, it } from 'vitest';
import { clamp01, isId, isObj, newId, num01, pt, slot, str, time } from '../../src/model/parse';

describe('reading untrusted values', () => {
  it('keeps only what fits', () => {
    expect(isObj({})).toBe(true);
    expect(isObj([])).toBe(false);
    expect(isObj(null)).toBe(false);
    expect(str('abcdef', 3)).toBe('abc');
    expect(str(5, 3)).toBe('');
    expect(clamp01(2)).toBe(1);
    expect(num01(-1)).toBe(0);
    expect(num01(NaN)).toBeNull();
    expect(num01('1')).toBeNull();
    expect(pt([0.5, 2])).toEqual([0.5, 1]);
    expect(pt([0.5])).toBeNull();
    expect(pt([0.5, 'x'])).toBeNull();
    expect(slot(4)).toBe(4);
    expect(slot(5)).toBeNull();
    expect(slot(1.5)).toBeNull();
    expect(time(12.7, 0)).toBe(12);
    expect(time(Infinity, 3)).toBe(3);
  });

  it('makes ids that are random and safe', () => {
    const ids = new Set(Array.from({ length: 200 }, newId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(isId(id)).toBe(true);
    expect(isId('a b')).toBe(false);
    expect(isId('x'.repeat(41))).toBe(false);
  });
});
