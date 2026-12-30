import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

test('eğitmen, panelinde verdiği eğitimleri görür ve eğitimi açınca ders araçlarına ulaşır', async ({ page }) => {
  await login(page, 'egitmen2');
  await page.goto('/panel');
  const panel = page.locator('section.panel', { has: page.getByRole('heading', { name: 'Eğitmen panelin' }) });
  await expect(panel.getByRole('link', { name: 'Hakedişlerim' }).first()).toBeVisible();
  await expectAccessible(page);
  await panel.getByRole('listitem').getByRole('link').first().click();
  await expect(page.getByRole('button', { name: 'Yoklama oluştur' })).toBeVisible();
});

test('başvurusu olan kişi eğitmen yapılınca yeniden girişte eğitmen paneli çıkar', async ({ page, browser }) => {
  const orgCtx = await browser.newContext(), org = await orgCtx.newPage();
  await login(org, 'yonetici');
  await org.getByRole('link', { name: /Güz Oyun Kampı/ }).first().click();
  await org.getByRole('button', { name: 'Görevliler', exact: true }).click();
  await org.getByLabel('Kişinin e-postası').fill('kampci2@ogrenci.example.com');
  await org.getByLabel('Görev', { exact: true }).selectOption({ label: 'Eğitmen' });
  await org.getByRole('button', { name: 'Görev ver' }).click();
  await expect(org.getByText('Şimdi Eğitimler bölümünden')).toBeVisible();
  await orgCtx.close();
  await login(page, 'kampci2@ogrenci');
  await page.goto('/panel');
  await expect(page.getByRole('heading', { name: 'Eğitmen panelin' })).toBeVisible();
  await expect(page.getByText('henüz bir eğitime atanmadın')).toBeVisible();
});
