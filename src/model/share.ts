// Share links: the whole strat, compressed, after the # of the page's address. The
// part after # never reaches a web server, so sharing needs no backend.
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { sanitize, type Strat } from './strat';

export const LINK_PREFIX = 's=';
const MAX_LINK = 16000;      // characters after "s="
const MAX_JSON = 1_000_000;  // bytes once inflated

function toB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

/** What a link carries: the strat minus its local id and anchors (rebuilt on open). */
export function shareable(s: Strat): unknown {
  const { id: _id, ...rest } = structuredClone(s);
  for (const ph of rest.phases) for (const it of ph.items) { delete it.c; if (it.k === 'route') delete it.via; }
  return rest;
}

export function encode(s: Strat): string {
  return toB64Url(deflateSync(strToU8(JSON.stringify(shareable(s))), { level: 9 }));
}

/** The strat in a link's data, or null if it is damaged, too large or not a strat. */
export function decode(data: string): Strat | null {
  if (!data || data.length > MAX_LINK || !/^[A-Za-z0-9_-]+$/.test(data)) return null;
  try {
    const raw = inflateSync(fromB64Url(data));
    if (raw.length > MAX_JSON) return null;
    return sanitize({ ...JSON.parse(strFromU8(raw)), id: undefined });
  } catch {
    return null;
  }
}

export function linkFor(s: Strat, base = location.href.split('#')[0]): string {
  return `${base}#${LINK_PREFIX}${encode(s)}`;
}
