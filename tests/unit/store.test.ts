import { describe, expect, it } from 'vitest';
import { LocalStratStore, MemoryStorage, type KeyValueStorage } from '../../src/model/store';
import { createStrat } from '../../src/model/strat';
import { sample } from './helpers';

describe('LocalStratStore', () => {
  it('saves, lists newest first, and reads back after a reload', () => {
    const storage = new MemoryStorage();
    const store = new LocalStratStore(storage);
    const a = createStrat('bank', 'atk', null), b = sample();
    expect(store.save(a)).toBe(true);
    expect(store.save(b)).toBe(true);
    expect(store.list().map(s => s.id)).toEqual([b.id, a.id]);
    const again = new LocalStratStore(storage);
    expect(again.get(b.id)).toEqual(store.get(b.id));
  });

  it('hands out copies, so editing one changes nothing until it is saved', () => {
    const store = new LocalStratStore(new MemoryStorage());
    const s = sample();
    store.save(s);
    const copy = store.get(s.id)!;
    copy.name = 'changed';
    expect(store.get(s.id)!.name).not.toBe('changed');
    s.name = 'changed too';
    expect(store.get(s.id)!.name).not.toBe('changed too');
  });

  it('removes a strat', () => {
    const store = new LocalStratStore(new MemoryStorage());
    const s = sample();
    store.save(s);
    expect(store.remove(s.id)).toBe(true);
    expect(store.get(s.id)).toBeUndefined();
  });

  it('reads damaged or hostile saves without breaking', () => {
    for (const bad of ['not json', '{"a":1}', JSON.stringify([null, 5, { v: 1, map: 'x' }])]) {
      const storage = new MemoryStorage();
      storage.setItem(LocalStratStore.KEY, bad);
      expect(new LocalStratStore(storage).list()).toEqual([]);
    }
    const s = sample();
    const storage = new MemoryStorage();
    storage.setItem(LocalStratStore.KEY, JSON.stringify([s, s]));
    expect(new LocalStratStore(storage).list()).toHaveLength(1);
  });

  it('says so when the browser refuses to store', () => {
    const full: KeyValueStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
    const store = new LocalStratStore(full);
    expect(store.save(sample())).toBe(false);
    expect(store.remove('x')).toBe(false);
  });
});
