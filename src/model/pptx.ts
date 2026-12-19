// Reading a slide deck (.pptx, which is what Google Slides, PowerPoint and Keynote export) into
// plain slides: each slide's title, text, speaker notes, links and main picture. It touches no
// DOM and parses no markup into a document: it reads the few XML parts it needs with patterns,
// and only ever keeps text. Sizes are checked from the zip's own headers before anything is
// inflated, and the inflater never writes past the size a header declares.
import { strFromU8, unzipSync } from 'fflate';

export interface SlideImage { name: string; type: string; bytes: Uint8Array }

export interface Slide {
  /** Its number in the deck, from 1. */
  n: number;
  title: string;
  /** The rest of its text, a line per paragraph. */
  lines: string[];
  /** The speaker notes, a line per paragraph. */
  notes: string[];
  /** Links on the slide (to a video, say), as written. */
  links: string[];
  /** The largest picture on the slide: usually the map screenshot the strat was drawn on. */
  image: SlideImage | null;
}

export interface Deck { slides: Slide[] }

export const DECK_LIMITS = {
  file: 80_000_000,     // the .pptx itself
  part: 4_000_000,      // one XML part, inflated
  image: 20_000_000,    // one picture
  total: 250_000_000,   // everything inflated
  slides: 200,
  line: 400,            // characters kept from one paragraph
} as const;

const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Text in XML back to characters: the five named entities and numeric ones. */
export function xmlText(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k[0] === '#') {
      const code = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '';
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k] ?? '';
  });
}

/**
 * Each <tag …>…</tag> element in `xml`, in order, found with indexOf so the work stays linear
 * however the file is built (an unclosed element ends the search). Elements don't nest in themselves here.
 */
export function blocks(xml: string, tag: string): string[] {
  const out: string[] = [], close = `</${tag}>`;
  for (let i = xml.indexOf(`<${tag}`); i >= 0; i = xml.indexOf(`<${tag}`, i + 1)) {
    const next = xml[i + tag.length + 1];
    if (next !== '>' && next !== ' ' && next !== '\n' && next !== '\t' && next !== '\r') continue;  // <a:pPr> is not <a:p>
    const end = xml.indexOf(close, i);
    if (end < 0) break;
    out.push(xml.slice(i, end + close.length));
    i = end;
  }
  return out;
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}="([^"]{0,2000})"`).exec(tag);
  return m ? xmlText(m[1]) : null;
};

/** The paragraphs in a run of slide XML: text runs joined, line breaks kept, empty ones dropped. */
export function paragraphs(xml: string): string[] {
  const out: string[] = [];
  for (const p of blocks(xml, 'a:p')) {
    let text = '';
    for (const m of p.matchAll(/<a:t>([^<]*)<\/a:t>|<a:t\s[^>]{0,1000}>([^<]*)<\/a:t>|<a:br\b[^>]{0,200}\/>/g)) {
      text += m[0].startsWith('<a:br') ? '\n' : xmlText(m[1] ?? m[2] ?? '');
    }
    for (const line of text.split('\n')) {
      const t = line.replace(/\s+/g, ' ').trim().slice(0, DECK_LIMITS.line);
      if (t) out.push(t);
    }
  }
  return out;
}

interface Rel { type: string; target: string; external: boolean }

/** A part's relationships by id: what each r:id points to, resolved against the part's folder. */
function rels(xml: string | undefined, folder: string): Map<string, Rel> {
  const out = new Map<string, Rel>();
  for (const tag of xml?.match(/<Relationship\s[^>]{0,1000}>/g) ?? []) {
    const id = attr(tag, 'Id'), target = attr(tag, 'Target'), type = attr(tag, 'Type') ?? '';
    if (!id || !target) continue;
    const external = attr(tag, 'TargetMode') === 'External';
    out.set(id, { type, external, target: external ? target : resolve(folder, target) });
  }
  return out;
}

