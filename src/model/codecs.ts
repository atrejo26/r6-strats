// Ways a strat travels as text: inside a link, or as a file. Both decode through sanitize(), so
// whatever arrives is checked the same way, and both cap their size before doing any work.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { kindOf } from './kinds';
import type { Strat } from './strat';
import { sanitize } from './validate';

export interface StratCodec {
  encode(s: Strat): string;
  /** The strat in `text`, or null when it is damaged, too large or not a strat. */
  decode(text: string): Strat | null;
}

function toB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

/**
 * The whole strat, compressed, after "#s=" in the page's address. The part after # never
 * reaches a web server, so sharing needs no backend and uploads nothing.
 */
export class LinkCodec implements StratCodec {
  static readonly PREFIX = 's=';
  static readonly MAX_DATA = 16_000;     // characters after "s="
  static readonly MAX_JSON = 1_000_000;  // bytes once inflated

  /** What a link carries: the strat without its local id, anchors (rebuilt when opened) or pictures. */
  static shareable(s: Strat): unknown {
    const { id: _id, ...rest } = s;
    // a phase's reference picture stays on the device that imported it
    return { ...rest, phases: rest.phases.map(ph => ({ name: ph.name, items: ph.items.map(it => kindOf(it).bare(it)) })) };
  }

  encode(s: Strat): string {
    return toB64Url(deflateSync(strToU8(JSON.stringify(LinkCodec.shareable(s))), { level: 9 }));
  }

  decode(data: string): Strat | null {
    if (!data || data.length > LinkCodec.MAX_DATA || !/^[A-Za-z0-9_-]+$/.test(data)) return null;
    try {
      const raw = inflateSync(fromB64Url(data));
      if (raw.length > LinkCodec.MAX_JSON) return null;
      return sanitize({ ...JSON.parse(strFromU8(raw)), id: undefined });
    } catch {
      return null;
    }
  }

  /** The full link for a strat on the page at `base` (its address without the #). */
  link(s: Strat, base: string): string {
    return `${base}#${LinkCodec.PREFIX}${this.encode(s)}`;
  }

  /** The data in a pasted link, a hash or the data alone: "https://…/#s=…", "#s=…", "s=…", "…". */
  static dataOf(text: string): string {
    const t = text.trim();
    const i = t.indexOf(`#${LinkCodec.PREFIX}`);
    if (i >= 0) return t.slice(i + 1 + LinkCodec.PREFIX.length);
    return t.startsWith(LinkCodec.PREFIX) ? t.slice(LinkCodec.PREFIX.length) : t;
  }
}

/** A strat as a .json file: readable, and opened again exactly as it was. */
export class FileCodec implements StratCodec {
  static readonly MAX_BYTES = 2_000_000;
  static readonly TYPE = 'application/json';

  encode(s: Strat): string {
    return JSON.stringify(s, null, 1);
  }

  decode(text: string): Strat | null {
    if (text.length > FileCodec.MAX_BYTES) return null;
    try {
      return sanitize(JSON.parse(text));
    } catch {
      return null;
    }
  }
}

/** Many strats in one .json file: a backup of everything, or a deck's worth to pass round a team. */
export class BookCodec {
  static readonly KIND = 'r6-strats-book';
  static readonly MAX_BYTES = 20_000_000;
  static readonly MAX_STRATS = 1000;

  encode(strats: readonly Strat[]): string {
    return JSON.stringify({ kind: BookCodec.KIND, v: 1, strats });
  }

  /** The strats in a file: every strat in a book, or the one strat in a strat file; empty for anything else. */
  decode(text: string): Strat[] {
    if (text.length > BookCodec.MAX_BYTES) return [];
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return [];
    }
    const book = typeof raw === 'object' && raw !== null && (raw as { kind?: unknown }).kind === BookCodec.KIND ? (raw as { strats?: unknown }).strats : null;
    const list = Array.isArray(book) ? book.slice(0, BookCodec.MAX_STRATS) : [raw];
    return list.map(sanitize).filter((s): s is Strat => !!s);
  }
}
