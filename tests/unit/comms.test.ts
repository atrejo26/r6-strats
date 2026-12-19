import { describe, expect, it } from 'vitest';
import { phaseLines, stratText } from '../../src/model/comms';
import { createStrat, sanitize } from '../../src/model/strat';
import { ARCHIVES, note, OFFICE, op, route, TUCK, util } from './helpers';

const s = sanitize((() => {
  const x = createStrat('border', 'def', '4');
  x.players[0].op = 'Valkyrie';
  x.players[1] = { name: 'Bo', op: 'Mira', role: '' };
  x.phases[0].items.push(
    note(null, ARCHIVES, 'hold'),
    util(1, 'shield', TUCK),
    route(0, [OFFICE, TUCK, ARCHIVES]),
    op(0, OFFICE),
  );
  return x;
})())!;

describe('comms', () => {
  it('groups lines by player, operators first, team last', () => {
    const lines = phaseLines(s, s.phases[0]);
    expect(lines.map(l => l.who)).toEqual(['Valkyrie', 'Mira (Bo)', 'Team']);
    expect(lines[0].parts).toEqual(['2F Office', '2F Office → Tuck → Archives']);
    expect(lines[1].parts).toEqual(['shield 2F Tuck in Archives']);
    expect(lines[2].parts).toEqual(['“hold” (2F Archives)']);
  });

  it('writes the whole strat as text', () => {
    const t = stratText(s);
    expect(t).toContain('Border defence, Armory / Archives');
    expect(t).toContain('Setup');
    expect(t).toContain('Valkyrie: 2F Office');
  });
});
