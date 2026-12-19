// Every kind of item answers the same questions. A new kind in KINDS needs a sample here, or the
// first test fails.
import { describe, expect, it } from 'vitest';
import { isItemKey, kindOf, KINDS } from '../../src/model/kinds';
import type { Item, ItemKey } from '../../src/model/strat';
import { ARCHIVES, border, note, OFFICE, op, route, TUCK, util, video, WALL } from './helpers';

const { ix } = border();

const SAMPLES: { [K in ItemKey]: Extract<Item, { k: K }> } = {
  op: op(0, OFFICE),
  route: route(0, [OFFICE, TUCK, ARCHIVES]),
  util: util(1, 'reinforce', WALL),
  note: note(null, ARCHIVES, 'hold'),
  video: video(2, OFFICE, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Office smoke', 75),
};

describe('item kinds', () => {
  it('has a sample for every kind', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(KINDS).sort());
    expect(isItemKey('op')).toBe(true);
    expect(isItemKey('toString')).toBe(false);
  });

  for (const [k, sample] of Object.entries(SAMPLES) as [ItemKey, Item][]) {
    describe(k, () => {
      const kind = kindOf(sample);

      it('reads back what it wrote', () => {
        const raw = JSON.parse(JSON.stringify(sample));
        expect(kind.parse(raw, { id: sample.id, floor: sample.floor })).toEqual(sample);
      });

      it('refuses a broken copy', () => {
        expect(kind.parse({ k }, { id: 'x', floor: '2F' })).toBeNull();
      });

      it('sits in a callout and reads as text', () => {
        expect(kind.anchors(sample, ix).length).toBeGreaterThan(0);
        expect(kind.describe(sample, ix, '2F ')).toMatch(/2F /);
        expect(kind.title(sample)).toBeTruthy();
        expect(kind.label).toBeTruthy();
      });

      it('moves without leaving the floor, and without changing the original', () => {
        const before = JSON.stringify(sample);
        const moved = kind.moved(sample, 5, -5);
        expect(JSON.stringify(sample)).toBe(before);
        for (const [x, y] of kind.points(moved)) expect([x, y]).toEqual([1, 0]);
      });

      it('records its anchors, and drops them when bare', () => {
        const copy = structuredClone(sample);
        kind.anchor(copy, ix);
        expect(kind.anchorIds(copy).length).toBeGreaterThan(0);
        const bare = kind.bare(copy);
        expect(kind.anchorIds(bare)).toEqual([]);
        expect(copy.c).toBeDefined();
      });
    });
  }

  it('keeps one operator per player and lets other items repeat', () => {
    expect(KINDS.op.uniqueKey(SAMPLES.op)).toBe('op:0');
    expect(KINDS.note.uniqueKey(SAMPLES.note)).toBeNull();
  });

  it('reads utility by its kind and the rooms a wall gadget is between', () => {
    expect(KINDS.util.title(SAMPLES.util)).toBe('Reinforce');
    expect(KINDS.util.describe(SAMPLES.util, ix, '')).toMatch(/^reinforce (Fountain \/ Office|Office \/ Fountain)$/);
    expect(KINDS.util.describe(util(0, 'shield', TUCK), ix, '')).toBe('shield Tuck in Archives');
    expect(KINDS.util.parse({ u: 'nuke', at: [0.5, 0.5] }, { id: 'x', floor: '2F' })).toBeNull();
  });

  it('reads a video by its title and start, and links only videos', () => {
    expect(KINDS.video.describe(SAMPLES.video, ix, '2F ')).toBe('▶ Office smoke from 1:15 (2F Office)');
    expect(KINDS.video.describe({ ...SAMPLES.video, title: '', start: 0 }, ix, '')).toBe('▶ YouTube (Office)');
    expect(KINDS.video.video(SAMPLES.video)).toBe(SAMPLES.video);
    expect(KINDS.note.video(SAMPLES.note)).toBeNull();
    expect(KINDS.video.parse({ at: [0.5, 0.5], url: 'javascript:alert(1)' }, { id: 'x', floor: '2F' })).toBeNull();
    // the stored link is normalised, and its start kept apart from it
    expect(KINDS.video.parse({ at: [0.5, 0.5], url: 'youtu.be/dQw4w9WgXcQ?t=42', title: 7 }, { id: 'x', floor: '2F' }))
      .toEqual({ id: 'x', floor: '2F', k: 'video', p: null, at: [0.5, 0.5], url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 42, title: '' });
  });

  it('reads a short route as a move', () => {
    expect(KINDS.route.describe(route(0, [OFFICE, [0.6976, 0.4038]]), ix, '')).toBe('move Office');
    expect(KINDS.route.parse({ pts: Array(65).fill([0.5, 0.5]) }, { id: 'x', floor: '2F' })).toBeNull();
  });
});
