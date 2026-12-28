import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readConfig } from '../src/config';
import { startApp, type TestApp, unique } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());
const admin = () => t.user({ roles: [['system_admin', null]] });

test('hesap kapatılınca açık oturum hemen düşer; işlem gerekçesiyle kaydedilir', async () => {
  const a = await admin(), u = await t.user();
  assert.equal((await a.client.send('PATCH', `/api/admin/users/${u.id}/status`, { status: 'disabled' })).status, 400);
  assert.equal((await a.client.send('PATCH', `/api/admin/users/${u.id}/status`, { status: 'disabled', reason: 'Test gerekçesi' })).status, 204);
  assert.equal((await u.client.get('/api/auth/me')).body.user, null);
  assert.equal((await t.client().login(u.email)).status, 401);
  const log = (await a.client.get('/api/admin/audit?action=user.status_changed')).body.items[0];
  assert.deepEqual([log.entityId, log.detail.reason], [u.id, 'Test gerekçesi']);
});

test('yönetici kendini kapatamaz veya yetkisini kaldıramaz', async () => {
  const a = await admin();
  assert.equal((await a.client.send('PATCH', `/api/admin/users/${a.id}/status`, { status: 'disabled', reason: 'Kendi hesabım' })).status, 409);
  assert.equal((await a.client.send('DELETE', `/api/admin/users/${a.id}/admin`)).status, 409);
});

test('kullanıcı listesi sunucuda süzülür ve sayfalanır; arama metni SQL olarak çalışmaz', async () => {
  const a = await admin();
  const tag = unique('arama');
  for (let i = 0; i < 7; i++) await t.user({ email: `${tag}-${i}@example.com` });
  const p1 = (await a.client.get(`/api/admin/users?search=${tag}&pageSize=5&sort=email&dir=asc`)).body;
  assert.deepEqual([p1.total, p1.items.length, p1.items[0].email], [7, 5, `${tag}-0@example.com`]);
  assert.equal((await a.client.get(`/api/admin/users?search=${tag}&pageSize=5&page=2`)).body.items.length, 2);
  assert.equal((await a.client.get(`/api/admin/users?search=${encodeURIComponent("' OR 1=1 --")}`)).body.total, 0);
  assert.equal((await a.client.get('/api/admin/users?search=%25%25')).body.total, 0, '% işareti joker değildir');
  assert.equal((await a.client.get('/api/admin/users?sort=password_hash')).status, 400);
  assert.doesNotMatch(JSON.stringify(p1), /argon2|password/i);
});

test('üniversite e-posta uzantısı panelden değiştirilebilir', async () => {
  const a = await admin();
  assert.equal((await a.client.send('PUT', '/api/admin/settings', { studentEmailDomains: ['ogrenci.example.edu.tr'], retention: { transcriptMonths: 6, applicantMonths: 24, mailMonths: 6 } })).status, 204);
  assert.equal((await t.client().post('/api/auth/register', { email: `${unique()}@ogrenci.example.edu.tr`, fullName: 'Yeni Öğrenci' })).status, 202);
  assert.equal((await t.client().post('/api/auth/register', { email: `${unique()}@ogr.balikesir.edu.tr`, fullName: 'Yeni Öğrenci' })).status, 400);
  await t.db.deleteFrom('app_settings').execute();
});

test('denetim kaydı veritabanında değiştirilemez ve silinemez', async () => {
  await t.db.insertInto('audit_logs').values({ action: 'test.kaydi', detail: '{}' }).execute();
  await assert.rejects(t.db.updateTable('audit_logs').set({ action: 'x' }).execute(), /degistirilemez/);
  await assert.rejects(t.db.deleteFrom('audit_logs').execute(), /degistirilemez/);
});

test('bozuk istekler iç ayrıntı sızdırmaz, güvenlik başlıkları gelir', async () => {
  const res = await fetch(`${t.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bozuk' });
  const text = await res.text();
  assert.equal(res.status, 400);
  assert.doesNotMatch(text, /stack|node_modules|SyntaxError/);
  assert.match(res.headers.get('content-security-policy')!, /script-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
  const big = await fetch(`${t.base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'a'.repeat(300_000) }) });
  assert.equal(big.status, 413);
});

test('genel istek sınırı uygulanır', async () => {
  const limited = await startApp({ RATE_LIMIT_PER_MINUTE: '5' });
  try {
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await limited.client().get('/api/health')).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  } finally { await limited.close(); }
});

test('üretimde HTTPS ve SMTP ayarı olmadan açılmaz', () => {
  const env = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', APP_SECRET: 'gizli-deger'.repeat(5), APP_URL: 'http://ornek.test' };
  assert.throws(() => readConfig(env), (e: Error) => /SMTP_URL/.test(e.message) && /APP_URL/.test(e.message) && !e.message.includes('gizli-deger'));
});

test('istek sınırı kişi başınadır: aynı IP’deki iki kişi birbirini engellemez', async () => {
  const limited = await startApp({ RATE_LIMIT_PER_MINUTE: '8' });
  try {
    const a = await limited.user(), b = await limited.user();
    const codes: number[] = [];
    for (let i = 0; i < 9; i++) codes.push((await a.client.get('/api/events')).status);
    assert.equal(codes.at(-1), 429);
    assert.equal((await b.client.get('/api/events')).status, 200);
  } finally { await limited.close(); }
});
