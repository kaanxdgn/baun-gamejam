import { expect, test } from '@playwright/test';
import { login } from './helpers';

// Dokunmatik cihaz kuralları (pointer: coarse) yalnızca bu ayarla uygulanır.
test.use({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });

test('telefonda sekmeler iç içe girmez, tablo okunur genişlikte kalır', async ({ page }) => {
  await login(page, 'yonetici');
  await page.goto('/yonetim');
  for (const path of ['/yonetim', 'kamp']) {
    if (path === 'kamp') { const id = (await (await page.request.get('/api/events')).json())[0].id; await page.goto(`/kamp/${id}`); }
    const tabs = page.locator('.tabs button');
    await expect(tabs.first()).toBeVisible();
    const clipped = await tabs.evaluateAll((all) => all.filter((b, i) => b.scrollWidth > b.clientWidth + 1 || (i > 0 && b.getBoundingClientRect().left < all[i - 1].getBoundingClientRect().right)).map((b) => b.textContent));
    expect(clipped).toEqual([]);
  }
  await page.goto('/yonetim');
  await expect(page.locator('table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
