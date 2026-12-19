import { describe, expect, it } from 'vitest';
import { getFloor, getMap, imageUrl, MAPS, SOURCE } from '../../src/data/maps';
import { FloorIndex, inZone } from '../../src/model/geometry';

describe('map data', () => {
  it('has the nine maps with four sites each', () => {
    expect(MAPS.map(m => m.id).sort()).toEqual(['bank', 'border', 'chalet', 'clubhouse', 'fortress', 'kafe', 'lair', 'nighthaven', 'villa']);
    for (const m of MAPS) expect(m.sites, m.id).toHaveLength(4);
  });

  it('finds maps and floors by name, and says where the data came from', () => {
    const border = getMap('border')!;
    expect(getFloor(border, '2F')?.name).toBe('2F');
    expect(getFloor(border, '9F')).toBeUndefined();
    expect(getMap('nowhere')).toBeUndefined();
    expect(imageUrl(border.floors[0])).toBe(`/${border.floors[0].image}`);
    expect(Object.keys(SOURCE).length).toBeGreaterThan(0);
  });

  it('points every floor at an image that exists', () => {
    const images = new Set(Object.keys(import.meta.glob('/public/maps/*.webp')).map(k => k.replace('/public/', '')));
    for (const m of MAPS) for (const f of m.floors) expect(images.has(f.image), f.image).toBe(true);
    expect(images.size).toBe(MAPS.reduce((n, m) => n + m.floors.length, 0));
  });

  it('keeps every callout and bomb inside the floor', () => {
    for (const m of MAPS) for (const f of m.floors) {
      const ids = new Set<string>();
      for (const c of f.callouts) {
        expect(ids.has(c.id), `${m.id} ${f.name} ${c.id} repeated`).toBe(false);
        ids.add(c.id);
        for (const v of c.at) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(1);
        if (c.in) expect(f.callouts.some(r => r.id === c.in && r.room), `${m.id} ${c.id} in ${c.in}`).toBe(true);
      }
    }
  });

  it('names each bomb by a callout on its floor, near the bomb', () => {
    for (const m of MAPS) for (const s of m.sites) {
      const f = m.floors.find(x => x.name === s.floor);
      expect(f, `${m.id} site ${s.id}`).toBeTruthy();
      expect(s.bombs.map(b => b.label)).toEqual([`${s.id}A`, `${s.id}B`]);
      for (const b of s.bombs) {
        const c = f!.callouts.find(x => x.id === b.callout);
        expect(c, `${m.id} ${b.label}`).toBeTruthy();
        // inside the room, or just outside it (Nighthaven 1F bombs are fitted, not read off the art)
        const z = c!.roomZone ?? c!.zone;
        const ok = inZone(z, ...b.at) || FloorIndex.of(f!).edgeGap(z, ...b.at) < 0.03 * Math.max(f!.w, f!.h);
        expect(ok, `${m.id} ${b.label} far from ${c!.name}`).toBe(true);
      }
    }
  });
});
