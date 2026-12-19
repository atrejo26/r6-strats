// Reading .pptx decks: slides in deck order, their text, notes, links and largest picture, and
// refusing files that aren't decks or would take too much memory to open.
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { blocks, DECK_LIMITS, paragraphs, readDeck, xmlText } from '../../src/model/pptx';
import { fakeDeck, PNG } from './deck';

describe('readDeck', () => {
  it('reads slides in deck order, with titles, text, tables, notes, links and the largest picture', () => {
    const deck = readDeck(fakeDeck([
      { title: 'BORDER' },
      { title: 'Armory / Archives setup', body: ['Valk cams in Archives', 'Mira on Armory wall'], notes: ['Rotate if they hit Customs'], link: 'https://youtu.be/dQw4w9WgXcQ?t=10', image: PNG },
      { title: 'Retake', table: ['Who', 'Where'], body: ['Watch https://streamable.com/abc12x for timing'] },
    ]))!;
    expect(deck.slides.map(s => s.title)).toEqual(['BORDER', 'Armory / Archives setup', 'Retake']);
    const s = deck.slides[1];
    expect(s.n).toBe(2);
    expect(s.lines).toEqual(['Valk cams in Archives', 'Mira on Armory wall']);
    expect(s.notes).toEqual(['Rotate if they hit Customs']);
    expect(s.links).toEqual(['https://youtu.be/dQw4w9WgXcQ?t=10']);
    expect(s.image).toEqual({ name: 'image2.png', type: 'image/png', bytes: PNG });
    expect(deck.slides[0]).toMatchObject({ lines: [], notes: [], links: [], image: null });
    expect(deck.slides[2].lines).toEqual(['Watch https://streamable.com/abc12x for timing', 'Who', 'Where']);
    expect(deck.slides[2].links).toEqual(['https://streamable.com/abc12x']);
  });

  it('refuses what is not a deck, and decks too large to open', () => {
    expect(readDeck(strToU8('not a zip'))).toBeNull();
    expect(readDeck(Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]))).toBeNull();
    expect(readDeck(zipSync({ 'word/document.xml': strToU8('<w/>') }))).toBeNull();
    const huge = zipSync({ 'ppt/presentation.xml': new Uint8Array(DECK_LIMITS.part + 1) }, { level: 9 });
    expect(huge.length).toBeLessThan(100_000);  // a small file that would inflate past the limit
    expect(readDeck(huge)).toBeNull();
    expect(readDeck(new Uint8Array(DECK_LIMITS.file + 1))).toBeNull();
  });

  it('skips slides the deck lists but does not have, and stops at the slide limit', () => {
    const bytes = zipSync({
      'ppt/presentation.xml': strToU8('<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId1"/><p:sldId id="2" r:id="rId9"/><p:sldId id="3" r:id="rId2"/></p:sldIdLst></p:presentation>'),
      'ppt/_rels/presentation.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="slides/slide1.xml"/><Relationship Id="rId2" Target="/ppt/slides/slide2.xml"/></Relationships>'),
      'ppt/slides/slide2.xml': strToU8('<p:sld><p:sp><p:nvSpPr><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr><a:p><a:r><a:t>Only</a:t></a:r></a:p></p:sp></p:sld>'),
    });
    expect(readDeck(bytes)!.slides.map(s => [s.n, s.title])).toEqual([[1, 'Only']]);
    const many = readDeck(fakeDeck(Array.from({ length: DECK_LIMITS.slides + 3 }, (_, i) => ({ title: `S${i}` }))))!;
    expect(many.slides).toHaveLength(DECK_LIMITS.slides);
  });
});

describe('reading slide XML as text only', () => {
  it('decodes entities, and never more than characters', () => {
    expect(xmlText('a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos; &#233; &#x1F600; &#0; &#xD800; &bogus;')).toBe('a & b <c> "d" \'e\' é 😀   &bogus;');
  });

  it('joins runs into paragraphs, keeps line breaks, and drops empty ones', () => {
    expect(paragraphs('<a:p><a:r><a:t>Hold </a:t></a:r><a:r><a:t xml:space="preserve">  Archives</a:t></a:r><a:br/><a:r><a:t>then rotate</a:t></a:r></a:p><a:p></a:p><a:pPr/>'))
      .toEqual(['Hold Archives', 'then rotate']);
    expect(paragraphs(`<a:p><a:t>${'x'.repeat(1000)}</a:t></a:p>`)[0]).toHaveLength(DECK_LIMITS.line);
  });

  it('finds elements in linear time, and stops at one left open', () => {
    expect(blocks('<a:p>1</a:p><a:pPr/><a:p x="1">2</a:p>', 'a:p')).toEqual(['<a:p>1</a:p>', '<a:p x="1">2</a:p>']);
    const hostile = '<p:sp>'.repeat(200_000);
    const t = performance.now();
    expect(blocks(hostile, 'p:sp')).toEqual([]);
    expect(performance.now() - t).toBeLessThan(500);
  });
});
