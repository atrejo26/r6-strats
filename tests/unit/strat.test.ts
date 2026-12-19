import { describe, expect, it } from 'vitest';
import { copyStrat, createStrat, LIMITS, sanitize, staleItems, type Strat } from '../../src/model/strat';
import { ARCHIVES, note, OFFICE, op, route, TUCK, util } from './helpers';

function sample(): Strat {
  const s = createStrat('border', 'def', '4');
  s.players[0].op = 'Valkyrie';
  s.phases[0].items.push(op(0, OFFICE), route(0, [OFFICE, TUCK, ARCHIVES]), util(1, 'shield', TUCK), note(null, ARCHIVES, 'hold'));
  return s;
}

describe('createStrat', () => {
  it('names the strat from its map, side and site', () => {
    const s = createStrat('border', 'def', '4');
    expect(s.name).toBe('Border defence, Armory / Archives');
    expect(s.phases.map(p => p.name)).toEqual(['Setup']);
    expect(s.players).toHaveLength(5);
  });
  it('drops a site the map does not have', () => {
    expect(createStrat('border', 'atk', '9').site).toBeNull();
  });
});

describe('sanitize', () => {
  it('keeps a good strat and fills in callout anchors', () => {
    const s = sanitize(JSON.parse(JSON.stringify(sample())))!;
    expect(s).not.toBeNull();
    const items = s.phases[0].items;
    expect(items).toHaveLength(4);
    expect(items[0].c).toBe('o11');
    expect(items[1].k === 'route' && items[1].via?.[0]).toBe('o11');
  });

  it('refuses things that are not strats', () => {
    for (const bad of [null, 1, 'x', [], {}, { v: 2, map: 'border', side: 'atk' }, { v: 1, map: 'nowhere', side: 'atk' }, { v: 1, map: 'border', side: 'both' }])
      expect(sanitize(bad)).toBeNull();
  });

  it('drops broken items and clamps points to the floor', () => {
    const s = sample() as unknown as { phases: { items: unknown[] }[] };
    s.phases[0].items.push(
      { id: 'a', k: 'op', p: 7, at: [0.5, 0.5], floor: '2F' },          // no player 8
      { id: 'b', k: 'util', p: 0, u: 'nuke', at: [0.5, 0.5], floor: '2F' },  // unknown utility
      { id: 'c', k: 'note', p: null, at: [0.5, 0.5], floor: '9F', text: 'x' }, // unknown floor
      { id: 'd', k: 'eval', p: 0, at: [0.5, 0.5], floor: '2F' },
      { id: 'e', k: 'note', p: null, at: [-3, 9], floor: '2F', text: 'edge' },
    );
    const out = sanitize(s)!;
    const last = out.phases[0].items.at(-1)!;
    expect(out.phases[0].items).toHaveLength(5);
    expect(last.k === 'note' && last.at).toEqual([0, 1]);
  });

  it('keeps one operator token per player per phase', () => {
    const s = sample();
    s.phases[0].items.push(op(0, ARCHIVES));
    const out = sanitize(s)!;
    const ops = out.phases[0].items.filter(i => i.k === 'op');
    expect(ops).toHaveLength(1);
    expect(ops[0].k === 'op' && ops[0].at).toEqual(ARCHIVES);
  });

  it('cuts text to its limit and gives repeated ids new ones', () => {
    const s = sample();
    s.name = 'x'.repeat(500);
    s.phases[0].items[1].id = s.phases[0].items[0].id;
    const out = sanitize(s)!;
    expect(out.name).toHaveLength(LIMITS.name);
    expect(new Set(out.phases[0].items.map(i => i.id)).size).toBe(4);
  });
});

describe('copyStrat', () => {
  it('gets a new id and does not share items with the original', () => {
    const a = sample();
    const b = copyStrat(a, 'copy');
    expect(b.id).not.toBe(a.id);
    b.phases[0].items.pop();
    expect(a.phases[0].items).toHaveLength(4);
  });
});

describe('staleItems', () => {
  it('is empty when the map data still matches', () => {
    expect(staleItems(sanitize(sample())!)).toEqual([]);
  });
  it('notices an item whose callout is gone from the data', () => {
    const s = sanitize(sample())!;
    s.phases[0].items[0].c = 'renamed-away';
    expect(staleItems(s)).toHaveLength(1);
  });
});
