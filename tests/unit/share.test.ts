import { describe, expect, it } from 'vitest';
import { decode, encode, linkFor } from '../../src/model/share';
import { createStrat, sanitize } from '../../src/model/strat';
import { ARCHIVES, OFFICE, op, route, TUCK } from './helpers';

describe('share links', () => {
  const s = sanitize((() => {
    const x = createStrat('border', 'def', '4');
    x.players[0] = { name: 'Ana', op: 'Valkyrie', role: 'Roam' };
    x.notes = 'Hold Archives — don\'t peek “Fountain”';
    x.phases[0].items.push(op(0, OFFICE), route(0, [OFFICE, TUCK, ARCHIVES]));
    return x;
  })())!;

  it('round-trips a strat, minus its local id', () => {
    const back = decode(encode(s))!;
    expect(back.id).not.toBe(s.id);
    expect({ ...back, id: '' }).toEqual({ ...s, id: '' });
  });

  it('uses only URL-safe characters and stays short', () => {
    const data = encode(s);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(data.length).toBeLessThan(800);
    expect(linkFor(s, 'https://example.test/')).toBe(`https://example.test/#s=${data}`);
  });

  it('returns null for damaged or hostile data', () => {
    expect(decode('')).toBeNull();
    expect(decode('not base64!')).toBeNull();
    expect(decode('AAAA')).toBeNull();
    expect(decode(encode(s).slice(0, -10))).toBeNull();
    expect(decode('A'.repeat(20000))).toBeNull();
  });
});
