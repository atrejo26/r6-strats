import { describe, expect, it } from 'vitest';
import { hashFor, parseRoute, type Route } from '../../src/app/routes';

describe('routes', () => {
  it('reads every address and writes it back the same', () => {
    const all: Route[] = [{ kind: 'library' }, { kind: 'edit', id: 'abc123' }, { kind: 'link', data: 'xyz' }, { kind: 'shared' }, { kind: 'team' }, { kind: 'join', data: 'abc' }, { kind: 'start', data: 'def' }];
    for (const r of all) expect(parseRoute(`#${hashFor(r)}`)).toEqual(r);
  });

  it('sends anything else to the library', () => {
    expect(parseRoute('')).toEqual({ kind: 'library' });
    expect(parseRoute('#edit=<img>')).toEqual({ kind: 'library' });
    expect(parseRoute('#elsewhere')).toEqual({ kind: 'library' });
  });
});
