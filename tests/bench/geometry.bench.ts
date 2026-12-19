// How fast the lookups the editor runs on every pointer move and every comms line are.
// `npm run bench` prints the numbers; compare before and after a change to geometry.ts.
import { bench, describe } from 'vitest';
import { getFloor, getMap, type Pt } from '../../src/data/maps';
import { inZone, FloorIndex } from '../../src/model/geometry';
import { CommsWriter } from '../../src/model/comms';
import { createStrat } from '../../src/model/strat';

const floor = getFloor(getMap('border')!, '2F')!;
const ix = FloorIndex.of(floor);
const points: Pt[] = Array.from({ length: 1000 }, (_, i) => [(i * 37 % 1000) / 1000, (i * 61 % 1000) / 1000]);

describe('which callout a point is in', () => {
  bench('every polygon', () => { for (const [x, y] of points) floor.callouts.find(c => inZone(c.zone, x, y)); });
  bench('FloorIndex (boxes first)', () => { for (const [x, y] of points) ix.calloutAt(x, y); });
});

describe('describing a point', () => {
  bench('FloorIndex.describe x1000', () => { for (const p of points) ix.describe(p); });
});

describe('comms for a full phase', () => {
  const s = createStrat('border', 'def', '4');
  for (let i = 0; i < 40; i++) s.phases[0].items.push({ id: `u${i}`, k: 'util', p: i % 5, u: 'reinforce', at: points[i * 7], floor: '2F' });
  for (let i = 0; i < 10; i++) s.phases[0].items.push({ id: `r${i}`, k: 'route', p: i % 5, pts: [points[i], points[i + 100], points[i + 200]], floor: '2F' });
  bench('40 gadgets and 10 routes', () => { new CommsWriter(s).phaseLines(s.phases[0]); });
});
