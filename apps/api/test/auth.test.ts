import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PASSWORD, startApp, type TestApp, tokenFrom, unique } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());
const student = () => `${unique('ogrenci')}@ogr.balikesir.edu.tr`;
/** Gönderim sırası garanti değildir; e-posta alıcısına göre aranır. */
const mailTo = (to: string) => t.mails.findLast((m) => m.to === to)!;
const clearThrottle = () => t.db.deleteFrom('login_throttles').execute();

test('kayıt yalnızca üniversite e-postasıyla yapılır', async () => {
  const r = await t.client().post('/api/auth/register', { email: 'biri@gmail.com', fullName: 'Biri Kişi' });
  assert.equal(r.status, 400);
  assert.match(r.body.error.fields.email, /ogr\.balikesir/);
  // Benzer görünen alan adı kabul edilmez.
  assert.equal((await t.client().post('/api/auth/register', { email: 'a@ogr.balikesir.edu.tr.example.com', fullName: 'Biri Kişi' })).status, 400);
});

test('kayıt, etkinleştirme ve ilk giriş; bağlantı ikinci kez çalışmaz', async () => {
  const email = student();
  const c = t.client();
  assert.equal((await c.post('/api/auth/register', { email, fullName: 'Yeni Öğrenci' })).status, 202);
  assert.equal((await c.login(email)).status, 401);
  await t.sendMail();
  const token = tokenFrom(mailTo(email));
  const stored = await t.db.selectFrom('account_tokens').selectAll().execute();
  assert.ok(stored.every((s) => !s.token_hash.toString().includes(token)), 'anahtar açık halde saklanmaz');
  assert.equal((await c.post('/api/auth/complete-token', { token, password: PASSWORD })).status, 204);
  assert.equal((await c.get('/api/auth/me')).body.user.email, email);
  const again = await t.client().post('/api/auth/complete-token', { token, password: 'baska uzun bir sifre' });
  assert.equal(again.body.error.code, 'token_invalid');
  assert.equal((await t.client().login(email)).status, 204);
});

test('aynı bağlantı eş zamanlı iki istekte yalnızca bir kez kullanılır', async () => {
  const u = await t.user();
  await t.client().post('/api/auth/forgot-password', { email: u.email });
  await t.sendMail();
  const token = tokenFrom(mailTo(u.email));
  const rs = await Promise.all([1, 2, 3, 4].map((i) => t.client().post('/api/auth/complete-token', { token, password: `yarisan uzun sifre ${i}` })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 400, 400, 400]);
});

test('süresi dolmuş bağlantı reddedilir', async () => {
  const u = await t.user();
  await t.client().post('/api/auth/forgot-password', { email: u.email });
  await t.sendMail();
  await t.db.updateTable('account_tokens').set({ expires_at: new Date(Date.now() - 1000) }).where('user_id', '=', u.id).execute();
  assert.equal((await t.client().post('/api/auth/complete-token', { token: tokenFrom(mailTo(u.email)), password: 'yepyeni uzun sifre' })).body.error.code, 'token_invalid');
});

test('şifre sıfırlama bütün eski oturumları kapatır', async () => {
  const u = await t.user();
  await t.client().post('/api/auth/forgot-password', { email: u.email });
  await t.sendMail();
  assert.equal((await t.client().post('/api/auth/complete-token', { token: tokenFrom(mailTo(u.email)), password: 'yepyeni uzun sifre' })).status, 204);
  assert.equal((await u.client.get('/api/auth/me')).body.user, null);
});

test('hesabın var olup olmadığı yanıtlardan anlaşılmaz', async () => {
  const u = await t.user({ email: student() });
  const strip = (r: { status: number; body: any }) => ({ s: r.status, code: r.body?.error?.code, m: r.body?.error?.message });
  const known = await t.client().post('/api/auth/forgot-password', { email: u.email });
  const missing = await t.client().post('/api/auth/forgot-password', { email: student() });
  assert.deepEqual(strip(known), strip(missing));
  assert.deepEqual(strip(await t.client().post('/api/auth/register', { email: u.email, fullName: 'Deneme Kişi' })), strip(await t.client().post('/api/auth/register', { email: student(), fullName: 'Deneme Kişi' })));
  assert.deepEqual(strip(await t.client().login(u.email, 'yanlis sifre 1')), strip(await t.client().login('olmayan@example.com', 'yanlis sifre 1')));
});

