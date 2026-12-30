import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

// Tarayıcı başka bir ülkenin saatinde olsa da bütün tarihler Türkiye saatidir.
test.use({ timezoneId: 'America/New_York' });

test('etkinlik tarihleri tarayıcının saatinden etkilenmez, hatalar Türkçe görünür', async ({ page }) => {
  await login(page, 'organizator2');
  await page.getByRole('link', { name: /Güz Oyun Kampı/ }).click();
  const start = page.getByLabel('Başvuru başlangıcı'), end = page.getByLabel('Başvuru bitişi');
  await start.fill('2031-01-05T00:00');
  await end.fill('2031-01-20T23:59');
  await page.getByLabel('Programcı').fill('5000');
  await page.getByRole('button', { name: 'Etkinliği kaydet' }).click();
  await expect(page.getByText('En fazla 1000 olabilir')).toBeVisible();
  await page.getByLabel('Programcı').fill('17');
  for (const [label, value] of [['Katılım onayı son tarihi', '2031-01-25T12:00'], ['Eğitim başlangıcı', '2031-02-01T09:00'], ['Eğitim bitişi', '2031-02-05T17:00'], ['Yarışma başlangıcı', '2031-02-06T09:00'], ['Yarışma bitişi', '2031-02-08T09:00'], ['Sonuçların açıklanması', '2031-02-10T12:00']]) await page.getByLabel(label).fill(value);
  const saved = page.waitForRequest((r) => r.method() === 'PATCH');
  await page.getByRole('button', { name: 'Etkinliği kaydet' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ applicationStartsAt: '2031-01-04T21:00:00.000Z', applicationEndsAt: '2031-01-20T20:59:00.000Z' });
  await expect(page.getByText('Etkinlik kaydedildi')).toBeVisible();
  await page.reload();
  await expect(end).toHaveValue('2031-01-20T23:59');
  await page.getByRole('link', { name: 'Etkinlik sayfasını aç' }).click();
  await expect(page.getByText(/20 Oca 2031 23:59/).first()).toBeVisible();
});

test('kriter ağırlığı ve öncelik puanı virgülle yazılabilir', async ({ page }) => {
  await login(page, 'organizator2');
  await page.getByRole('link', { name: /Güz Oyun Kampı/ }).click();
  await page.getByRole('button', { name: 'Puanlama ayarları' }).click();
  const weights = page.getByLabel('Ağırlık (%)');
  const [a, b] = [Number(await weights.nth(0).inputValue()), Number(await weights.nth(1).inputValue())];
  await weights.nth(0).fill(`${a - 1},5`);
  await expect(page.getByText('Ağırlık toplamı: 99,5. Toplam 100 olmalı.')).toBeVisible();
  await weights.nth(1).fill(`${b},5`);
  await page.getByRole('button', { name: 'Kriterleri kaydet' }).click();
  await expect(page.getByText('Kriterler kaydedildi')).toBeVisible();
  await page.getByLabel('2. sınıf').fill('2,5');
  await page.getByRole('button', { name: 'Seçim ayarlarını kaydet' }).click();
  await expect(page.getByText('Seçim ayarları kaydedildi')).toBeVisible();
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByLabel('2. sınıf')).toHaveValue(/^2[.,]5$/);
});
