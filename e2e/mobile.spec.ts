import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

test('mobilde hiçbir sayfa yana taşmaz ve menü klavyeyle açılır', async ({ page }) => {
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await fits();
  await page.getByRole('link', { name: 'Etkinliği incele' }).click();
  await expect(page.getByRole('heading', { name: 'Takvim' })).toBeVisible();
  await fits();
  await login(page, 'yonetici');
  await fits();
  await page.getByRole('button', { name: 'Menü' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'Yönetim' }).click();
  await expect(page.getByRole('cell', { name: /Ece Yıldırım/ })).toBeVisible();
  await fits();
  await expectAccessible(page);
});
