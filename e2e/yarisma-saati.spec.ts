import { expect, type Page, test } from '@playwright/test';
import { sampleZip } from '../apps/api/src/db/sample-zip';
import { expectAccessible, login } from './helpers';

const H = 3600_000;
const iso = (h: number) => new Date(Date.now() + h * H).toISOString();
/** Sayfanın oturumuyla API isteği; hazırlık adımları ekrandan geçmeden yapılır. */
async function call(page: Page, method: string, path: string, data?: unknown) {
  const { user } = await (await page.request.get('/api/auth/me')).json();
  const r = await page.request.fetch(`/api${path}`, { method, data, headers: { 'x-csrf-token': user.csrfToken, origin: new URL(page.url()).origin } });
  expect(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`).toBe(true);
  return r.status() === 204 ? null : r.json();
}
const seconds = async (page: Page) => { const [h, m, s] = (await page.getByRole('timer').innerText()).split(':').map(Number); return h * 3600 + m * 60 + s; };

test('bilgisayar saati yanlış olsa da takım sayacı doğrudur; Index.html adlı oyun tarayıcıda açılır', async ({ page, browser }) => {
  test.slow(); // yükleme ve oyunun açılması yavaş makinede uzar
  await login(page, 'organizator2');
  const list: { id: string; name: string }[] = await call(page, 'GET', '/events');
  const { id } = list.find((e) => /Güz Oyun Kampı/.test(e.name))!;
  const event = await call(page, 'GET', `/events/${id}`);
  if (!(await call(page, 'GET', `/events/${id}/teams`)).length) await call(page, 'POST', `/events/${id}/teams-apply`, { generationId: (await call(page, 'POST', `/events/${id}/teams-generate`)).id, reason: '' });
  const end = Date.now() + 3 * H;
  await call(page, 'PATCH', `/events/${id}`, { ...event, applicationStartsAt: iso(-96), applicationEndsAt: iso(-72), confirmationDeadline: iso(-60), trainingStartsAt: iso(-48), trainingEndsAt: iso(-2), jamStartsAt: iso(-1), jamEndsAt: new Date(end).toISOString() });

  const ctx = await browser.newContext(), kid = await ctx.newPage();
  // Bilgisayarın saati iki saat ileri.
  await kid.clock.install({ time: Date.now() + 2 * H });
  await login(kid, 'kampci2@ogrenci');
  await kid.goto(`/kamp/${id}?bolum=yarisma`);
  await expect.poll(async () => Math.abs((await seconds(kid)) - (end - Date.now()) / 1000)).toBeLessThan(5);
  await kid.getByRole('link', { name: 'Takım alanını aç' }).click();
  await expect(kid.getByText('Teslime kalan')).toBeVisible();
  await expect.poll(async () => Math.abs((await seconds(kid)) - (end - Date.now()) / 1000)).toBeLessThan(5);
  // On saniye sonra önbellekten dönünce sayaç geri kaymaz.
  await kid.clock.runFor(10_000);
  const before = await seconds(kid);
  await kid.getByRole('link', { name: 'Yarışmaya dön' }).click();
  await expect(kid.getByRole('timer')).toBeVisible();
  expect(await seconds(kid)).toBeLessThanOrEqual(before + 1);

  await kid.getByRole('link', { name: 'Takım alanını aç' }).click();
  await kid.getByRole('button', { name: 'Oyun ve teslim' }).click();
  await kid.getByLabel('Oyunun adı').fill('Tuş Oyunu');
  await kid.getByLabel('Açıklama', { exact: true }).fill('Klavye ile oynanan küçük oyun.');
  await kid.getByRole('button', { name: 'Oyun bilgilerini kaydet' }).click();
  const game = '<!doctype html><html lang="tr"><title>x</title><p id="p">Bekliyor</p><script type="module" src="kod.js"></script></html>';
  await kid.getByLabel('Oyun dosyası').setInputFiles({ name: 'oyun.zip', mimeType: 'application/zip', buffer: sampleZip([{ name: 'Build/Index.html', data: game }, { name: 'Build/kod.js', data: "const p = document.getElementById('p'); p.textContent = 'Hazır'; addEventListener('keydown', (e) => { p.textContent = 'Basılan: ' + e.key; });" }]) });
  await kid.getByLabel(/Tarayıcıda oynanabilir/).check();
  await kid.getByRole('button', { name: 'Sürümü teslim et' }).click();
  await expect(kid.getByText(/sürüm \(jüriye gidecek\)/)).toBeVisible({ timeout: 20_000 });
  await expect(async () => { await kid.clock.runFor(3000); await kid.getByRole('button', { name: 'Tarayıcıda oyna' }).click({ timeout: 500 }); }).toPass({ timeout: 30_000 });
  const frame = kid.frameLocator('iframe');
  await expect(frame.getByText('Hazır')).toBeVisible({ timeout: 20_000 });
  await frame.getByText('Hazır').click();
  await kid.keyboard.press('ArrowLeft');
  await expect(frame.getByText('Basılan: ArrowLeft')).toBeVisible();
  await expectAccessible(kid);
  await ctx.close();
});
