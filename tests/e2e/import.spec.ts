import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { fakeDeck } from '../unit/deck';

// A deck like a Google Slides export (File → Download → Microsoft PowerPoint): a title slide,
// a map header, two slides on one site and one on another, with a screenshot, notes and a video link.
const SHOT = readFileSync(new URL('../../public/maps/border_2f.webp', import.meta.url));

test('a slide deck imports as strats, checked first, with its slides kept to redraw from', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('./');
  const deck = fakeDeck([
    { title: 'Our playbook', body: ['Season 4'] },
    { title: 'BORDER' },
    { title: 'Armory / Archives setup', body: ['Valkyrie cams', 'Mira on the Armory wall'], notes: ['Rotate if they hit Customs'], image: SHOT },
    { title: 'Round start', body: ['Hold Archives'], link: 'https://youtu.be/dQw4w9WgXcQ?t=5' },
    { title: 'Supply / Customs', body: ['Smoke', 'Kapkan'] },
  ]);
  await page.setInputFiles('#import-file', { name: 'playbook.pptx', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', buffer: Buffer.from(deck) });

  // the plan: the intro slide is left out (no map), the rest grouped by site
  const rows = page.locator('#import-dialog .plan-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('map not found');
  await expect(rows.nth(1).locator('img.thumb')).toHaveAttribute('src', /^blob:/);
  await expect(rows.nth(1)).toContainText('Slides 3–4 (2 phases)');
  await expect(page.locator('#import-go')).toHaveText('Import 2 strats');
  await rows.nth(2).locator('input').nth(1).fill('Supply hold');
  await page.click('#import-go');
  await expect(page.locator('#toast')).toHaveText('Imported 2 strats.');
  await expect(page.locator('#lib-list')).toContainText('Supply hold');

  // the strat: a phase per slide, the slide under the board, words in the notes, the video listed
  await page.locator('#lib-list .lib-open', { hasText: 'Armory / Archives setup' }).click();
  await expect(page.locator('[data-phase]')).toHaveCount(2);
  await expect(page.locator('#ref img')).toHaveAttribute('src', /^blob:/);
  expect(await page.locator('#ref img').evaluate(el => (el as HTMLImageElement).decode().then(() => (el as HTMLImageElement).naturalWidth))).toBeGreaterThan(500);
  await expect(page.locator('#strat-notes')).toHaveValue(/Rotate if they hit Customs/);
  await expect(page.locator('#videos')).toContainText('Round start');
  await expect(page.locator('.player .op').nth(0)).toHaveValue('Mira');
  await page.click('[data-phase="1"]');
  await expect(page.locator('#ref')).toBeHidden();

  // a backup holds every strat, and imports again as copies
  await page.click('#back');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
  const backup = Buffer.concat(await (await file.createReadStream()).toArray());
  expect(JSON.parse(backup.toString()).strats).toHaveLength(2);
  await page.setInputFiles('#import-file', { name: 'backup.json', mimeType: 'application/json', buffer: backup });
  await expect(page.locator('#toast')).toHaveText('Imported 2 strats.');
  await expect(page.locator('#lib-list li')).toHaveCount(4);

  // what isn't a strat is refused, saying what to do
  await page.setInputFiles('#import-file', { name: 'deck.key', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.locator('#toast')).toContainText('save it as PowerPoint (.pptx) first');
  expect(errors).toEqual([]);
});
