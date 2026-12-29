import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

test('arşivdeki galeride beğeni, yorum ve düzenleme kapalıdır, silme açıktır', async ({ page }) => {
  await login(page, 'yonetici');
  await page.goto('/arsiv');
  await page.getByRole('link', { name: /İlk Adım Game Jam/ }).first().click();
  await expect(page).toHaveURL(/\/etkinlik\//);
  await page.goto(`${page.url().split(/[?#]/)[0]}/galeri`);
  await page.getByRole('main').getByRole('button', { name: /Son kontroller/ }).first().click();
  const post = page.getByRole('dialog');
  await expect(post.getByRole('heading', { name: /Yorumlar/ })).toBeVisible();
  await expect(post.getByRole('button', { name: 'Sil', exact: true })).toBeVisible();
  await expect(post.getByRole('button', { name: 'Düzenle' })).toHaveCount(0);
  await expect(post.getByRole('button', { name: /^Beğen/ })).toHaveCount(0);
  await expect(post.getByLabel('Yorum yaz')).toHaveCount(0);
  await expectAccessible(page);
});
