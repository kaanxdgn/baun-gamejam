import { expect, type Page, test } from '@playwright/test';
import { samplePdf } from '../apps/api/src/db/sample-pdf';
import { login } from './helpers';

const local = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16);
async function openCamp(page: Page, tab: string) {
  await login(page, 'organizator2');
  await page.getByRole('link', { name: /Güz Oyun Kampı/ }).click();
  await page.getByRole('button', { name: tab, exact: true }).click();
}
async function addTraining(page: Page, title: string, later = 0) {
  await page.getByRole('button', { name: 'Eğitim ekle' }).click();
  await page.getByLabel('Başlık').fill(title);
  await page.getByLabel('Yer', { exact: true }).fill('Laboratuvar 2');
  await page.getByLabel('Başlangıç').fill(local(Date.now() + (later - 10) * 60_000));
  await page.getByLabel('Bitiş').fill(local(Date.now() + (later + 50) * 60_000));
}

test('boş süre onaylanmaz, 1.250,50 yazılan ücret 1.250,50 TL olur', async ({ page }) => {
  await openCamp(page, 'Ücretler');
  await page.getByRole('button', { name: 'Süreyi onayla' }).first().click();
  await page.getByLabel('Onaylanan süre (dakika)').fill('');
  await page.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Dakika yaz')).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await page.getByLabel('Kişi ve görevi').selectOption({ label: 'Kaan Uçar, yardımcı eğitmen' });
  await page.getByLabel('Eğitim', { exact: true }).selectOption({ index: 1 });
  await page.getByLabel('Saatlik ücret (TL)').fill('1.250,50');
  await page.getByRole('button', { name: 'Ücreti kaydet' }).click();
  await expect(page.getByText('₺1.250,50', { exact: true })).toBeVisible();
});

test('bilgisayarının saati geri olan eğitmende QR zamanında yenilenir ve bağlantı kopunca sürer; açık sayfada yeni kod okutulabilir', async ({ page, browser }) => {
  await openCamp(page, 'Eğitimler');
  await addTraining(page, 'Saat denemesi');
  await page.getByRole('button', { name: 'Eğitimi ekle' }).click();
  await page.getByRole('link', { name: 'Saat denemesi' }).click();
  await page.getByRole('button', { name: 'Materyal ekle' }).click();
  await page.getByLabel('Tür').selectOption({ label: 'PDF' });
  await page.getByLabel('Başlık').fill('Yanlış tür');
  await page.getByLabel('Dosya', { exact: true }).setInputFiles({ name: 'ders.pdf', mimeType: 'application/pdf', buffer: samplePdf(['Ders']) });
  await page.getByLabel('Tür').selectOption({ label: 'Sunum' });
  await page.getByRole('button', { name: 'Materyali ekle' }).click();
  await expect(page.getByText('Dosya seç veya bağlantı yaz').first()).toBeVisible(); // Eski dosya gizlice gönderilmez.
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await page.getByRole('button', { name: 'Yoklama oluştur' }).click();
  await page.getByRole('button', { name: 'Yoklamayı oluştur' }).click();
  await expect(page.getByRole('button', { name: 'QR kodu göster' })).toBeVisible();

  const kid = await (await browser.newContext()).newPage();
  await login(kid, 'kampci2@ogrenci');
  await kid.goto('/yoklama#uydurma-eski-bir-anahtar-degeri');
  await expect(kid.getByText(/süresi doldu/)).toBeVisible();

  let calls = 0;
  let last = '';
  await page.route('**/qr', async (r) => {
    calls++;
    if (calls === 2) return r.abort();
    const res = await r.fetch();
    const b = await res.json();
    last = b.token;
    await r.fulfill({ response: res, json: { ...b, expiresAt: new Date(Date.now() + 600_000).toISOString(), validMs: 6000 } });
  });
  await page.getByRole('button', { name: 'QR kodu göster' }).click();
  await expect.poll(() => calls, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole('img', { name: 'Yoklama QR kodu' })).toBeVisible();
  await kid.evaluate((t) => { location.hash = t; }, last);
  await expect(kid.getByRole('heading', { name: 'Yoklaman alındı' })).toBeVisible();
  await kid.context().close();
});

test('görevi geri alınan eğitmen düzenleme formunda görünür ve çıkarılabilir', async ({ page }) => {
  await openCamp(page, 'Eğitimler');
  await addTraining(page, 'Görev denemesi', 24 * 60);
  await page.getByLabel('İrem Şahin, eğitmen').check();
  await page.getByRole('button', { name: 'Eğitimi ekle' }).click();
  await expect(page.getByRole('link', { name: 'Görev denemesi' })).toBeVisible();
  await page.evaluate(async () => {
    const id = location.pathname.split('/').pop();
    const { user } = await (await fetch('/api/auth/me')).json();
    const roles = await (await fetch(`/api/events/${id}/roles`)).json();
    const r = roles.find((x: { fullName: string; role: string }) => x.fullName === 'İrem Şahin' && x.role === 'instructor');
    await fetch(`/api/events/${id}/roles/${r.id}`, { method: 'DELETE', headers: { 'x-csrf-token': user.csrfToken } });
  });
  await page.reload();
  const row = page.locator('li', { hasText: 'Görev denemesi' });
  await row.getByRole('button', { name: 'Düzenle' }).click();
  await row.getByLabel('İrem Şahin, eğitmen (görevi geri alındı)').uncheck();
  await row.getByRole('button', { name: 'Eğitimi kaydet' }).click();
  await expect(row.getByText('Eğitmen atanmadı')).toBeVisible();
  // Sonraki testler aynı örnek veriyi kullanır; görev geri verilir.
  expect(await page.evaluate(async () => {
    const { user } = await (await fetch('/api/auth/me')).json();
    return (await fetch(`/api/events/${location.pathname.split('/').pop()}/roles`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': user.csrfToken }, body: JSON.stringify({ email: 'egitmen2@example.com', role: 'instructor' }) })).ok;
  })).toBe(true);
});
