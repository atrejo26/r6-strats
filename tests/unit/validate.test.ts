import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/model/limits';
import { sanitize } from '../../src/model/validate';
import { ARCHIVES, op, sample } from './helpers';

describe('sanitize', () => {
  it('keeps a good strat and fills in callout anchors', () => {
    const s = sample();
    const items = s.phases[0].items;
    expect(items).toHaveLength(4);
    expect(items[0].c).toBe('o11');
    expect(items[1].k === 'route' && items[1].via?.[0]).toBe('o11');
  });

  it('refuses things that are not strats', () => {
    for (const bad of [null, 1, 'x', [], {}, { v: 2, map: 'border', side: 'atk' }, { v: 1, map: 'nowhere', side: 'atk' }, { v: 1, map: 'border', side: 'both' }, { v: 1, map: 3 }])
      expect(sanitize(bad)).toBeNull();
  });

  it('drops broken items and clamps points to the floor', () => {
    const s = sample() as unknown as { phases: { items: unknown[] }[] };
    s.phases[0].items.push(
      { id: 'a', k: 'op', p: 7, at: [0.5, 0.5], floor: '2F' },             // no player 8
      { id: 'b', k: 'util', p: 0, u: 'nuke', at: [0.5, 0.5], floor: '2F' },  // unknown utility
      { id: 'c', k: 'note', p: null, at: [0.5, 0.5], floor: '9F', text: 'x' }, // unknown floor
      { id: 'd', k: 'eval', p: 0, at: [0.5, 0.5], floor: '2F' },              // unknown kind
      { id: 'd2', k: '__proto__', floor: '2F' },
      'junk',
      { id: 'e', k: 'note', p: null, at: [-3, 9], floor: '2F', text: 'edge' },
    );
    const out = sanitize(s)!;
    const last = out.phases[0].items.at(-1)!;
    expect(out.phases[0].items).toHaveLength(5);
    expect(last.k === 'note' && last.at).toEqual([0, 1]);
  });

  it('keeps one operator token per player per phase, the last one', () => {
    const s = sample();
    s.phases[0].items.push(op(0, ARCHIVES));
    const ops = sanitize(s)!.phases[0].items.filter(i => i.k === 'op');
    expect(ops).toHaveLength(1);
    expect(ops[0].k === 'op' && ops[0].at).toEqual(ARCHIVES);
  });

  it('cuts text to its limit and gives repeated or bad ids new ones', () => {
    const s = sample();
    s.name = 'x'.repeat(500);
    s.id = '<script>';
    s.phases[0].items[1].id = s.phases[0].items[0].id;
    const out = sanitize(s)!;
    expect(out.name).toHaveLength(LIMITS.name);
    expect(out.id).toMatch(/^[a-z0-9]{12}$/);
    expect(new Set(out.phases[0].items.map(i => i.id)).size).toBe(4);
  });

  it('caps phases and items, and gives a strat with none one phase', () => {
    const many = { ...sample(), phases: Array.from({ length: 20 }, () => ({ name: 'p', items: Array(LIMITS.items + 50).fill(op(0, ARCHIVES)) })) };
    const out = sanitize(many)!;
    expect(out.phases).toHaveLength(LIMITS.phases);
    expect(sanitize({ ...sample(), phases: 'none' })!.phases.map(p => p.name)).toEqual(['Setup']);
  });

  it('drops a site the map does not have, and bad times', () => {
    const out = sanitize({ ...sample(), site: '9', created: -1, updated: 'soon' })!;
    expect(out.site).toBeNull();
    expect(out.created).toBeGreaterThan(0);
    expect(out.name).toBe('Border defence, Armory / Archives');
    expect(sanitize({ ...sample(), name: '   ' })!.name).toBe('Untitled strat');
  });
});
