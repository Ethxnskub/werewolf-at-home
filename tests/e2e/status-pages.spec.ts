import { expect, test } from '@playwright/test';
import { phone, table } from './table';

test.use(phone);

test('a page that is missing keeps the language, and the way on works', async ({ page }) => {
  await page.goto('/nowhere');
  await expect(page.getByRole('heading', { name: 'This path leads nowhere' })).toBeVisible();
  await page.getByRole('button', { name: 'ไทย' }).click();
  await page.getByRole('button', { name: 'ไปหน้าเข้าร่วม' }).click();
  await expect(page.getByRole('heading', { name: 'เข้าร่วมเกม' })).toBeVisible();
});

test('a watch link of someone else leads straight into its room', async ({ page, request }) => {
  const { code } = await table(request, ['Ada']);
  await page.goto(`/watch/${code}`);
  const label = page.getByText(`Room ${code}`, { exact: true });
  await expect(label).toBeVisible();
  // It stands at the middle of the sign next to it.
  const [text, sign] = await Promise.all([label.boundingBox(), page.locator('.status-icon').boundingBox()]);
  expect(Math.abs(text!.y + text!.height / 2 - sign!.y - sign!.height / 2)).toBeLessThan(1.5);
  await page.getByRole('button', { name: `Join room ${code}` }).click();
  await expect(page.getByLabel('Room code')).toHaveValue(code);
});

test('a page that could not be loaded tries again once the connection is back', async ({ page, context }) => {
  await page.route(/assets\/Host.*\.js/, (route) => route.abort());
  await page.goto('/host');
  await expect(page.getByRole('heading', { name: 'This page did not load' })).toBeVisible();
  await page.unroute(/assets\/Host.*\.js/);
  await context.setOffline(true);
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'The moderator console is locked' })).toBeVisible();
});
