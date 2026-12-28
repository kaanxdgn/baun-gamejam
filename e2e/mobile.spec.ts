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
  await page.getByRole('link', { name: /Kış Game Jam/ }).click();
  for (const tab of ['Tema ve sayfa', 'Başvuru formu', 'Puanlama ayarları', 'Başvurular', 'Seçim', 'Eğitimler', 'Devam durumu', 'Ücretler', 'Takımlar', 'Yarışma', 'Jüri ve sonuçlar', 'Belgeler', 'Duyurular', 'E-postalar', 'Paylaşımlar', 'Sponsor ve bütçe', 'Kaynak ve görevler', 'Raporlar']) {
    await page.getByLabel('Bölüm', { exact: true }).selectOption({ label: tab });
    await expect(page.getByText('Yükleniyor')).toHaveCount(0);
    await fits();
  }
  await page.getByLabel('Bölüm', { exact: true }).selectOption({ label: 'Başvurular' });
  await page.getByRole('button', { name: 'Emir Kılıç' }).click();
  await expect(page.getByRole('heading', { name: 'Manuel karar' })).toBeVisible();
  await fits();
  await page.getByRole('button', { name: 'Menü' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: 'Yönetim' }).click();
  await page.getByLabel('Ad veya e-posta ara').fill('Ece');
  await expect(page.getByRole('cell', { name: /Ece Yıldırım/ })).toBeVisible();
  await fits();
  await expectAccessible(page);
  for (const path of ['/arsiv', '/bildirimler', '/yillar', '/belge', `/etkinlik/mini-jam-${new Date().getFullYear()}/galeri`, `/etkinlik/mini-jam-${new Date().getFullYear()}/duvar`, `/etkinlik/ilk-adim-game-jam-${new Date().getFullYear() - 1}`]) {
    await page.goto(path);
    await expect(page.getByText('Yükleniyor')).toHaveCount(0);
    await fits();
  }
});
