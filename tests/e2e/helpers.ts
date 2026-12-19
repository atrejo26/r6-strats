import type { Page } from '@playwright/test';

/** Click a point on the board given in 0-1 floor-image coordinates (at the full view). */
export async function tap(page: Page, x: number, y: number, opts: { dbl?: boolean } = {}): Promise<void> {
  const box = (await page.locator('#board').boundingBox())!;
  const vb = await page.locator('#board').evaluate(el => {
    const v = (el as SVGSVGElement).viewBox.baseVal;
    return { w: v.width, h: v.height, x: v.x, y: v.y };
  });
  const img = await page.locator('#board image').evaluate(el => ({ w: +el.getAttribute('width')!, h: +el.getAttribute('height')! }));
  // preserveAspectRatio meet: the viewBox is scaled to fit and centred
  const k = Math.min(box.width / vb.w, box.height / vb.h);
  const ox = box.x + (box.width - vb.w * k) / 2, oy = box.y + (box.height - vb.h * k) / 2;
  const px = ox + (x * img.w - vb.x) * k, py = oy + (y * img.h - vb.y) * k;
  if (opts.dbl) await page.mouse.dblclick(px, py);
  else await page.mouse.click(px, py);
}

/** Make a strat from the library form and open it. */
export async function newStrat(page: Page, map: string, side: 'atk' | 'def', site?: string): Promise<void> {
  await page.goto('./');
  await page.selectOption('#new-map', map);
  await page.click(`[data-side="${side}"]`);
  if (site) await page.selectOption('#new-site', site);
  await page.click('#create');
  await page.waitForSelector('#board');
}
