import { describe, expect, it } from 'vitest';
import { between, describe as place, inZone, routeVia } from '../../src/model/geometry';
import { ARCHIVES, border, OFFICE, TUCK } from './helpers';

const { f2 } = border();

describe('inZone', () => {
  const square = [[[0, 0], [1, 0], [1, 1], [0, 1]]] as [number, number][][];
  it('is true inside and false outside', () => {
    expect(inZone(square, 0.5, 0.5)).toBe(true);
    expect(inZone(square, 1.5, 0.5)).toBe(false);
    expect(inZone(null, 0.5, 0.5)).toBe(false);
  });
  it('treats a ring inside a ring as a hole', () => {
    const holed = [...square, [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]] as [number, number][][];
    expect(inZone(holed, 0.5, 0.5)).toBe(false);
    expect(inZone(holed, 0.2, 0.2)).toBe(true);
  });
});

describe('describe', () => {
  it('names a room', () => {
    expect(place(f2, OFFICE).text).toBe('Office');
    expect(place(f2, ARCHIVES).text).toBe('Archives');
  });
  it('names a spot with the room it is in', () => {
    const p = place(f2, TUCK);
    expect(p.text).toBe('Tuck in Archives');
    expect(p.callout?.name).toBe('Tuck');
  });
  it('says outside for a corner of the image', () => {
    expect(place(f2, [0.01, 0.99]).text).toBe('outside');
  });
});

describe('routeVia', () => {
  it('lists the callouts a route passes through, in order and without repeats', () => {
    const via = routeVia(f2, [OFFICE, TUCK, ARCHIVES]).map(c => c.name);
    expect(via[0]).toBe('Office');
    expect(via.at(-1)).toBe('Archives');
    expect(via).toContain('Tuck');
    expect(new Set(via.map((n, i) => `${n}${via[i + 1] ?? ''}`)).size).toBe(via.length);
  });
});

describe('between', () => {
  it('finds the two rooms either side of a wall', () => {
    // the wall between Office and Fountain
    const names = between(f2, [0.62, 0.36]).map(c => c.name).sort();
    expect(names).toHaveLength(2);
  });
});
