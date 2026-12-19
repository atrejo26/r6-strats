import { describe, expect, it } from 'vitest';
import { FileCodec, LinkCodec } from '../../src/model/codecs';
import { sample } from './helpers';

describe('LinkCodec', () => {
  const codec = new LinkCodec();
  const s = sample();
  s.notes = 'Hold Archives — don\'t peek “Fountain”';

  it('round-trips a strat, minus its local id', () => {
    const back = codec.decode(codec.encode(s))!;
    expect(back.id).not.toBe(s.id);
    expect({ ...back, id: '' }).toEqual({ ...s, id: '' });
  });

  it('carries no anchors: they are rebuilt from the map data', () => {
    const json = JSON.stringify(LinkCodec.shareable(s));
    expect(json).not.toContain('"c":');
    expect(json).not.toContain('"via":');
    expect(json).not.toContain(s.id);
  });

  it('uses only URL-safe characters and stays short', () => {
    const data = codec.encode(s);
    expect(data).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(data.length).toBeLessThan(800);
    expect(codec.link(s, 'https://example.test/')).toBe(`https://example.test/#s=${data}`);
  });

  it('finds the data in a pasted link', () => {
    expect(LinkCodec.dataOf(' https://x.test/app/#s=abc ')).toBe('abc');
    expect(LinkCodec.dataOf('s=abc')).toBe('abc');
    expect(LinkCodec.dataOf('abc')).toBe('abc');
  });

  it('returns null for damaged or hostile data', () => {
    expect(codec.decode('')).toBeNull();
    expect(codec.decode('not base64!')).toBeNull();
    expect(codec.decode('AAAA')).toBeNull();
    expect(codec.decode(codec.encode(s).slice(0, -10))).toBeNull();
    expect(codec.decode('A'.repeat(LinkCodec.MAX_DATA + 1))).toBeNull();
  });

  it('refuses a small link that inflates past the cap', async () => {
    const { deflateSync, strToU8 } = await import('fflate');
    const bomb = deflateSync(strToU8(`{"v":1,"map":"border","side":"atk","notes":"${'a'.repeat(LinkCodec.MAX_JSON)}"}`), { level: 9 });
    const data = btoa(String.fromCharCode(...bomb)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(data.length).toBeLessThan(LinkCodec.MAX_DATA);
    expect(codec.decode(data)).toBeNull();
  });
});

describe('FileCodec', () => {
  const codec = new FileCodec();

  it('round-trips a strat exactly, id and all', () => {
    const s = sample();
    expect(codec.decode(codec.encode(s))).toEqual(s);
  });

  it('refuses files that are too large, not JSON, or not strats', () => {
    expect(codec.decode('x'.repeat(FileCodec.MAX_BYTES + 1))).toBeNull();
    expect(codec.decode('{nope')).toBeNull();
    expect(codec.decode('{"v":1}')).toBeNull();
  });
});

describe('BookCodec', () => {
  it('writes many strats to one file and reads them back, or reads a single strat file', async () => {
    const { BookCodec, FileCodec } = await import('../../src/model/codecs');
    const { sample } = await import('./helpers');
    const book = new BookCodec();
    const a = sample(), b = { ...sample(), name: 'Second' };
    const back = book.decode(book.encode([a, b]));
    expect(back.map(s => s.name)).toEqual([a.name, 'Second']);
    expect(book.decode(new FileCodec().encode(a))).toHaveLength(1);
    expect(book.decode('{"kind":"r6-strats-book","strats":[{"v":2}, 5]}')).toEqual([]);
    expect(book.decode('not json')).toEqual([]);
    expect(book.decode('x'.repeat(BookCodec.MAX_BYTES + 1))).toEqual([]);
  });
});