/** "ppt/slides" + "../media/image1.png" = "ppt/media/image1.png". */
function resolve(folder: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = folder.split('/').filter(Boolean);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** The shapes of a slide, each as its XML, split into the title's and the rest. */
function shapes(xml: string): { title: string[]; body: string[] } {
  const title: string[] = [], body: string[] = [];
  for (const sp of [...blocks(xml, 'p:sp'), ...blocks(xml, 'p:graphicFrame')]) {
    const ph = /<p:ph\b[^>]{0,1000}>/.exec(sp)?.[0] ?? '';
    const kind = attr(ph, 'type');
    if (kind === 'sldNum' || kind === 'dt' || kind === 'ftr') continue;
    (kind === 'title' || kind === 'ctrTitle' ? title : body).push(...paragraphs(sp));
  }
  return { title, body };
}

/** Speaker notes: the notes page's body text, without its slide number. */
function notesText(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  for (const sp of blocks(xml, 'p:sp')) {
    const kind = attr(/<p:ph\b[^>]{0,1000}>/.exec(sp)?.[0] ?? '', 'type');
    if (kind === 'body' || kind === null) out.push(...paragraphs(sp));
  }
  return out;
}

const isWanted = (name: string): boolean =>
  /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml|slides\/_rels\/slide\d+\.xml\.rels|notesSlides\/notesSlide\d+\.xml|media\/[^/]+\.(png|jpe?g|gif|webp))$/i.test(name);

/** The slides of a .pptx, in deck order; null when it isn't one, or is too large to read. */
export function readDeck(bytes: Uint8Array): Deck | null {
  if (bytes.length > DECK_LIMITS.file || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return null;
  let total = 0, tooBig = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: f => {
        if (!isWanted(f.name)) return false;
        const cap = f.name.startsWith('ppt/media/') ? DECK_LIMITS.image : DECK_LIMITS.part;
        total += f.originalSize;
        if (f.originalSize > cap || total > DECK_LIMITS.total) { tooBig = true; return false; }
        return true;
      },
    });
  } catch {
    return null;
  }
  if (tooBig) return null;
  const text = (name: string): string | undefined => (files[name] ? strFromU8(files[name]) : undefined);
  const pres = text('ppt/presentation.xml');
  if (!pres) return null;
  const presRels = rels(text('ppt/_rels/presentation.xml.rels'), 'ppt');
  const order = [...pres.matchAll(/<p:sldId\s[^>]{0,1000}>/g)].map(m => presRels.get(attr(m[0], 'r:id') ?? '')?.target).filter((t): t is string => !!t);
  const slides: Slide[] = [];
  for (const path of order.slice(0, DECK_LIMITS.slides)) {
    const xml = text(path);
    if (!xml) continue;
    const file = path.split('/').pop()!;
    const folder = path.slice(0, -file.length - 1);
    const r = rels(text(`${folder}/_rels/${file}.rels`), folder);
    const { title, body } = shapes(xml);
    const links = [...new Set([...xml.matchAll(/<a:hlinkClick\s[^>]{0,1000}>/g)]
      .map(m => r.get(attr(m[0], 'r:id') ?? ''))
      .filter((x): x is Rel => !!x && x.external).map(x => x.target))];
    // also links written out as text
    for (const line of [...title, ...body]) for (const m of line.matchAll(/https?:\/\/[^\s<>"]+/g)) if (!links.includes(m[0])) links.push(m[0]);
    let image: SlideImage | null = null;
    for (const m of xml.matchAll(/<a:blip\s[^>]{0,1000}>/g)) {
      const target = r.get(attr(m[0], 'r:embed') ?? '')?.target ?? '';
      const data = files[target], ext = target.split('.').pop()?.toLowerCase() ?? '';
      if (data && IMAGE_TYPES[ext] && (!image || data.length > image.bytes.length)) image = { name: target.split('/').pop()!, type: IMAGE_TYPES[ext], bytes: data };
    }
    const notesPath = [...r.values()].find(x => x.type.endsWith('/notesSlide'))?.target;
    slides.push({ n: slides.length + 1, title: title.join(' ').slice(0, DECK_LIMITS.line), lines: body, notes: notesText(notesPath && text(notesPath)), links, image });
  }
  return { slides };
}
