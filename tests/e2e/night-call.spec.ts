import { expect, test } from '@playwright/test';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

test('the cards on the start page lie deeper the further they are from the one that is awake', async ({ page, request }) => {
  const { token } = (await (await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } })).json()) as { token: string };
  await page.addInitScript((value) => localStorage.setItem('moonlit.moderator.access', value), token);
  await page.clock.install();
  await page.goto('/host');
  const cards = page.locator('.night-call-fan img');
  await expect(cards).toHaveCount(5);
  const seen = new Set<number>();
  for (let turn = 0; turn < 5; turn += 1) {
    const { awake, depths } = await cards.evaluateAll((all) => ({
      awake: all.findIndex((card) => card.hasAttribute('data-awake')),
      depths: all.map((card) => Number(getComputedStyle(card).zIndex))
    }));
    seen.add(awake);
    expect(depths, `card ${awake} is awake`).toEqual(depths.map((_, index) => depths[awake]! - Math.abs(index - awake)));
    await page.clock.runFor(3400);
  }
  expect(seen.size).toBe(5);
});
