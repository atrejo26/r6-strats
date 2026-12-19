import { describe, expect, it } from 'vitest';
import { Viewport } from '../../src/editor/viewport';

describe('Viewport', () => {
  it('zooms about a point and stays on the floor', () => {
    const v = new Viewport(1000, 800);
    expect(v.viewBox).toBe('0 0 1000 800');
    v.zoom(0.5, [0, 0]);
    expect(v.snapshot()).toEqual({ x: 0, y: 0, w: 500, h: 400 });
    v.zoom(0.001);
    expect(v.w).toBe(1000 / Viewport.MAX_ZOOM);
    v.zoom(1000);
    expect(v.w).toBe(1000);
    expect(v.x).toBe(0);
  });

  it('pans within the floor', () => {
    const v = new Viewport(1000, 800);
    v.zoom(0.5);
    const from = v.snapshot();
    v.panFrom(from, -10_000, -10_000);
    expect([v.x, v.y]).toEqual([500, 400]);
    v.panFrom(from, 10_000, 10_000);
    expect([v.x, v.y]).toEqual([0, 0]);
  });

  it('fits a new floor, and keeps tokens about the same size on screen', () => {
    const v = new Viewport(1000, 800);
    v.fit(500, 500);
    expect(v.snapshot()).toEqual({ x: 0, y: 0, w: 500, h: 500 });
    const far = v.tokenRadius(500);
    v.zoom(0.25);
    expect(v.tokenRadius(500)).toBeLessThan(far);
    expect(v.tokenRadius(0)).toBeGreaterThan(0);
  });
});
