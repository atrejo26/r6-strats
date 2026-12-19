import { expect, test } from '@playwright/test';
import { newStrat } from './helpers';

const background = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('the app starts dark, and the switch on every screen picks light for next time too', async ({ page }) => {
  // dark is the default even when the device asks for light
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await background(page)).toBe('rgb(23, 22, 19)');
  await expect(page.locator('#theme-toggle')).toHaveAccessibleName('Switch to light mode');

  await page.click('#theme-toggle');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await background(page)).toBe('rgb(243, 240, 232)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f3f0e8');

  // kept between visits, and the same switch is in the editor
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await newStrat(page, 'bank', 'atk');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.click('#theme-toggle');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#theme-toggle')).toHaveAccessibleName('Switch to light mode');
});
