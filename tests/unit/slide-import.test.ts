// Turning a deck into strats: reading each slide's map, side, site and operators, grouping slides
// into strats with a phase each, and keeping every word and video link.
import { describe, expect, it } from 'vitest';
import { getMap } from '../../src/data/maps';
import type { Deck, Slide } from '../../src/model/pptx';
import { buildStrats, deckFromImages, fold, planImport, readSlide } from '../../src/model/slide-import';
import { PNG } from './deck';

const slide = (n: number, title: string, lines: string[] = [], extra: Partial<Slide> = {}): Slide => ({ n, title, lines, notes: [], links: [], image: null, ...extra });

const DECK: Deck = {
  slides: [
    slide(1, 'Team playbook', ['Season strats']),
    slide(2, 'BORDER'),
    slide(3, 'Armory / Archives setup', ['Valkyrie cams', 'Mira wall', 'Jager on site'], { image: { name: 'a.png', type: 'image/png', bytes: PNG } }),
    slide(4, 'Round start', ['Hold Archives'], { notes: ['Watch Customs'], links: ['https://youtu.be/dQw4w9WgXcQ?t=5', 'https://r6calls.com', 'https://youtu.be/dQw4w9WgXcQ'] }),
    slide(5, 'Supply / Customs defense', ['Smoke', 'Kapkan']),
    slide(6, 'Attack: Workshop / Vent execute', ['Thermite hard breach', 'Thatcher', 'Twitch drone']),
    slide(7, 'Kafe Dostoyevsky'),
    slide(8, 'Cocktail / Bar retake', ['Rook armor']),
  ],
};

describe('reading a slide', () => {
  it('folds case and accents, and leaves links out of the words', () => {
    expect(fold('Jäger, Nøkk https://twitch.tv/x CAPITÃO')).toBe('jager, nokk   capitao');
  });

  it('finds the map, side, site and operators a slide names', () => {
    const border = getMap('border')!;
    expect(readSlide(DECK.slides[2], border)).toEqual({ map: null, side: 'def', site: '4', ops: ['Jäger', 'Mira', 'Valkyrie'], header: false });
    expect(readSlide(DECK.slides[1], null)).toMatchObject({ map: 'border', header: true });
    expect(readSlide(DECK.slides[5], border)).toMatchObject({ side: 'atk', site: '2', ops: ['Thatcher', 'Thermite', 'Twitch'] });
    expect(readSlide(slide(1, 'Bank or Border?'), null).map).toBeNull();
    expect(readSlide(slide(1, 'Nighthaven Kitchen / Cafe'), null)).toMatchObject({ map: 'nighthaven', site: '2' });
    // one room is enough in the title, not in the text
    expect(readSlide(slide(1, 'Archives'), border).site).toBe('4');
    expect(readSlide(slide(1, 'Notes', ['Archives']), border).site).toBeNull();
  });
});

describe('planning an import', () => {
  const plan = planImport(DECK);

  it('groups slides by map, side and site, skipping section headers', () => {
    expect(plan.map(p => [p.map, p.side, p.site, p.slides, p.include])).toEqual([
      ['border', 'def', null, [1], false],   // before any map: a guess, left out until checked
      ['border', 'def', '4', [3, 4], true],
      ['border', 'def', '1', [5], true],
      ['border', 'atk', '2', [6], true],
      ['kafe', 'def', '1', [8], true],
    ]);
    expect(plan[1].name).toBe('Armory / Archives setup');
    expect(plan[0].found).toBe(false);
  });

  it('starts a new strat once a strat has as many phases as allowed', () => {
    // the first slide is only a title: it sets the map and site, and isn't a phase
    const long: Deck = { slides: [slide(1, 'Bank CEO / Lounge'), ...Array.from({ length: 10 }, (_, i) => slide(i + 2, `Phase ${i}`, ['go']))] };
    expect(planImport(long).map(p => [p.site, p.slides.length])).toEqual([['1', 8], ['1', 2]]);
  });

  it('names a strat by where it is when its first slide has no title', () => {
    expect(planImport({ slides: [slide(1, '', ['Bank', 'CEO / Lounge', 'Smoke'])] })[0].name).toBe('Bank defence, CEO / Lounge');
  });
});

describe('building strats from a plan', () => {
  it('makes a phase per slide, with its picture, words, videos and operators', () => {
    const plan = planImport(DECK);
    const strats = buildStrats(plan, DECK, new Map([[3, 'pic1']]));
    expect(strats).toHaveLength(4);
    const [archives] = strats;
    expect(archives.phases.map(p => [p.name, p.ref])).toEqual([['Armory / Archives setup', 'pic1'], ['Round start', undefined]]);
    expect(archives.players.map(p => p.op)).toEqual(['Jäger', 'Mira', 'Valkyrie', '', '']);
    expect(archives.notes).toContain('Slide 4: Round start\nHold Archives\nNotes:\nWatch Customs');
    expect(archives.videos).toHaveLength(1);
    expect(archives.videos[0]).toMatchObject({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', start: 5, title: 'Round start' });
    expect(strats[2].players[0].op).toBe('Thatcher');
  });

  it('imports what the person corrected, and cuts long notes', () => {
    const plan = planImport(DECK);
    plan[0] = { ...plan[0], include: true, map: 'bank', side: 'atk', name: 'Intro' };
    const long: Deck = { slides: [{ ...DECK.slides[0], lines: Array(200).fill('x'.repeat(60)) }, ...DECK.slides.slice(1)] };
    const strats = buildStrats(plan, long);
    expect(strats[0]).toMatchObject({ name: 'Intro', map: 'bank', side: 'atk' });
    expect(strats[0].notes).toHaveLength(4000);
    expect(strats[0].notes.endsWith('…')).toBe(true);
    expect(buildStrats([{ ...plan[0], slides: [99] }], DECK)).toEqual([]);
  });

  it('turns pictures into a deck titled by file name', () => {
    const deck = deckFromImages([{ name: 'bank_ceo-setup.png', type: 'image/png', bytes: PNG }]);
    expect(deck.slides[0]).toMatchObject({ n: 1, title: 'bank ceo setup' });
    expect(planImport(deck)[0]).toMatchObject({ map: 'bank', include: true });
  });
});
