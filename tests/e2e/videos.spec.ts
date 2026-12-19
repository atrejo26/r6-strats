import { expect, test } from '@playwright/test';
import { newStrat, tap } from './helpers';

// Videos play in a sandboxed frame from the provider's player, under the page's CSP. The
// provider is stubbed so the test needs no network.
test('a pinned video and the strat list play in a sandboxed frame, under the CSP', async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener('securitypolicyviolation', e => (window as unknown as { cspViolations: string[] }).cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.route('https://www.youtube-nocookie.com/**', r => r.fulfill({ contentType: 'text/html', body: '<p id="player">player</p>' }));
  await newStrat(page, 'border', 'def', '4');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain('frame-src https://www.youtube-nocookie.com https://player.twitch.tv');

  // pin a clip on the map with the Video tool
  await page.click('button[data-tool="video"]');
  await page.fill('#video-draft-url', 'https://youtu.be/dQw4w9WgXcQ?t=42');
  await page.fill('#video-draft-title', 'Office run-out');
  await tap(page, 0.69, 0.42);
  await expect(page.locator('#comms')).toContainText('▶ Office run-out from 0:42 (2F Office)');
  await expect(page.locator('.item.video')).toHaveCount(1);

  // select it and play it
  await page.click('button[data-tool="select"]');
  await tap(page, 0.69, 0.42);
  await expect(page.locator('#item-video-title')).toHaveValue('Office run-out');
  await page.click('#inspector [data-play]');
  const frame = page.locator('#video-dialog iframe');
  await expect(frame).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=42');
  await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);
  await expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  await expect(page.frameLocator('#video-dialog iframe').locator('#player')).toHaveText('player');
  await page.click('#video-dialog .primary');
  await expect(page.locator('#video-dialog')).toHaveCount(0);

  // the strat's own list: a link that can't be embedded opens in a new tab, with no way back
  await page.fill('#video-url', 'https://medal.tv/games/r6/clips/abc');
  await page.fill('#video-title', 'Retake clip');
  await page.click('#add-video');
  const row = page.locator('#videos li').first();
  await expect(row).toContainText('Retake clip');
  await expect(row.locator('[data-play]')).toHaveCount(0);
  await expect(row.locator('a')).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(row.locator('a')).toHaveAttribute('target', '_blank');
  await page.fill('#video-url', 'javascript:alert(1)');
  await page.click('#add-video');
  await expect(page.locator('#videos li')).toHaveCount(1);

  // the share link carries both, and teammates can watch them read-only
  await page.click('#share');
  const url = await page.locator('#share-dialog input').inputValue();
  await page.goto(url);
  await expect(page.locator('#videos li')).toContainText('Retake clip');
  await expect(page.locator('#video-url')).toHaveCount(0);
  await expect(page.locator('.item.video')).toHaveCount(1);
  expect(await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations)).toEqual([]);
});
