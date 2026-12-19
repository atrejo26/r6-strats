import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import worker from '../../team-server/src/worker';
import { accessCode, newKeyPem, publicKeyOf, startLink } from '../../team-server/tools/owner';
import { database } from '../unit/d1';
import { newStrat } from './helpers';

// Two teammates, each with their own browser, sharing one team book. The book is the real worker
// with a SQLite stand-in for D1, answering at a workers.dev address (which the page's CSP allows).
const SERVER = 'https://e2e-team.workers.dev';

async function serve(context: BrowserContext, env: ReturnType<typeof database>['env']): Promise<void> {
  await context.route(`${SERVER}/**`, async route => {
    const req = route.request();
    const data = ['GET', 'HEAD', 'OPTIONS'].includes(req.method()) ? null : req.postDataBuffer();
    const body = data ? new Uint8Array(data) : undefined;
    const res = await worker.fetch(new Request(req.url(), { method: req.method(), headers: req.headers(), body }), env);
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  });
}

async function watchCsp(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { csp: string[] }).csp = [];
    document.addEventListener('securitypolicyviolation', e => (window as unknown as { csp: string[] }).csp.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}
const violations = (page: Page) => page.evaluate(() => (window as unknown as { csp: string[] }).csp);

test('teammates share one book: create, invite, join, and see each other\'s changes', async ({ browser }) => {
  const { env, sql } = database();
  const captainCtx = await browser.newContext(), mateCtx = await browser.newContext();
  await serve(captainCtx, env);
  await serve(mateCtx, env);
  const captain = await captainCtx.newPage(), mate = await mateCtx.newPage();
  await watchCsp(captain);
  await watchCsp(mate);

  // the captain starts the book and keeps the recovery code
  await captain.goto('./#team');
  await captain.fill('#team-server', SERVER);
  await captain.fill('#team-name', 'Night Owls');
  await captain.click('#create-team');
  await expect(captain.locator('#recovery-code')).toHaveText(/^[a-f0-9]{48}$/);
  await captain.click('#saved-it');
  const invite = await captain.locator('#invite-link').inputValue();
  expect(invite).toMatch(/#join=[A-Za-z0-9_-]+$/);

  // and shares a strat with the team
  await newStrat(captain, 'border', 'def', '4');
  await captain.fill('#strat-name', 'Archives hold');
  await captain.locator('#strat-name').blur();
  await captain.click('#back');
  await captain.locator('#lib-list li', { hasText: 'Archives hold' }).locator('[data-share]').click();
  await expect(captain.locator('#team-list')).toContainText('Archives hold');
  await expect(captain.locator('#team-line')).toContainText('in sync', { timeout: 10_000 });

  // a teammate opens the invite link: the PIN leaves the address bar, and joining pulls the book
  await mate.goto(invite);
  await expect(mate).toHaveURL(/#team$/);
  await mate.click('#join');
  await expect(mate.locator('#team-status')).toContainText('Synced', { timeout: 10_000 });
  await mate.click('#team-back');
  await expect(mate.locator('#team-list')).toContainText('Archives hold');

  // the teammate edits it, and the captain sees the change
  await mate.locator('#team-list .lib-open', { hasText: 'Archives hold' }).click();
  await expect(mate.locator('.team-tag')).toContainText('Night Owls');
  await mate.fill('#strat-notes', 'Mira on the Armory wall');
  await mate.locator('#strat-notes').blur();
  await mate.click('#back');
  await expect(mate.locator('#team-line')).toContainText('in sync', { timeout: 10_000 });
  await captain.click('#open-team');
  await captain.click('#sync-now');
  await expect(captain.locator('#team-status')).toContainText('Synced');
  await captain.click('#team-back');
  await captain.locator('#team-list .lib-open', { hasText: 'Archives hold' }).click();
  await expect(captain.locator('#strat-notes')).toHaveValue('Mira on the Armory wall');

  // the server never saw the strat, the team's name or the PIN
  const stored = JSON.stringify(sql.prepare('SELECT * FROM strats').all()) + JSON.stringify(sql.prepare('SELECT * FROM teams').all());
  for (const secret of ['Archives hold', 'Mira', 'Night Owls']) expect(stored.includes(secret), secret).toBe(false);
  expect(await violations(captain)).toEqual([]);
  expect(await violations(mate)).toEqual([]);
  await captainCtx.close();
  await mateCtx.close();
});

test('a server owner approves a team: their start link fills in the book, and the server refuses anyone else', async ({ browser, baseURL }) => {
  const pem = newKeyPem();
  const { env } = database(publicKeyOf(pem));
  const ctx = await browser.newContext();
  await serve(ctx, env);
  const page = await ctx.newPage();
  await watchCsp(page);

  // without a code, the owner's server says it's private, and the guide is a click away
  await page.goto('./#team');
  await page.fill('#team-server', SERVER);
  await page.fill('#team-name', 'Night Owls');
  await page.click('#create-team');
  await expect(page.locator('#start-book .form-error')).toContainText('This server is private');
  await page.click('#open-guide');
  await expect(page.locator('#guide-own')).toHaveAttribute('open', '');
  await expect(page.locator('#guide-own')).toContainText('npx wrangler d1 create r6-strats-team');

  // the owner's link: everything filled in, and the code gone from the address bar at once
  const { code } = accessCode(pem, 'Night Owls', 7);
  await page.goto(startLink(baseURL!, SERVER, 'Night Owls', code));
  await expect(page).toHaveURL(/#team$/);
  await expect(page.locator('#start-book h2')).toHaveText('Start the book for Night Owls');
  await expect(page.locator('#team-access')).toHaveValue(code);
  await page.click('#create-team');
  await expect(page.locator('#recovery-code')).toHaveText(/^[a-f0-9]{48}$/);

  // the code worked once (another browser, which hasn't joined the book)
  const other = await browser.newContext();
  await serve(other, env);
  const again = await other.newPage();
  await again.goto(startLink(baseURL!, SERVER, 'Night Owls', code));
  await again.click('#create-team');
  await expect(again.locator('#start-book .form-error')).toContainText(/already has a book|already used/);
  expect(await violations(page)).toEqual([]);
  await ctx.close();
  await other.close();
});
