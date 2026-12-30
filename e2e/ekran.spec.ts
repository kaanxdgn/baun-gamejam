import { expect, type Page, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

/** Telefon ölçüsünde ekran davranışları: sekmeler, pencereler, bildirimler, dokunma alanı ve sayfa başlığı. */
test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });
const year = new Date().getFullYear();
const inside = (page: Page, selector: string) => page.locator(selector).evaluate((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; });

test('seçili sekme görünür, sayfa adı ve odak sayfayla değişir', async ({ page }) => {
  await login(page, 'kampci1@ogrenci');
  await expect(page).toHaveTitle('Panelim | BAÜN Game Jam');
  await page.locator('section', { hasText: 'Katıldığın etkinlikler' }).getByRole('link', { name: 'Güz Oyun Kampı' }).click();
  await expect(page).toHaveTitle('Güz Oyun Kampı | BAÜN Game Jam');
  await expect(page.locator('#icerik')).toBeFocused();
  await page.goto(`${page.url()}?bolum=devam`);
  await expect(page.getByRole('heading', { name: /Devam oranın/ })).toBeVisible();
  await expect.poll(() => inside(page, '.tabs [aria-current]')).toBe(true);
  await page.getByRole('button', { name: 'Yarışma', exact: true }).click();
  await expect.poll(() => inside(page, '.tabs [aria-current]')).toBe(true);
  await page.goto('/');
  await expect(page).toHaveTitle('BAÜN Game Jam');
});

test('tek başına duran bağlantılar parmakla seçilecek kadar büyüktür', async ({ page }) => {
  const tall = async (name: string) => expect((await page.getByRole('link', { name, exact: true }).first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await page.goto('/giris');
  for (const name of ['BAÜN Game Jam', 'Şifremi unuttum', 'Belge doğrula', 'Gizlilik']) await tall(name);
  await page.goto(`/etkinlik/ilk-adim-game-jam-${year - 1}`);
  await expect(page.getByRole('heading', { name: 'Sıralama' })).toBeVisible();
  await tall('Fenerci');
});

test('bulunamayan sayfada boş yere tekrar denenmez, çıkış yolu gösterilir', async ({ page }) => {
  await page.goto('/etkinlik/olmayan-etkinlik');
  await expect(page.getByText('Etkinlik bulunamadı.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tekrar dene' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Etkinliklere dön' }).click();
  await expect(page).toHaveURL(/\/$/);
  // Geçici hatada ise tekrar denemek işe yarar.
  await page.route('**/api/public/archive*', (r) => r.fulfill({ status: 503, body: '' }));
  await page.goto('/arsiv');
  await expect(page.getByRole('button', { name: 'Tekrar dene' })).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/api/public/archive*');
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.getByText('İlk Adım Game Jam')).toBeVisible();
});

test('pencere açıkken bildirim görünür, Esc yalnızca üstteki pencereyi kapatır', async ({ page }) => {
  await login(page, 'organizator');
  await page.goto(`/etkinlik/mini-jam-${year}/galeri`);
  const tile = page.locator('.tile').first();
  await tile.click();
  const post = page.getByRole('dialog', { name: 'Paylaşım', exact: true });
  await post.getByLabel('Yorum yaz').fill('Ekran denemesi');
  await post.getByRole('button', { name: 'Gönder' }).click();
  await post.locator('li', { hasText: 'Ekran denemesi' }).getByRole('button').click();
  await expect(page.locator('.toast')).toHaveText('Yorum silindi');
  // Üst katmana (popover) çıkmayan bildirim, açık pencerenin arkasında kalır.
  await expect(page.locator('.toasts:popover-open')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('bildirim.png') });
  const remove = post.getByRole('button', { name: 'Sil', exact: true });
  await remove.click();
  const ask = page.getByRole('dialog', { name: 'Paylaşımı sil' });
  await expect(ask).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(post).toBeVisible();
  await remove.click();
  await ask.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(post).toBeVisible();
  await post.getByRole('button', { name: 'Kapat' }).click();
  await expect(post).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test('işlem kayıtlarının ayrıntısı Türkçedir ve tablo klavyeyle kaydırılır', async ({ page }) => {
  await login(page, 'yonetici');
  await page.getByRole('link', { name: /İlk Adım/ }).first().click();
  await page.goto(`${page.url()}?bolum=kayitlar`);
  await expect(page.getByText(/tür: Yardımcı eğitmen; adet: \d/).first()).toBeVisible();
  await expect(page.getByText(/kind:|count:/)).toHaveCount(0);
  await page.getByRole('group', { name: 'İşlem kayıtları tablosu' }).focus();
  await expectAccessible(page);
});

test('yan tutulan telefonda ana sayfa yazısı konsola ve başlığa binmez, oyun yazısı ekrandaki skoru gösterir', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 740, height: 360 });
  await page.goto('/');
  await expect(page.locator('.drawn')).toBeVisible({ timeout: 20_000 });
  const opening = (await page.locator('.opening').boundingBox())!;
  // Konsol sağ yarıda, blok harfler üst yarıdadır.
  expect(opening.x + opening.width).toBeLessThanOrEqual(420);
  expect(opening.y).toBeGreaterThanOrEqual(200);
  await page.evaluate(() => { const el = document.querySelector<HTMLElement>('.konsol')!; scrollTo(0, el.offsetHeight - innerHeight); });
  await page.getByRole('button', { name: 'Başla', exact: true }).tap({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Duraklat' })).toBeVisible();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Bırak' }).tap();
  await expect(page.locator('.score')).toHaveText(/Skor [1-9]/);
});

test('çok uzun ad ve kelime sayfayı yana taşırmaz', async ({ page }) => {
  test.slow(); // 24 sayfa açılışı
  await login(page, 'organizator');
  const word = 'Muvaffakiyetsizleştiricileştiriveremeyebileceklerimizdenmişsinizcesine', name = `${word} Etkinliği`;
  // Sunucudan gelen adlar uzatılır; kayıtlar değişmez, sonraki testler etkilenmez.
  await page.route(/\/api\/(auth\/me|events|public\/events)/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replaceAll('Mini Jam', name).replaceAll('Mert Yalçın', `${word} Yalçın`).replaceAll('Demlik', word) }); });
  await page.goto('/panel');
  await page.getByRole('link', { name: new RegExp(name) }).first().click();
  const manage = page.url(), camp = manage.replace('/panel/etkinlik/', '/kamp/');
  for (const path of [manage, camp, `${camp}?bolum=yarisma`, '/panel', '/profil', `/etkinlik/mini-jam-${year}`, `/etkinlik/mini-jam-${year}/oyun/demlik`, `/etkinlik/mini-jam-${year}/galeri`]) for (const width of [360, 800, 1280]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto(path);
    await expect(page.getByText('Yükleniyor')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
  }
});
