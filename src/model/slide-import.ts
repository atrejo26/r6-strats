// Turning slides into strats. A team's deck usually runs map by map, a slide per site or per
// phase, with the site and the operators written on it. This reads each slide's words for the
// map, side, site and operators, groups the slides that belong together into strats (each slide
// a phase), and keeps every word in the strat's notes, so nothing written is lost. The result is
// a plan the person checks and corrects before anything is saved; buildStrats then makes the
// strats, and they go through sanitize() like anything else from outside.
import { ATTACKERS, DEFENDERS, type Side } from '../data/catalog';
import { getMap, MAPS, type GameMap } from '../data/maps';
import { LIMITS, PLAYERS } from './limits';
import type { Deck, Slide, SlideImage } from './pptx';
import { createStrat, sideName, type Strat } from './strat';
import { sanitize } from './validate';
import { Video, WebLink } from './video';

export interface PlannedStrat {
  name: string;
  map: string;
  side: Side;
  site: string | null;
  /** The slides that become its phases, by number. */
  slides: number[];
  /** Whether to import it: off when the map couldn't be told. */
  include: boolean;
  /** Whether the map was read from the slides (false: it's a guess to check). */
  found: boolean;
}

/** Lower case, accents gone ("Jäger" → "jager", "Nøkk" → "nokk"), links taken out. */
export const fold = (s: string): string =>
  s.replace(/https?:\/\/\S+/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').toLowerCase();

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (w: string) => new RegExp(`(?:^|[^a-z0-9])${escape(fold(w))}(?:[^a-z0-9]|$)`);
const count = (text: string, re: RegExp) => (re.test(text) ? 1 : 0);

/** Other names people write for a map. "Cafe" isn't one: Nighthaven has a Cafe site. */
const MAP_ALIASES: Record<string, string[]> = {
  clubhouse: ['club house'],
  kafe: ['kafe dostoyevsky'],
  nighthaven: ['nighthaven labs', 'nhl'],
};

const MAP_WORDS = MAPS.map(m => ({ id: m.id, res: [m.name, m.id, ...(MAP_ALIASES[m.id] ?? [])].map(word) }));
const SIDE_WORDS: Record<Side, RegExp[]> = {
  atk: ['attack', 'attacking', 'attacker', 'attackers', 'atk', 'offense', 'offence', 'execute', 'plant', 'post-plant', 'post plant'].map(word),
  def: ['defense', 'defence', 'defending', 'defender', 'defenders', 'def', 'setup', 'set up', 'retake', 'anchor'].map(word),
};
const OPS: Record<Side, { name: string; re: RegExp }[]> = {
  atk: ATTACKERS.map(name => ({ name, re: word(name) })),
  def: DEFENDERS.map(name => ({ name, re: word(name) })),
};

export interface SlideReading { map: string | null; side: Side | null; site: string | null; ops: string[]; header: boolean }

/** All of a slide's words, folded; the title counts twice. */
const words = (s: Slide): string => fold([s.title, s.title, ...s.lines, ...s.notes].join('\n'));

/** The map, side, site and operators a slide's words name, where they name one. */
export function readSlide(s: Slide, context: GameMap | null): SlideReading {
  const text = words(s);
  const maps = MAP_WORDS.map(m => ({ id: m.id, n: m.res.reduce((a, re) => a + count(text, re), 0) })).filter(m => m.n).sort((a, b) => b.n - a.n);
  const map = maps.length && (maps.length === 1 || maps[0].n > maps[1].n) ? getMap(maps[0].id)! : null;
  const ops = (side: Side) => OPS[side].filter(o => o.re.test(text)).map(o => o.name);
  const atk = ops('atk'), def = ops('def');
  const lean = SIDE_WORDS.atk.reduce((a, re) => a + count(text, re), 0) + atk.length - SIDE_WORDS.def.reduce((a, re) => a + count(text, re), 0) - def.length;
  const side: Side | null = lean > 0 ? 'atk' : lean < 0 ? 'def' : null;
  const on = map ?? context;
  let site: string | null = null;
  if (on) {
    // a site is named by both its rooms ("Armory / Archives"), or one of them in the title
    const title = fold(s.title);
    const scored = on.sites.map(st => {
      const rooms = st.name.split('/').map(r => word(r.trim()));
      return { id: st.id, n: rooms.reduce((a, re) => a + count(text, re), 0) + (rooms.some(re => re.test(title)) ? 0.5 : 0) };
    }).sort((a, b) => b.n - a.n);
    if (scored[0] && scored[0].n >= 1.5 && scored[0].n > (scored[1]?.n ?? 0)) site = scored[0].id;
  }
  const header = !s.lines.length && !s.notes.length && !s.image;
  return { map: map?.id ?? null, side, site, ops: side === 'def' ? def : side === 'atk' ? atk : [...atk, ...def], header };
}

/**
 * Groups a deck's slides into strats. The map, side and site carry on from slide to slide until
 * a slide names another; a slide with only a title (a section header) sets them without becoming
 * a phase. A strat ends when the map, side or site changes, or it has as many phases as allowed.
 */
export function planImport(deck: Deck): PlannedStrat[] {
  const plan: PlannedStrat[] = [];
  let map: GameMap | null = null, side: Side = 'def', site: string | null = null;
  for (const s of deck.slides) {
    const r = readSlide(s, map);
    const next: GameMap | null = r.map ? getMap(r.map)! : map;
    if (next !== map) { site = null; side = r.side ?? 'def'; }
    map = next;
    side = r.side ?? side;
    site = r.site ?? site;
    if (r.header) continue;
    const last = plan[plan.length - 1];
    const id = map?.id ?? MAPS[0].id;
    if (last && last.map === id && last.side === side && last.site === site && last.found === !!map && last.slides.length < LIMITS.phases) {
      last.slides.push(s.n);
      continue;
    }
    const where = map ? `${map.name} ${sideName(side).toLowerCase()}${site ? `, ${map.sites.find(x => x.id === site)!.name}` : ''}` : `Slide ${s.n}`;
    plan.push({ name: (s.title || where).slice(0, LIMITS.name), map: id, side, site, slides: [s.n], include: !!map, found: !!map });
  }
  return plan;
}

/** A deck made of pictures (screenshots of old strats): a slide each, titled by its file name. */
export function deckFromImages(images: SlideImage[]): Deck {
  return { slides: images.map((image, i) => ({ n: i + 1, title: image.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim(), lines: [], notes: [], links: [], image })) };
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * The strats a checked plan describes. Each slide is a phase named by its title, with its picture
 * as the phase's reference (`refs`: slide number to a stored picture's id), its words in the notes,
 * its video links in the strat's videos, and the operators it names in the player slots.
 */
export function buildStrats(plan: readonly PlannedStrat[], deck: Deck, refs: ReadonlyMap<number, string> = new Map()): Strat[] {
  const byN = new Map(deck.slides.map(s => [s.n, s]));
  const out: Strat[] = [];
  for (const p of plan) {
    const slides = p.slides.map(n => byN.get(n)).filter((s): s is Slide => !!s).slice(0, LIMITS.phases);
    if (!p.include || !slides.length) continue;
    const s = createStrat(p.map, p.side, p.site, p.name);
    s.phases = slides.map(sl => ({ name: (sl.title || `Slide ${sl.n}`).slice(0, LIMITS.phaseName), items: [], ref: refs.get(sl.n) }));
    const ops = [...new Set(slides.flatMap(sl => readSlide(sl, getMap(p.map) ?? null).ops))].filter(o => OPS[p.side].some(x => x.name === o));
    ops.slice(0, PLAYERS).forEach((op, i) => { s.players[i].op = op; });
    s.notes = cut(slides.map(sl => [`Slide ${sl.n}${sl.title ? `: ${sl.title}` : ''}`, ...sl.lines, ...(sl.notes.length ? ['Notes:', ...sl.notes] : [])].join('\n')).join('\n\n'), LIMITS.notes);
    const seen = new Set<string>();
    s.videos = slides.flatMap(sl => sl.links.map(l => ({ v: Video.read(l), title: sl.title }))).flatMap(({ v, title }) => {
      if (!v || v.provider instanceof WebLink || seen.has(v.url)) return [];
      seen.add(v.url);
      return [{ id: '', url: v.url, start: v.start, title: title.slice(0, LIMITS.videoTitle) }];
    }).slice(0, LIMITS.videos);
    const clean = sanitize(JSON.parse(JSON.stringify(s)));
    if (clean) out.push(clean);
  }
  return out;
}
