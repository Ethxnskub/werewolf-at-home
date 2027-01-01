import { expect, test, type Browser } from '@playwright/test';
import { phone } from './table';

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

async function joinPage(browser: Browser, userAgent: string) {
  const page = await (await browser.newContext({ ...phone, userAgent })).newPage();
  await page.goto('/join');
  return { page, hint: page.getByRole('region', { name: 'Add to the home screen' }) };
}

test('the browser finds nothing that keeps the game from being installed', async ({ browser }) => {
  const { page } = await joinPage(browser, ANDROID);
  const session = await page.context().newCDPSession(page);
  const { errors, data } = await session.send('Page.getAppManifest');
  expect(errors).toEqual([]);
  expect(JSON.parse(data!)).toMatchObject({ name: 'Moonlit Village', display: 'standalone', start_url: '/' });
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors');
  // A private window, which every test is, can never install anything.
  expect(installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito')).toEqual([]);
  await page.context().close();
});

test('one tap asks an Android browser to add the game, and the offer is gone after that', async ({ browser }) => {
  const { page, hint } = await joinPage(browser, ANDROID);
  await expect(hint.getByRole('button', { name: 'Show me how' })).toBeVisible();
  await page.evaluate(() => {
    const question = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(Object.assign(window, { asked: true })),
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(question);
  });
  await hint.getByRole('button', { name: 'Add to home screen' }).click();
  await expect(hint).toHaveCount(0);
  expect(await page.evaluate(() => 'asked' in window)).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Join a game' })).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.context().close();
});

test('an iPhone gets the steps, and waving the offer away keeps it away', async ({ browser }) => {
  const { page, hint } = await joinPage(browser, IPHONE);
  await hint.getByRole('button', { name: 'Show me how' }).click();
  const steps = page.getByRole('dialog', { name: 'Add to the home screen' });
  await expect(steps).toContainText('Tap “Add to Home Screen”');
  await steps.getByRole('button', { name: 'Got it' }).click();
  await expect(steps).toHaveCount(0);
  await hint.getByRole('button', { name: 'Not now' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Join a game' })).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.context().close();
});