test('beş yanlış denemeden sonra doğru şifre de kabul edilmez', async () => {
  await clearThrottle();
  const u = await t.user();
  for (let i = 0; i < 5; i++) assert.equal((await t.client().login(u.email, 'yanlis sifre')).status, 401);
  assert.equal((await t.client().login(u.email)).status, 429);
  await clearThrottle();
});

test('eş zamanlı denemeler giriş sınırını aşamaz', async () => {
  await clearThrottle();
  const u = await t.user();
  const rs = await Promise.all(Array.from({ length: 20 }, () => t.client().login(u.email, 'yanlis sifre')));
  assert.equal(rs.filter((r) => r.status === 401).length, 5);
  assert.equal(rs.filter((r) => r.status === 429).length, 15);
  await clearThrottle();
});

test('CSRF anahtarı olmayan veya başka siteden gelen istek reddedilir', async () => {
  const u = await t.user();
  const { csrf } = u.client;
  u.client.csrf = '';
  assert.equal((await u.client.post('/api/auth/logout')).body.error.code, 'csrf');
  const other = await t.user();
  u.client.csrf = other.client.csrf;
  assert.equal((await u.client.post('/api/auth/logout')).body.error.code, 'csrf');
  u.client.csrf = csrf;
  assert.equal((await u.client.send('POST', '/api/auth/logout', undefined, { origin: 'https://kotu.example' })).status, 403);
  assert.equal((await t.client().send('POST', '/api/auth/login', { email: u.email, password: PASSWORD }, { origin: 'https://kotu.example' })).status, 403);
  assert.equal((await u.client.post('/api/auth/logout')).status, 204);
  assert.equal((await u.client.get('/api/auth/me')).body.user, null);
});

test('zorunlu şifre değişikliği yapılmadan başka işlem yapılamaz', async () => {
  const u = await t.user({ roles: [['system_admin', null]] });
  await t.db.updateTable('users').set({ must_change_password: true }).where('id', '=', u.id).execute();
  assert.equal((await u.client.get('/api/admin/users')).body.error.code, 'password_change_required');
  const old = u.client.cookie;
  assert.equal((await u.client.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'yepyeni uzun sifre' })).status, 204);
  assert.notEqual(u.client.cookie, old, 'oturum anahtarı yenilenir');
  assert.equal((await u.client.get('/api/admin/users')).status, 200);
});

test('zayıf şifreler reddedilir', async () => {
  const u = await t.user({ email: `ahmetcan${unique()}@example.com` });
  for (const newPassword of ['kisa', 'aaaaaaaaaaaa', '1234567890', `${u.email.split('@')[0]}!!`])
    assert.equal((await u.client.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword })).status, 400, newPassword);
});

test('başkasının oturumu kapatılamaz', async () => {
  const a = await t.user(), b = await t.user();
  const target = (await b.client.get('/api/auth/sessions')).body[0].id;
  assert.equal((await a.client.send('DELETE', `/api/auth/sessions/${target}`)).status, 404);
  assert.equal((await b.client.get('/api/auth/sessions')).status, 200);
});

test('profil adresleri yalnızca http(s) olabilir', async () => {
  const u = await t.user();
  const base = { fullName: 'Yeni Ad', phone: '', bio: '', portfolioUrl: '' };
  assert.equal((await u.client.send('PATCH', '/api/auth/profile', { ...base, githubUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal((await u.client.send('PATCH', '/api/auth/profile', { ...base, githubUrl: 'https://github.com/ornek' })).status, 204);
});

test('SMTP kapalıyken kayıt korunur, e-posta sonra yeniden gönderilir', async () => {
  const email = student();
  t.mail.fail = true;
  await t.client().post('/api/auth/register', { email, fullName: 'Kuyruk Testi' });
  await t.sendMail();
  const row = () => t.db.selectFrom('email_outbox').selectAll().where('to_email', '=', email).executeTakeFirstOrThrow();
  assert.equal((await row()).status, 'queued');
  assert.equal((await row()).last_error, 'SMTP kapalı');
  assert.ok(await t.db.selectFrom('users').select('id').where('email', '=', email).executeTakeFirst());
  t.mail.fail = false;
  const admin = await t.user({ roles: [['system_admin', null]] });
  assert.equal((await admin.client.post(`/api/admin/emails/${(await row()).id}/retry`)).status, 204);
  await t.sendMail();
  assert.equal((await row()).status, 'sent');
  assert.doesNotMatch(JSON.stringify(await row()), new RegExp(tokenFrom(mailTo(email))), 'kuyrukta anahtar bulunmaz');
});
