import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export async function login(page: Page, who: string) {
  await page.goto('/giris');
  await page.getByLabel('E-posta').fill(who.includes('@') ? `${who}.example.com` : `${who}@example.com`);
  await page.getByLabel('Şifre').fill(process.env.E2E_PASSWORD!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/panel$/);
}
export async function mailLink(to: string) {
  const dir = join(__dirname, '../apps/api/var/mail');
  let link = '';
  await expect.poll(() => {
    try { const f = readdirSync(dir).filter((n) => n.includes(to)).sort().at(-1); link = f ? readFileSync(join(dir, f), 'utf8').match(/http\S+/)![0] : ''; } catch { /* klasör ilk e-postayla oluşur */ }
    return link;
  }, { timeout: 15_000 }).not.toBe('');
  return link;
}
export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`)).toEqual([]);
}
