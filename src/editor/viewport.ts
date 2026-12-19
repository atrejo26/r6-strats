// The part of the floor on screen, in floor-image pixels: zoom about a point, pan, and keep the
// view on the floor.
export interface Box { x: number; y: number; w: number; h: number }

export class Viewport implements Box {
  static readonly MAX_ZOOM = 8;
  x = 0;
  y = 0;
  w: number;
  h: number;

  constructor(private fw: number, private fh: number) {
    this.w = fw;
    this.h = fh;
  }

  /** Shows the whole of a floor of this size. */
  fit(fw = this.fw, fh = this.fh): void {
    this.fw = fw; this.fh = fh;
    Object.assign(this, { x: 0, y: 0, w: fw, h: fh });
  }

  /** Zooms by `k` (below 1 is in) about a point, the centre by default. */
  zoom(k: number, about: [number, number] = [this.x + this.w / 2, this.y + this.h / 2]): void {
    const w = Math.min(this.fw, Math.max(this.fw / Viewport.MAX_ZOOM, this.w * k));
    const s = w / this.w;
    this.set({ x: about[0] - (about[0] - this.x) * s, y: about[1] - (about[1] - this.y) * s, w, h: this.h * s });
  }

  /** Moves to `from` shifted by (dx, dy) floor pixels. */
  panFrom(from: Box, dx: number, dy: number): void {
    this.set({ ...from, x: from.x - dx, y: from.y - dy });
  }

  snapshot(): Box {
    return { x: this.x, y: this.y, w: this.w, h: this.h };
  }

  /** The SVG viewBox for the view. */
  get viewBox(): string {
    return `${this.x} ${this.y} ${this.w} ${this.h}`;
  }

  /** A token's radius in floor pixels, so tokens stay about the same size on screen at any zoom. */
  tokenRadius(screenWidth: number): number {
    const k = this.w / (screenWidth || 800);
    return Math.max(4, Math.min(28, 12 * k)) * (k < 0.6 ? 1.2 : 1);
  }

  private set(b: Box): void {
    this.w = b.w; this.h = b.h;
    this.x = Math.min(this.fw - b.w, Math.max(0, b.x));
    this.y = Math.min(this.fh - b.h, Math.max(0, b.y));
  }
}
