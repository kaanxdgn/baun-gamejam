import { expect, test } from '@playwright/test';
import { expectAccessible, login, mailLink } from './helpers';

test('ziyaretçi etkinlikleri ve arşivi görür, taslağı göremez', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kış Game Jam');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Etkinliği incele' }).click();
  await expect(page.getByRole('heading', { name: 'Kurallar' })).toBeVisible();
  await expect(page.getByRole('timer')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/');
  await page.getByRole('link', { name: /İlk Adım Game Jam/ }).click();
  await expect(page.getByText('Tamamlandı')).toBeVisible();
  expect(problems).toEqual([]);
  await page.goto('/etkinlik/olmayan-etkinlik');
  await expect(page.getByText('Etkinlik bulunamadı.')).toBeVisible();
});

test('öğrenci hesap açar, e-postadan etkinleştirir, çıkıp yeniden girer', async ({ page }) => {
  const email = `deneme${Date.now()}@ogr.balikesir.edu.tr`;
  await page.goto('/kayit');
  await page.getByLabel('Ad soyad').fill('Deneme Öğrencisi');
  await page.getByLabel('Üniversite e-postası').fill('deneme@gmail.com');
  await page.getByRole('button', { name: 'Bağlantı gönder' }).click();
  await expect(page.getByText(/Üniversite e-postanı kullan/)).toBeVisible();
  await page.getByLabel('Üniversite e-postası').fill(email);
  await page.getByRole('button', { name: 'Bağlantı gönder' }).click();
  await expect(page.getByRole('heading', { name: 'E-postanı kontrol et' })).toBeVisible();
  await page.goto(await mailLink(email));
  await expect(page).toHaveURL(/hesap-etkinlestir$/); // anahtar adres çubuğundan silinir
  await page.getByLabel('Yeni şifre', { exact: true }).fill('mavi kapı uzun yol');
  await page.getByLabel('Yeni şifre, tekrar').fill('mavi kapı uzun yol');
  await page.getByRole('button', { name: 'Hesabı etkinleştir' }).click();
  await expect(page.getByText('Henüz bir etkinlikte yer almıyorsun')).toBeVisible();
  await page.goto('/yonetim');
  await expect(page.getByText('Bu sayfayı yalnızca sistem yöneticisi açabilir')).toBeVisible();
  await page.getByRole('button', { name: 'Çıkış yap' }).click();
  await expect(page.getByRole('link', { name: 'Giriş yap' })).toBeVisible();
});

test('yönetici etkinliği kopyalar, organizatör atar, tamamlayıp yayınlar', async ({ page }) => {
  await login(page, 'yonetici');
  await page.getByRole('button', { name: 'Etkinlik oluştur' }).click();
  await page.getByLabel('Etkinlik adı').fill('Yaz Atölyesi');
  await page.getByLabel('Ayarları kopyala').selectOption({ label: await page.locator('option', { hasText: 'Güz Oyun Kampı' }).innerText() });
  await page.getByRole('button', { name: 'Etkinlik oluştur' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Yaz Atölyesi');
  await expect(page.getByLabel('Kurallar')).not.toHaveValue('');

  await page.getByRole('button', { name: 'Yayınla' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yayınla' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('boş olamaz');
  await page.getByRole('button', { name: 'Vazgeç' }).click();

  const dates = { 'Başvuru başlangıcı': '2030-06-01T09:00', 'Başvuru bitişi': '2030-06-10T23:00', 'Eğitim başlangıcı': '2030-06-15T09:00', 'Eğitim bitişi': '2030-06-20T17:00', 'Yarışma başlangıcı': '2030-06-21T10:00', 'Yarışma bitişi': '2030-06-23T10:00', 'Sonuçların açıklanması': '2030-06-25T18:00' };
  for (const [label, value] of Object.entries(dates)) await page.getByLabel(label).fill(value);
  await page.getByRole('button', { name: 'Etkinliği kaydet' }).click();
  await expect(page.getByText('Etkinlik kaydedildi')).toBeVisible();
  await expect(page.getByLabel('Yarışma başlangıcı')).toHaveValue('2030-06-21T10:00');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Görevliler' }).click();
  await page.getByLabel('Kişinin e-postası').fill('organizator2@example.com');
  await page.getByLabel('Görev', { exact: true }).selectOption('organizer');
  await page.getByRole('button', { name: 'Görev ver' }).click();
  await expect(page.getByText('Selin Korkmaz')).toBeVisible();

  await page.getByRole('button', { name: 'Yayınla' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yayınla' }).click();
  await expect(page.getByText('Yayında', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'İşlem kayıtları' }).click();
  await expect(page.getByRole('cell', { name: 'Etkinlik durumunu değiştirdi' })).toBeVisible();
});

test('organizatör yalnızca kendi etkinliğini yönetir', async ({ page }) => {
  await login(page, 'organizator');
  await expect(page.getByRole('link', { name: /Kış Game Jam/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Güz Oyun Kampı/ })).toHaveCount(0);
  await page.getByRole('link', { name: /İlk Adım Game Jam/ }).click();
  await expect(page.getByText('Bu etkinlik arşivlendi, bilgileri değiştirilemez.')).toBeVisible();
  await expect(page.getByLabel('Etkinlik adı')).toBeDisabled();
});

test('yönetim ekranları ve koyu tema erişilebilirlik kurallarına uyar', async ({ page }) => {
  await login(page, 'yonetici');
  await page.getByRole('link', { name: 'Yönetim' }).click();
  await page.getByLabel('Ad veya e-posta ara').fill('Ece');
  await expect(page.getByRole('cell', { name: /Ece Yıldırım/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Koyu tema' }).click();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Defne Aksoy' }).click();
  await expect(page.getByText('Bu cihaz')).toBeVisible();
  await expectAccessible(page);
});
