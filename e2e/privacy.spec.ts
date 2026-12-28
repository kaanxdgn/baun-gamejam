import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

test('gizlilik sayfası, saklama süreleri, veri indirme ve hesap silme çalışır', async ({ page, browser }) => {
  await login(page, 'yonetici');
  await page.goto('/yonetim?bolum=ayarlar');
  await page.getByLabel('Transkript dosyaları (ay)').fill('4');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Ayarları kaydet' }).click();
  await expect(page.getByText('Ayarlar kaydedildi')).toBeVisible();

  const ctx = await browser.newContext();
  const kid = await ctx.newPage();
  await kid.goto('/');
  await kid.getByRole('link', { name: 'Gizlilik' }).click();
  await expect(kid.getByText('Sonuçlardan 4 ay sonra silinir')).toBeVisible();
  await expectAccessible(kid);

  await login(kid, 'ogrenci16@ogrenci');
  await kid.goto('/profil');
  const file = kid.waitForEvent('download');
  await kid.getByRole('link', { name: 'Verilerimi indir' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
  await kid.getByRole('button', { name: 'Hesabımı sil' }).click();
  await kid.getByLabel('Onaylamak için şifreni yaz').fill('yanlış bir şifre');
  await kid.getByRole('button', { name: 'Hesabımı kalıcı olarak sil' }).click();
  await expect(kid.getByText('Şifre hatalı')).toBeVisible();
  await expectAccessible(kid);
  await kid.getByLabel('Onaylamak için şifreni yaz').fill(process.env.E2E_PASSWORD!);
  await kid.getByRole('button', { name: 'Hesabımı kalıcı olarak sil' }).click();
  await expect(kid.getByRole('link', { name: 'Giriş yap' }).first()).toBeVisible();
  await kid.goto('/giris');
  await kid.getByLabel('E-posta').fill('ogrenci16@ogrenci.example.com');
  await kid.getByLabel('Şifre').fill(process.env.E2E_PASSWORD!);
  await kid.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(kid.getByRole('alert')).toBeVisible();
  await ctx.close();
});
