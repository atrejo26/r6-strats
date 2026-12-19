import { expect, test } from '@playwright/test';
import { newStrat, tap } from './helpers';

// Border 2F, from src/data/maps.json: Office (o11) around (0.69, 0.42), Tuck (o31,
// a spot in Archives) around (0.667, 0.316), Archives (o6) around (0.58, 0.26).
test('operators, routes and utility are named by callout', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await newStrat(page, 'border', 'def', '4');
  await expect(page.locator('#board image')).toHaveAttribute('href', /border_2f\.webp$/);
  await expect(page.locator('.sites text')).toHaveText(['4A', '4B']);

  await page.fill('.player .op >> nth=0', 'Valkyrie');
  await page.click('[data-tool="op"]');
  await tap(page, 0.69, 0.42);
  await expect(page.locator('#comms')).toContainText('Valkyrie');
  await expect(page.locator('#comms')).toContainText('2F Office');

  await page.click('[data-tool="route"]');
  await tap(page, 0.69, 0.42);
  await tap(page, 0.667, 0.316);
  await tap(page, 0.584, 0.262);
  await page.keyboard.press('Enter');
  await expect(page.locator('#comms')).toContainText('2F Office → Tuck → Archives');

  await page.keyboard.press('2');
  await page.click('[data-tool="util"]');
  await page.click('[data-util="shield"]');
  await tap(page, 0.667, 0.316);
  await expect(page.locator('#comms')).toContainText('shield 2F Tuck in Archives');

  // undo takes the shield back, redo restores it
  await page.click('#undo');
  await expect(page.locator('#comms')).not.toContainText('shield');
  await page.click('#redo');
  await expect(page.locator('#comms')).toContainText('shield');

  // a second phase starts from the first phase's operator positions
  await page.click('#add-phase');
  await expect(page.locator('[data-phase]')).toHaveCount(2);
  await expect(page.locator('#comms')).toContainText('Valkyrie');
  await expect(page.locator('#comms')).not.toContainText('shield');
  expect(errors).toEqual([]);
});

test('a strat is saved in the browser and survives a reload', async ({ page }) => {
  await newStrat(page, 'bank', 'atk');
  await page.fill('#strat-name', 'Bank lockers hit');
  await page.locator('#strat-name').blur();
  await page.click('[data-tool="op"]');
  await tap(page, 0.5, 0.5);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#strat-name')).toHaveValue('Bank lockers hit');
  await expect(page.locator('.item.op')).toHaveCount(1);
  await page.click('#back');
  await expect(page.locator('#lib-list')).toContainText('Bank lockers hit');
});

test('a share link opens a read-only copy that can be saved', async ({ page, context }) => {
  await newStrat(page, 'border', 'def', '4');
  await page.fill('.player .op >> nth=0', 'Mira');
  await page.click('[data-tool="op"]');
  await tap(page, 0.58, 0.26);
  await page.click('#share');
  const url = await page.locator('#share-dialog input').inputValue();
  expect(url).toMatch(/#s=[A-Za-z0-9_-]+$/);

  const other = await context.newPage();
  await other.goto(url);
  await expect(other.locator('.banner')).toContainText('shared strat');
  await expect(other.locator('#comms')).toContainText('Mira');
  await expect(other.locator('button[data-tool]')).toHaveCount(0);
  await other.click('#save-copy');
  await expect(other).toHaveURL(/#edit=/);
  await expect(other.locator('.banner')).toHaveCount(0);
});

test('a damaged link opens the library, not an error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('./#s=AAAA-not-a-strat');
  await expect(page.locator('#create')).toBeVisible();
  expect(errors).toEqual([]);
});

test('every map and floor loads its image', async ({ page }) => {
  await newStrat(page, 'border', 'atk');
  await page.click('#back');
  for (const map of ['border', 'chalet', 'clubhouse', 'villa', 'nighthaven', 'fortress', 'bank', 'kafe', 'lair']) {
    await newStrat(page, map, 'atk');
    for (const tab of await page.locator('[data-floor]').all()) {
      await tab.click();
      const ok = await page.locator('#board image').evaluate(async el => {
        const src = el.getAttribute('href')!;
        const im = new Image();
        im.src = src;
        try { await im.decode(); return im.naturalWidth > 0; } catch { return false; }
      });
      expect(ok, `${map} ${await tab.textContent()}`).toBe(true);
    }
  }
});

test('PNG and file exports download under the page CSP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await newStrat(page, 'border', 'def', '4');
  await page.click('[data-tool="op"]');
  await tap(page, 0.69, 0.42);

  const [png] = await Promise.all([page.waitForEvent('download'), page.click('#png')]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  const bytes = await (await png.createReadStream()).toArray();
  const buf = Buffer.concat(bytes);
  expect(buf.subarray(1, 4).toString()).toBe('PNG');
  expect(buf.length).toBeGreaterThan(50_000);

  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#json')]);
  expect(file.suggestedFilename()).toMatch(/\.json$/);
  const json = JSON.parse(Buffer.concat(await (await file.createReadStream()).toArray()).toString());
  expect(json.map).toBe('border');
  expect(errors).toEqual([]);
});

test('the built page carries its CSP and breaks none of it', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => (window as unknown as { cspViolations: string[] }).cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await newStrat(page, 'border', 'def', '4');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  await page.click('[data-tool="op"]');
  await tap(page, 0.69, 0.42);
  await page.click('[data-tool="note"]');
  await page.fill('#note-text', '<img src=x onerror=alert(1)>');
  await tap(page, 0.58, 0.26);
  await expect(page.locator('#comms')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('#comms img').count()).toBe(0);
  await Promise.all([page.waitForEvent('download'), page.click('#png')]);
  expect(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toEqual([]);
});
