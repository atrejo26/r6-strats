import { describe, expect, it } from 'vitest';
import { keepable, MemoryAssets, refsIn } from '../../src/model/assets';
import { sample } from './helpers';

describe('pictures kept on this device', () => {
  it('keeps known image types under the size limit, and prunes what no strat uses', async () => {
    const store = new MemoryAssets();
    const png = { type: 'image/png', bytes: Uint8Array.from([1, 2, 3]) };
    const id = (await store.put(png))!;
    expect(id).toMatch(/^[a-z0-9]{12}$/);
    expect(await store.get(id)).toEqual(png);
    expect(await store.put({ type: 'image/svg+xml', bytes: png.bytes })).toBeNull();
    expect(await store.put({ type: 'image/png', bytes: new Uint8Array(0) })).toBeNull();
    expect(keepable({ type: 'image/jpeg', bytes: new Uint8Array(4_000_001) })).toBe(false);
    const other = (await store.put(png))!;
    const s = sample();
    s.phases[0].ref = id;
    expect(refsIn([s])).toEqual(new Set([id]));
    expect(await store.prune(refsIn([s]))).toBe(1);
    expect(await store.get(other)).toBeNull();
    expect(await store.get(id)).not.toBeNull();
  });
});
