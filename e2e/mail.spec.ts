import { expect, test } from '@playwright/test';
import { expectAccessible, login, mailLink } from './helpers';

test('e-posta gerçekten gönderilmiyorsa ekran söyler, bir dakika sonra yeniden istenebilir', async ({ page }) => {
  const email = `yeniden${Date.now()}@ogr.balikesir.edu.tr`;
  await page.clock.install();
  await page.goto('/kayit');
  await page.getByLabel('Ad soyad').fill('Yeniden Deneyen');
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByRole('button', { name: 'Bağlantı gönder' }).click();
  await expect(page.getByText('Bu sunucu şu anda e-posta göndermiyor.')).toBeVisible();
  await expect(page.getByText('apps/api/var/mail')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('hesap-etkinlestir');
  await expect(page.getByRole('button', { name: /Yeniden gönder \(\d+ sn\)/ })).toBeDisabled();
  await expectAccessible(page);
  await mailLink(email);
  await page.clock.fastForward(61_000);
  const again = page.waitForResponse((r) => r.url().endsWith('/api/auth/register'));
  await page.getByRole('button', { name: 'Yeniden gönder', exact: true }).click();
  expect((await again).status()).toBe(202);
  await expect(page.getByRole('button', { name: /Yeniden gönder \(\d+ sn\)/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Adresi değiştir' }).click();
  await expect(page.getByLabel('Üniversite e-postası')).toHaveValue(email);

  await page.goto('/sifremi-unuttum');
  await page.getByLabel('E-posta').fill('olmayan-hesap@ogr.balikesir.edu.tr');
  await page.getByRole('button', { name: 'Bağlantı gönder' }).click();
  await expect(page.getByText('Bu sunucu şu anda e-posta göndermiyor.')).toBeVisible();
  await expect(page.getByText(/adresine ait bir hesap varsa/)).toBeVisible();
});

test('yönetici gönderilemeyen e-postayı nedeniyle görür ve yalnızca onları süzer', async ({ page }) => {
  const row = { id: '00000000-0000-4000-8000-000000000001', toEmail: 'ogrenci@ogr.balikesir.edu.tr', templateKey: 'account_activation', attempts: 1, createdAt: '2026-12-29T17:00:00Z', sentAt: null };
  const urls: string[] = [];
  await login(page, 'yonetici');
  await page.route('**/api/admin/emails?*', (r) => { urls.push(r.request().url()); return r.fulfill({ json: { total: 2, page: 1, pageSize: 20, items: [
    { ...row, status: 'queued', lastError: 'E-posta sunucusu girişi kabul etmedi (535 5.7.8)', nextAttemptAt: '2026-12-29T17:02:00Z' },
    { ...row, id: row.id.replace(/1$/, '2'), status: 'sent', lastError: 'Gönderim ayarlı değil, apps/api/var/mail klasörüne yazıldı', nextAttemptAt: null, sentAt: '2026-12-29T17:01:00Z' }] } }); });
  await page.goto('/yonetim');
  await page.getByRole('button', { name: 'E-postalar', exact: true }).click();
  await expect(page.getByText('girişi kabul etmedi')).toBeVisible();
  await expect(page.getByText(/Yeniden denenecek: .*20.02/)).toBeVisible();
  await expect(page.getByText('Gerçekten gönderilmedi')).toBeVisible();
  await page.getByLabel('Göster').selectOption('problem');
  await expect.poll(() => urls.at(-1)).toContain('filter=problem');
  await expectAccessible(page);
});
