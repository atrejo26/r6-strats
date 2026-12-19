import { describe, expect, it } from 'vitest';
import type { Floor, Zone } from '../../src/data/maps';
import { FloorIndex, inZone } from '../../src/model/geometry';
import { ARCHIVES, border, OFFICE, TUCK, WALL } from './helpers';

const { f2, ix } = border();
const square: Zone = [[[0, 0], [1, 0], [1, 1], [0, 1]]];

describe('inZone', () => {
  it('is true inside and false outside', () => {
    expect(inZone(square, 0.5, 0.5)).toBe(true);
    expect(inZone(square, 1.5, 0.5)).toBe(false);
    expect(inZone(null, 0.5, 0.5)).toBe(false);
  });

  it('treats a ring inside a ring as a hole', () => {
    const holed: Zone = [...square, [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]];
    expect(inZone(holed, 0.5, 0.5)).toBe(false);
    expect(inZone(holed, 0.2, 0.2)).toBe(true);
  });
});

describe('FloorIndex', () => {
  it('is built once per floor', () => {
    expect(FloorIndex.of(f2)).toBe(ix);
    expect(ix.w).toBe(f2.w);
  });

  it('names a room, and a spot with the room it is in', () => {
    expect(ix.describe(OFFICE).text).toBe('Office');
    expect(ix.describe(ARCHIVES).text).toBe('Archives');
    const p = ix.describe(TUCK);
    expect(p.text).toBe('Tuck in Archives');
    expect(p.callout?.name).toBe('Tuck');
    expect(ix.roomOf(p.callout!).name).toBe('Archives');
  });

  it('says near, or outside, away from every callout', () => {
    expect(ix.describe([0.01, 0.99]).text).toBe('outside');
    const near = ix.describe([0.03, 0.5]);
    expect(near.text === 'outside' || near.near).toBe(true);
  });

  it('agrees with testing every polygon, at points all over the floor', () => {
    for (let i = 0; i < 400; i++) {
      const x = (i * 37 % 100) / 100, y = (i * 61 % 100) / 100;
      const slow = f2.callouts.find(c => inZone(c.zone, x, y)) ?? null;
      expect(ix.calloutAt(x, y)).toBe(slow);
    }
  });

  it('finds the nearest callout the same way as checking every edge', () => {
    for (const [x, y] of [[0.05, 0.05], [0.3, 0.9], [0.9, 0.15], [0.5, 0.02]] as [number, number][]) {
      let best = null, d = 0.05 * Math.max(f2.w, f2.h);
      for (const c of f2.callouts) {
        const e = Math.min(ix.edgeGap(c.zone, x, y), Math.hypot((c.at[0] - x) * f2.w, (c.at[1] - y) * f2.h));
        if (e < d) { d = e; best = c; }
      }
      expect(ix.nearest(x, y)).toBe(best);
    }
  });

  it('lists what a route passes through, in order, without repeats', () => {
    const via = ix.routeVia([OFFICE, TUCK, ARCHIVES]).map(c => c.name);
    expect(via[0]).toBe('Office');
    expect(via.at(-1)).toBe('Archives');
    expect(via).toContain('Tuck');
    via.forEach((n, i) => expect(n).not.toBe(via[i + 1]));
    expect(ix.routeVia([OFFICE]).map(c => c.name)).toEqual(['Office']);
    expect(ix.routeVia([])).toEqual([]);
  });

  it('finds the two rooms either side of a wall, the one it is in first', () => {
    const rooms = ix.between(WALL);
    expect(rooms).toHaveLength(2);
    expect(rooms.map(r => r.name).sort()).toEqual(['Fountain', 'Office']);
    expect(ix.between(OFFICE, 0.001).map(r => r.name)).toEqual(['Office']);
  });

  it('measures the gap to an outline in pixels', () => {
    const floor = { w: 100, h: 100, callouts: [] } as unknown as Floor;
    const small = FloorIndex.of(floor);
    expect(small.edgeGap(square, 1.5, 0.5)).toBeCloseTo(50);
    expect(small.edgeGap(null, 0.5, 0.5)).toBe(Infinity);
    expect(small.callout('x')).toBeUndefined();
    expect(small.callout(undefined)).toBeUndefined();
  });
});
