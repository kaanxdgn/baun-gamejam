import { expect, test } from '@playwright/test';
import { expectAccessible, login } from './helpers';

/** Ara ekranların blok sahneleri ve bölüm renkleri. */
const year = new Date().getFullYear();
const moving = () => document.getAnimations().filter((a) => a.playState === 'running').length;
test('her bölümün kendi rengi ve sahnesi vardır, ana sayfada yoktur', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) problems.push(m.text()); });
  const seen = new Set<string>();
  const look = async (path: string) => {
    await page.goto(path);
    const scene = page.locator('.sahne');
    await expect(scene).toBeVisible();
    await expect(scene).toHaveAttribute('aria-hidden', 'true');
    seen.add(await scene.evaluate((e) => getComputedStyle(e).backgroundColor));
  };
  for (const path of ['/giris', '/arsiv', '/belge', '/gizlilik', `/etkinlik/mini-jam-${year}`, `/etkinlik/mini-jam-${year}/galeri`]) await look(path);
  await login(page, 'yonetici');
  await look('/yonetim');
  await page.goto('/panel');
  await page.getByRole('link', { name: /Mini Jam/ }).first().click();
  const base = page.url();
  for (const tab of ['takimlar', 'yarisma', 'juri', 'egitimler']) await look(`${base}?bolum=${tab}`);
  expect(seen.size).toBeGreaterThanOrEqual(8);
  expect(problems).toEqual([]);
  await page.goto('/');
  await expect(page.locator('.sahne')).toHaveCount(0);
});

test('sahne bir kez kurulup durur, hareketi azalt açıkken hiç oynamaz', async ({ page, browser }) => {
  await page.goto('/giris');
  await expect.poll(() => page.evaluate(moving), { timeout: 8000 }).toBe(0);
  const ctx = await browser.newContext({ reducedMotion: 'reduce' }), still = await ctx.newPage();
  await still.goto('/giris');
  await expect(still.locator('.sahne')).toBeVisible();
  expect(await still.evaluate(moving)).toBe(0);
  await ctx.close();
});

for (const theme of ['light', 'dark'] as const) test(`telefonda taşmaz ve okunur kalır (${theme})`, async ({ browser }) => {
  test.slow();
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, colorScheme: theme, reducedMotion: 'reduce' }), page = await ctx.newPage();
  const check = async () => { await expect(page.getByText('Yükleniyor')).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await expectAccessible(page); };
  for (const path of ['/giris', '/arsiv', '/arsiv?q=zzzz', '/belge', '/gizlilik', `/etkinlik/mini-jam-${year}`, `/etkinlik/ilk-adim-game-jam-${year - 1}/galeri`]) { await page.goto(path); await check(); }
  await login(page, 'kampci1@ogrenci');
  for (const path of ['/panel', '/bildirimler', '/belgelerim', '/profil']) { await page.goto(path); await check(); }
  await page.goto('/panel');
  await page.locator('section', { hasText: 'Katıldığın etkinlikler' }).getByRole('link', { name: 'Mini Jam' }).click();
  await check();
  for (const tab of ['yarisma', 'girdiler', 'devam']) { await page.goto(`${page.url().split('?')[0]}?bolum=${tab}`); await check(); }
  await page.getByRole('button', { name: 'Yarışma', exact: true }).click();
  await page.getByRole('link', { name: 'Takım alanını aç' }).click();
  for (const tab of ['Görevler', 'Devlog', 'Oyun ve teslim', 'Destek']) { await page.getByRole('button', { name: tab, exact: true }).click(); await check(); }
  await ctx.close();
});
