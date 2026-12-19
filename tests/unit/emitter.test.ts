import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../../src/editor/emitter';

describe('Emitter', () => {
  it('calls each listener once per emit, even for several of its topics', () => {
    const e = new Emitter<'a' | 'b' | 'c'>();
    const fn = vi.fn();
    const stop = e.on(['a', 'b'], fn);
    e.emit(['a', 'b'], 'x');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('x');
    e.emit('c');
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
    e.emit('a');
    expect(fn).toHaveBeenCalledTimes(1);
    e.on('a', fn);
    e.clear();
    e.emit('a');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
