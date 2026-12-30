import { expect, test } from '@playwright/test';
import { sampleZip } from '../apps/api/src/db/sample-zip';
import { expectAccessible, login } from './helpers';

const local = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16);
const H = 3600_000;

/** Oyun gibi davranıp siteye ulaşmaya çalışan sayfa; bulduğunu ekrana yazar. */
const spy = `<!doctype html><title>x</title><ul id="r"></ul><script>
const w=(k,v)=>{const l=document.createElement('li');l.textContent=k+': '+v;document.getElementById('r').append(l)};
try{w('cerez',document.cookie===''?'bos':'SIZDI')}catch{w('cerez','engellendi')}
try{localStorage.setItem('a','1');w('depo','SIZDI')}catch{w('depo','engellendi')}
try{w('ust',parent.document.title?'SIZDI':'bos')}catch{w('ust','engellendi')}
fetch('/api/auth/me',{credentials:'include'}).then(r=>r.text()).then(()=>w('api','SIZDI'),()=>w('api','engellendi'));
fetch('veri.json').then(r=>r.json()).then(d=>w('kendi',d.ok),()=>w('kendi','OLMADI'));
try{top.location='https://example.com';w('yonlendirme','denendi')}catch{w('yonlendirme','engellendi')}
</script>`;

test('takım kurulur, oyun teslim edilir ve tarayıcı oyunu siteye erişemez', async ({ page, browser }) => {
  await login(page, 'organizator2');
  await page.getByRole('link', { name: /Güz Oyun Kampı/ }).click();
  await page.getByRole('button', { name: 'Takımlar', exact: true }).click();
  await page.getByLabel('Takım sayısı').fill('9');
  await page.getByRole('button', { name: 'Kuralları kaydet' }).click();
  await page.getByRole('button', { name: 'Rastgele takım önerisi oluştur' }).click();
  await expect(page.getByRole('alert')).toContainText('18 programcı gerekiyor, 16 var; 9 tasarımcı gerekiyor, 8 var');
  await page.getByLabel('Takım sayısı').fill('8');
  await page.getByRole('button', { name: 'Kuralları kaydet' }).click();
  await expect(page.getByText('Kural için gereken: 16 programcı, 8 tasarımcı')).toBeVisible();
  await page.getByRole('button', { name: 'Rastgele takım önerisi oluştur' }).click();
  await expect(page.getByText('Henüz uygulanmadı.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Bu takımları kur' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Takımları kur' }).click();
  await expect(page.getByRole('link', { name: 'Takım 8' })).toBeVisible();

  // Yarışmayı şimdi başlat: eğitim bitişi ve yarışma tarihleri öne alınır.
  await page.getByRole('button', { name: 'Bilgiler' }).click();
  await page.getByLabel('Eğitim bitişi').fill(local(Date.now() - 2 * H));
  await page.getByLabel('Yarışma başlangıcı').fill(local(Date.now() - H));
  await page.getByLabel('Yarışma bitişi').fill(local(Date.now() + 3 * H));
  await page.getByRole('button', { name: 'Etkinliği kaydet' }).click();
  await expect(page.getByText('Etkinlik kaydedildi')).toBeVisible();

  const ctx = await browser.newContext();
  const kid = await ctx.newPage();
  await login(kid, 'kampci1@ogrenci');
  await kid.getByRole('link', { name: 'Güz Oyun Kampı' }).last().click();
  await kid.getByRole('button', { name: 'Yarışma' }).click();
  await expect(kid.getByText('Geri dönen her şey')).toHaveCount(0);
  await expect(kid.getByText(/Tema .* burada açıklanacak/)).toBeVisible();
  await kid.getByRole('link', { name: 'Takım alanını aç' }).click();
  await expect(kid.getByRole('heading', { name: 'Yaratıcı girdileriniz' })).toBeVisible();
  await expectAccessible(kid);
  await kid.getByRole('button', { name: 'Görevler' }).click();
  await kid.getByLabel('Yeni görev').fill('Menü ekranı');
  await kid.getByRole('button', { name: 'Görev ekle' }).click();
  await kid.getByLabel('Menü ekranı durumu').selectOption({ label: 'Bitti' });
  await expect(kid.getByRole('heading', { name: 'Bitti (1)' })).toBeVisible();
  await kid.getByRole('button', { name: 'Oyun ve teslim' }).click();
  await kid.getByLabel('Oyunun adı').fill('Casus Oyun');
  await kid.getByLabel('Açıklama', { exact: true }).fill('Kum havuzunu deneyen oyun.');
  await kid.getByRole('button', { name: 'Oyun bilgilerini kaydet' }).click();
  await kid.getByLabel('Oyun dosyası').setInputFiles({ name: 'oyun.zip', mimeType: 'application/zip', buffer: sampleZip([{ name: 'index.html', data: spy }, { name: 'veri.json', data: '{"ok":"evet"}' }]) });
  await kid.getByLabel(/Tarayıcıda oynanabilir/).check();
  await kid.getByRole('button', { name: 'Sürümü teslim et' }).click();
  await expect(kid.getByText('1. sürüm (jüriye gidecek)')).toBeVisible();
  await kid.getByRole('button', { name: 'Tarayıcıda oyna' }).click({ timeout: 15_000 });
  const frame = kid.frameLocator('iframe');
  for (const line of ['cerez: engellendi', 'depo: engellendi', 'ust: engellendi', 'api: engellendi', 'kendi: evet']) await expect(frame.getByText(line)).toBeVisible();
  await expect(frame.getByText('SIZDI')).toHaveCount(0);
  await expect(kid).toHaveURL(/\/takim\//);
  await expectAccessible(kid);
  await ctx.close();

  await page.getByRole('button', { name: 'Yarışma', exact: true }).click();
  await expect(page.getByRole('cell', { name: /Casus Oyun/ })).toBeVisible();
  await expectAccessible(page);
});

test('jüri değerlendirir, onaylayınca kilitlenir; ziyaretçi oyunu oynar, üye oy verir', async ({ page, browser }) => {
  await login(page, 'juri2');
  await page.getByRole('link', { name: /Mini Jam/ }).click();
  await page.getByRole('button', { name: 'Jüri', exact: true }).click();
  await expect(page.getByText('8 oyun değerlendirmeni bekliyor.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: /Demlik/ }).click();
  for (const name of ['Oynanış', 'Görsel ve ses', 'Temaya uygunluk']) await page.getByLabel(name).fill('8');
  await page.getByRole('button', { name: 'Taslağı kaydet' }).click();
  await expect(page.getByText('Taslak kaydedildi')).toBeVisible();
  await page.getByRole('button', { name: 'Değerlendirmeyi onayla' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Onayla' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await page.getByLabel('Teknik uygulama').fill('7,5');
  await page.getByLabel('Takıma geri bildirim').fill('Tempo çok iyi ayarlanmış.');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Değerlendirmeyi onayla' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Onayla' }).click();
  await expect(page.getByText('Onayladığın değerlendirme değiştirilemez.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Değerlendirmen: 79 / 100' })).toBeVisible();
  await expect(page.getByLabel('Oynanış')).toBeDisabled();

  const ctx = await browser.newContext();
  const guest = await ctx.newPage();
  await guest.goto('/');
  await guest.getByRole('link', { name: /Mini Jam/ }).click();
  await expect(guest.getByRole('link', { name: 'Oy vermek için giriş yap.' })).toBeVisible();
  await expectAccessible(guest);
  await guest.getByRole('link', { name: 'Hata Ayıkla' }).first().click();
  await guest.getByRole('button', { name: 'Tarayıcıda oyna' }).click();
  const oyun = guest.frameLocator('iframe');
  await expect(oyun.getByText(/Dağılmış parçaları al/)).toBeVisible();
  await oyun.getByRole('button', { name: 'Başla' }).click();
  await expect(oyun.getByText('Bölüm 1 / 4, 0 satır tamam')).toBeVisible();
  await expectAccessible(guest);
  await login(guest, 'ogrenci1@ogrenci');
  await guest.goto('/');
  await guest.getByRole('link', { name: /Mini Jam/ }).click();
  await guest.getByRole('button', { name: 'Hata Ayıkla: oy ver' }).click();
  await expect(guest.getByRole('button', { name: 'Hata Ayıkla: oy verdin' })).toBeDisabled();
  await guest.getByRole('button', { name: 'Demlik: oy ver' }).click();
  await expect(guest.getByRole('button', { name: 'Hata Ayıkla: oy ver', exact: true })).toBeEnabled();
  await guest.goto('/');
  await guest.getByRole('link', { name: /İlk Adım Game Jam/ }).click();
  await expect(guest.getByRole('heading', { name: 'Ödüller' })).toBeVisible();
  await expect(guest.getByText('Birincilik')).toBeVisible();
  await expectAccessible(guest);
  await ctx.close();
});

test('organizatör eksik değerlendirmeyle hesaplar, ödülleri görür', async ({ page }) => {
  await login(page, 'organizator');
  await page.getByRole('link', { name: /Mini Jam/ }).click();
  await page.getByRole('button', { name: 'Jüri ve sonuçlar' }).click();
  await expect(page.getByText(/değerlendirme eksik/).first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Sonuçları hesapla' }).click();
  await page.getByRole('button', { name: 'Eksiklerle hesapla' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('hiç onaylı değerlendirme yok');
});
