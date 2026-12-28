import { deflateSync } from 'node:zlib';
import { crc32 } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

/** Düz renkli gerçek bir PNG. */
function png(w = 80, h = 60) {
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(8); out.writeUInt32BE(data.length); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([out.subarray(0, 4), body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 120)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const year = new Date().getFullYear();
const mini = `/etkinlik/mini-jam-${year}`;

test('duyuru bildirim olarak ulaşır; paylaşım, beğeni, yorum, bildirme ve gizleme çalışır', async ({ page, browser }) => {
  await login(page, 'organizator');
  await page.getByRole('link', { name: /Mini Jam/ }).first().click();
  await page.getByRole('button', { name: 'Duyurular', exact: true }).click();
  await page.getByRole('button', { name: 'Duyuru yaz' }).click();
  await page.getByLabel('Başlık').fill('Ödül töreni saat 18.00');
  await page.getByLabel('Metin', { exact: true }).fill('Konferans salonunda buluşuyoruz.');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Duyuruyu kaydet' }).click();
  await expect(page.getByRole('heading', { name: 'Ödül töreni saat 18.00' })).toBeVisible();

  const ctx = await browser.newContext();
  const kid = await ctx.newPage();
  await login(kid, 'kampci1@ogrenci');
  await expect(async () => { await kid.goto('/bildirimler'); await expect(kid.getByText('Ödül töreni saat 18.00')).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 25_000 });
  await expectAccessible(kid);
  await kid.getByRole('button', { name: 'Ödül töreni saat 18.00: okundu say' }).click();
  await expect(kid.getByRole('button', { name: 'Ödül töreni saat 18.00: okundu say' })).toHaveCount(0);

  await kid.goto(`${mini}/galeri`);
  await expect(kid.getByRole('button', { name: /Karakter eskizleri/ })).toBeVisible();
  await expectAccessible(kid);
  await kid.getByRole('button', { name: 'Fotoğraf veya video paylaş' }).click();
  await kid.getByLabel('Fotoğraf veya video').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png() });
  await kid.getByLabel('Açıklama').fill('Son dakika testi');
  await kid.getByLabel('Kişi veya takım etiketle').selectOption({ label: 'Çay Molası' });
  await kid.getByLabel('Herkese açık').check();
  await expectAccessible(kid);
  await kid.getByRole('button', { name: 'Paylaş', exact: true }).click();
  await kid.getByRole('button', { name: /Son dakika testi/ }).click();
  const post = kid.getByRole('dialog');
  await post.getByRole('button', { name: 'Beğen (0)' }).click();
  await expect(post.getByRole('button', { name: 'Beğendin (1)' })).toBeVisible();
  await post.getByLabel('Yorum yaz').fill('Güzel kare');
  await post.getByRole('button', { name: 'Gönder' }).click();
  await expect(post.getByText('Güzel kare')).toBeVisible();
  await expect(post.getByText('Etiketler: Çay Molası')).toBeVisible();
  await expectAccessible(kid);

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`${mini}/duvar`);
  await expect(guest.getByRole('img', { name: 'Son dakika testi' })).toBeVisible();
  expect(await guest.getByRole('img', { name: 'Son dakika testi' }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(80);
  await expectAccessible(guest);

  const reporter = await (await browser.newContext()).newPage();
  await login(reporter, 'ogrenci1@ogrenci');
  await reporter.goto(`${mini}/galeri`);
  await reporter.getByRole('button', { name: /Son dakika testi/ }).click();
  await reporter.getByRole('button', { name: 'Bildir', exact: true }).click();
  await reporter.getByLabel('Sorun ne?').fill('Deneme bildirimi');
  await reporter.getByRole('button', { name: 'Bildir', exact: true }).click();
  await expect(reporter.getByText('Bildirimin organizatörlere iletildi')).toBeVisible();

  await page.getByRole('button', { name: 'Paylaşımlar', exact: true }).click();
  const item = page.getByRole('listitem').filter({ hasText: 'Son dakika testi' });
  await expect(item.getByText(/Deneme bildirimi/)).toBeVisible();
  await expectAccessible(page);
  await item.getByRole('button', { name: 'Gizle' }).click();
  await page.getByLabel('Gerekçe').fill('Deneme gizleme');
  await page.getByRole('dialog').getByRole('button', { name: 'Gizle' }).click();
  await expect(item.getByText('Gizli. Gerekçe: Deneme gizleme')).toBeVisible();
  await guest.goto(`${mini}/galeri`);
  await expect(guest.getByRole('button', { name: /Karakter eskizleri/ })).toBeVisible();
  await expect(guest.getByRole('button', { name: /Son dakika testi/ })).toHaveCount(0);
});

test('belge doğrulanır, iptal edilince geçersiz olur', async ({ page, browser }) => {
  await login(page, 'organizator');
  await page.getByRole('link', { name: /İlk Adım/ }).first().click();
  await page.getByRole('button', { name: 'Belgeler', exact: true }).click();
  await page.getByLabel('Belge türü').selectOption({ label: 'Jüri belgesi' });
  const row = page.getByRole('row').filter({ hasText: 'Tolga Bilgin' });
  const serial = (await row.innerText()).match(/BAUN-\d{4}-\w+/)![0];
  await expectAccessible(page);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto('/belge');
  await guest.getByLabel('Belge numarası').fill(serial.toLowerCase());
  await guest.getByRole('button', { name: 'Doğrula' }).click();
  await expect(guest.getByRole('heading', { name: 'Bu belge geçerli' })).toBeVisible();
  await expect(guest.getByText('Tolga Bilgin')).toBeVisible();
  await expectAccessible(guest);
  const [file] = await Promise.all([page.waitForEvent('download'), row.getByRole('link', { name: /PDF indir/ }).click()]);
  expect(file.suggestedFilename()).toBe(`${serial}.pdf`);
  await row.getByRole('button', { name: /iptal et/ }).click();
  await page.getByLabel('Gerekçe').fill('Deneme iptali');
  await page.getByRole('dialog').getByRole('button', { name: 'Belgeyi iptal et' }).click();
  await expect(row.getByText('İptal: Deneme iptali')).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Bu belge geçersiz, iptal edilmiş' })).toBeVisible();
  await expect(guest.getByText('Deneme iptali')).toHaveCount(0);
  await login(guest, 'juri2');
  await guest.getByRole('link', { name: 'Belgelerim' }).click();
  await expect(guest.getByText(/iptal edildi: Deneme iptali/)).toBeVisible();
});

test('sponsor ve bütçe kaydedilir, etkinlik sayfasına ve rapora yansır', async ({ page }) => {
  await login(page, 'organizator');
  await page.getByRole('link', { name: /Mini Jam/ }).first().click();
  await page.getByRole('button', { name: 'Sponsor ve bütçe' }).click();
  await page.getByRole('button', { name: 'Sponsor ekle' }).click();
  await page.getByLabel('Sponsor adı').fill('Deneme Sponsoru');
  await page.getByLabel('Nakdi destek (TL)').fill('1500,50');
  await page.getByLabel('Logo').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png() });
  await page.getByRole('button', { name: 'Sponsoru kaydet' }).click();
  await expect(page.getByRole('button', { name: 'Deneme Sponsoru: düzenle' })).toBeVisible();
  await page.getByRole('button', { name: 'Kayıt ekle' }).click();
  await page.getByLabel('Tutar (TL)').fill('99,90');
  await page.getByLabel('Açıklama').fill('Pil ve kablo');
  await page.getByRole('button', { name: 'Kaydı kaydet' }).click();
  await expect(page.getByRole('cell', { name: /99,90/ })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Kaynak ve görevler' }).click();
  await expect(page.getByRole('heading', { name: 'Bilgisayar ve ekipman' })).toBeVisible();
  await page.getByRole('button', { name: 'Teslim et' }).first().click();
  await page.getByLabel('Kime veya nereye?').selectOption({ label: 'Atölye' });
  await page.locator('form').getByRole('button', { name: 'Teslim et' }).click();
  await expect(page.getByText('Ekipman teslim edildi')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Raporlar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Fakülte', exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('Rapor').selectOption({ label: 'Bütçe' });
  await expect(page.getByRole('cell', { name: 'Pil ve kablo' })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Excel indir' }).click()]);
  expect(file.suggestedFilename()).toBe(`mini-jam-${year}-budget.xlsx`);
  await page.getByRole('link', { name: 'Panelim' }).click();
  await page.getByRole('link', { name: 'Yılları karşılaştır' }).click();
  await expect(page.getByRole('cell', { name: /İlk Adım Game Jam/ }).first()).toBeVisible();
  await expectAccessible(page);
  await page.goto(mini);
  await page.getByRole('heading', { name: 'Sponsorlar' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('img', { name: 'Deneme Sponsoru' })).toBeVisible();
  await expect(page.getByText('1.500,50')).toHaveCount(0);
});

test('arşiv aranır ve kalıcı sayfa bütün kaydı gösterir', async ({ page }) => {
  await page.goto('/arsiv');
  await page.getByLabel(/ara/).fill('origami');
  await expect(page.getByText(/Eşleşen: Origami Savaşı/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: /İlk Adım Game Jam/ }).click();
  for (const h of ['Sayılarla', 'Yarışma teması', 'Ödüller', 'Sıralama', 'Oyunlar', 'Galeri', 'Eğitim programı', 'Takımlar', 'Sponsorlar', 'Organizatörler']) await expect(page.getByRole('heading', { name: h, exact: true })).toBeVisible();
  await expectAccessible(page);
});
