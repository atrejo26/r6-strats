// The light/dark choice: dark by default, kept between visits, and safe with broken storage.
import { describe, expect, it } from 'vitest';
import { Appearance, type Theme } from '../../src/model/appearance';
import { MemoryStorage, type KeyValueStorage } from '../../src/model/store';

describe('Appearance', () => {
  it('starts dark', () => {
    expect(new Appearance(new MemoryStorage()).theme).toBe('dark');
  });

  it('keeps the choice for the next visit', () => {
    const storage = new MemoryStorage();
    const a = new Appearance(storage);
    expect(a.toggle()).toBe('light');
    expect(new Appearance(storage).theme).toBe('light');
    expect(a.toggle()).toBe('dark');
    expect(new Appearance(storage).theme).toBe('dark');
  });

  it('ignores anything else saved under its key', () => {
    const storage = new MemoryStorage();
    storage.setItem(Appearance.KEY, '<script>');
    expect(new Appearance(storage).theme).toBe('dark');
  });

  it('tells listeners about changes, not repeats, until stopped', () => {
    const a = new Appearance(new MemoryStorage());
    const seen: Theme[] = [];
    const stop = a.on(t => seen.push(t));
    a.set('light');
    a.set('light');
    a.toggle();
    stop();
    a.toggle();
    expect(seen).toEqual(['light', 'dark']);
  });

  it('still switches when storage is blocked or full', () => {
    const broken: KeyValueStorage = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('full'); },
    };
    const a = new Appearance(broken);
    expect(a.theme).toBe('dark');
    expect(a.toggle()).toBe('light');
  });
});
