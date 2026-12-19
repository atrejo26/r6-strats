// Pictures kept on this device: the slides a strat was imported from, shown beside the board to
// redraw them on the map. They're too large for links and the team book, so they stay where they
// were imported, and phases name them by id (Phase.ref). The browser's store is picked in
// src/app/main.ts; tests and blocked browsers use MemoryAssets.
import { newId } from './parse';
import type { Strat } from './strat';

export interface StoredImage { type: string; bytes: Uint8Array }

export const IMAGE_LIMITS = { bytes: 4_000_000, types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] } as const;

/** Whether a picture may be kept: a known image type, not too large. */
export const keepable = (img: StoredImage): boolean =>
  (IMAGE_LIMITS.types as readonly string[]).includes(img.type) && img.bytes.length > 0 && img.bytes.length <= IMAGE_LIMITS.bytes;

export interface AssetStore {
  /** Keeps a picture; its new id, or null when it can't be kept. */
  put(img: StoredImage): Promise<string | null>;
  get(id: string): Promise<StoredImage | null>;
  /** Removes every picture whose id isn't in `keep`; how many went. */
  prune(keep: ReadonlySet<string>): Promise<number>;
}

/** The pictures the strats use. */
export function refsIn(strats: readonly Strat[]): Set<string> {
  return new Set(strats.flatMap(s => s.phases.flatMap(p => (p.ref ? [p.ref] : []))));
}

export class MemoryAssets implements AssetStore {
  private readonly data = new Map<string, StoredImage>();

  async put(img: StoredImage): Promise<string | null> {
    if (!keepable(img)) return null;
    const id = newId();
    this.data.set(id, { type: img.type, bytes: img.bytes.slice() });
    return id;
  }

  async get(id: string): Promise<StoredImage | null> {
    return this.data.get(id) ?? null;
  }

  async prune(keep: ReadonlySet<string>): Promise<number> {
    let n = 0;
    for (const id of [...this.data.keys()]) if (!keep.has(id)) { this.data.delete(id); n++; }
    return n;
  }
}
