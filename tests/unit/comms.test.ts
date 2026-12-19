import { describe, expect, it } from 'vitest';
import { CommsWriter, playerLabel } from '../../src/model/comms';
import { createStrat } from '../../src/model/strat';
import { sample } from './helpers';

describe('CommsWriter', () => {
  const s = sample();
  const comms = new CommsWriter(s);

  it('groups lines by player, operators first, team last', () => {
    const lines = comms.phaseLines(s.phases[0]);
    expect(lines.map(l => l.who)).toEqual(['Valkyrie', 'Mira (Bo)', 'Team']);
    expect(lines[0].parts).toEqual(['2F Office', '2F Office → Tuck → Archives']);
    expect(lines[1].parts).toEqual(['shield 2F Tuck in Archives']);
    expect(lines[2].parts).toEqual(['“hold” (2F Archives)']);
  });

  it('writes the whole strat, or one phase, as text', () => {
    const t = comms.text();
    expect(t).toContain('Border defence, Armory / Archives');
    expect(t).toContain('Border · Defence · 2F Armory / Archives');
    expect(t).toContain('Setup:');
    expect(t).toContain('Valkyrie: 2F Office');
    const empty = createStrat('bank', 'atk', null);
    empty.notes = 'go fast';
    expect(new CommsWriter(empty).text()).toContain('(nothing placed)');
    expect(new CommsWriter(empty).text()).toContain('go fast');
    expect(new CommsWriter(empty).text(0)).not.toContain('go fast');
  });

  it('leaves the floor out on request, and says nothing for an unknown map', () => {
    expect(comms.itemText(s.phases[0].items[0], false)).toBe('Office');
    expect(new CommsWriter({ ...s, map: 'nowhere' }).text()).toBe('');
    expect(new CommsWriter({ ...s, map: 'nowhere' }).itemText(s.phases[0].items[0])).toBe('');
  });

  it('labels players by operator, name, or slot', () => {
    const t = createStrat('bank', 'atk', null);
    expect(playerLabel(t, 2)).toBe('Player 3');
    t.players[2].name = 'Ana';
    expect(playerLabel(t, 2)).toBe('Ana');
    expect(playerLabel(t, null)).toBe('Team');
  });
});
