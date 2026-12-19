import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/data/maps';
import { anchor, staleItems } from '../../src/model/anchors';
import { LIMITS } from '../../src/model/limits';
import { copyStrat, createStrat, nextPhaseName, sideName } from '../../src/model/strat';
import { sample } from './helpers';

describe('createStrat', () => {
  it('names the strat from its map, side and site', () => {
    const s = createStrat('border', 'def', '4');
    expect(s.name).toBe('Border defence, Armory / Archives');
    expect(s.phases.map(p => p.name)).toEqual(['Setup']);
    expect(s.players).toHaveLength(5);
    expect(createStrat('border', 'atk', null, '  Mine  ').name).toBe('Mine');
    expect(createStrat('border', 'atk', null, 'x'.repeat(200)).name).toHaveLength(LIMITS.name);
  });

  it('drops a site the map does not have, and falls back to the first map', () => {
    expect(createStrat('border', 'atk', '9').site).toBeNull();
    expect(createStrat('nowhere', 'atk', null).map).toBe(MAPS[0].id);
  });

  it('names sides and new phases', () => {
    expect(sideName('atk')).toBe('Attack');
    expect(sideName('def')).toBe('Defence');
    expect(nextPhaseName('atk', 1)).toBe('Execute');
    expect(nextPhaseName('atk', 5)).toBe('Phase 6');
  });
});

describe('copyStrat', () => {
  it('gets a new id and does not share items with the original', () => {
    const a = sample();
    const b = copyStrat(a, 'copy');
    expect(b.id).not.toBe(a.id);
    expect(b.name).toBe('copy');
    b.phases[0].items.pop();
    expect(a.phases[0].items).toHaveLength(4);
  });
});

describe('anchors', () => {
  it('finds nothing stale while the map data matches', () => {
    expect(staleItems(sample())).toEqual([]);
  });

  it('notices an item whose callout is gone from the data', () => {
    const s = sample();
    s.phases[0].items[0].c = 'renamed-away';
    expect(staleItems(s)).toHaveLength(1);
    anchor(s);
    expect(staleItems(s)).toEqual([]);
  });

  it('leaves a strat for an unknown map alone', () => {
    const s = { ...sample(), map: 'nowhere' };
    expect(anchor(s)).toBe(s);
    expect(staleItems(s)).toEqual([]);
  });
});
