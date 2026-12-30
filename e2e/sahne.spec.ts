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
  // Zemindeki parçalar bilerek sürekli düşer (durdurma düğmesi aşağıdaki testte); şerit ise kurulup durur.
  await expect.poll(() => page.locator('.sahne').evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length), { timeout: 8000 }).toBe(0);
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

test('zeminde bloklar düşer; durdur düğmesi ve hareketi azalt durdurur, kart arkadakini göstermez', async ({ page, browser }) => {
  const falling = () => document.getAnimations().filter((a) => a.playState === 'running' && (a as CSSAnimation).animationName === 'zemin-in').length;
  await page.goto('/giris');
  await expect(page.locator('.zemin')).toHaveAttribute('aria-hidden', 'true');
  expect(await page.evaluate(falling)).toBeGreaterThan(10);
  expect(await page.locator('.narrow').evaluate((e) => getComputedStyle(e).backgroundColor)).not.toMatch(/, 0\.|\/ 0\.|rgba\(0, 0, 0, 0\)/);
  await page.getByRole('button', { name: 'Arka planı durdur' }).click();
  await expect.poll(() => page.evaluate(falling)).toBe(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Arka planı hareket ettir' })).toBeVisible();
  expect(await page.evaluate(falling)).toBe(0);
  const ctx = await browser.newContext({ reducedMotion: 'reduce' }), still = await ctx.newPage();
  await still.goto('/giris');
  await expect(still.locator('.inen').first()).toBeVisible();
  expect(await still.evaluate(falling)).toBe(0);
  await ctx.close();
});
