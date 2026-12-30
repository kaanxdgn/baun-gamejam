import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';

const sizes = [[390, 844], [360, 640], [844, 390], [768, 1024], [1050, 700], [1440, 900]];

test('aşağı kaydır düğmesi ilk ekranda görünür, başka düğmeyi kapatmaz, ilk adıma indirir ve kaybolur', async ({ page }) => {
  test.slow(); // 3B sahne işlemciyle çizilir
  await page.goto('/');
  const ride = page.getByRole('button', { name: 'Aşağı kaydır' });
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect(ride).toBeInViewport({ ratio: 1 });
    const r = (await ride.boundingBox())!;
    for (const other of [page.getByRole('link', { name: 'Etkinliklere git' }), page.getByRole('button', { name: 'Hemen oyna' })]) {
      const o = (await other.boundingBox())!;
      expect(o.y + o.height + 4 <= r.y || o.x + o.width + 4 <= r.x, `${width}x${height}`).toBe(true);
    }
  }
  await expectAccessible(page);
  await ride.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Kartuşu tak' })).toBeVisible();
  await expect(ride).toBeHidden();
  await page.evaluate(() => scrollTo(0, 0));
  await expect(ride).toBeVisible();
  await ride.click();
  // Yumuşak kayma: birden atlamaz, ara konumlardan geçer.
  const stops = await page.evaluate(async () => { const seen = new Set<number>(); for (let i = 0; i < 40; i++) { seen.add(Math.round(scrollY)); await new Promise((r) => setTimeout(r, 40)); } return seen.size; });
  expect(stops).toBeGreaterThan(3);
  await expect(ride).toBeHidden();
});

test('hareketi azalt açıkken yazı durağandır ve adımlara indirir', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 360, height: 640 } }), page = await ctx.newPage();
  await page.goto('/');
  const ride = page.getByRole('button', { name: 'Aşağı kaydır' });
  await expect(ride).toBeInViewport({ ratio: 1 });
  expect(await ride.locator('svg').evaluate((e) => getComputedStyle(e).animationName)).toBe('none');
  await ride.click();
  await expect(page.getByRole('heading', { name: 'Kartuşu tak' })).toBeInViewport();
  await expect(ride).not.toBeInViewport();
  await ctx.close();
});
