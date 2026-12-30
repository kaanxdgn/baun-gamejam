import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { API_ROOT, readConfig } from '../src/config';
import { createMailTransport, devMailHint, MAIL_TRANSPORT, type MailTransport } from '../src/mail/transport';
import { portBusyMessage, stopCommand } from '../src/common/port';
import { restartWarning } from '../src/tools/mail-setup';
import { type FakeSmtp, fakeSmtp, mailText } from './fake-smtp';
import { ORIGIN, PASSWORD, startApp, type TestApp, unique } from './helpers';

/** Kayıttan SMTP bağlantısına kadar bütün yol: gerçek kuyruk, gerçek nodemailer, sahte sunucu. */
let t: TestApp, smtp: FakeSmtp;
const config = (o: Record<string, string> = {}) => readConfig({ NODE_ENV: 'test', DATABASE_URL: 'x', APP_URL: ORIGIN, APP_SECRET: 's'.repeat(40), SMTP_URL: `smtp://ali%40gmail.com:abcdefghijklmnop@127.0.0.1:${smtp.port}`, MAIL_FROM: 'BAUN Game Jam <ali@gmail.com>', ...o });
before(async () => {
  smtp = await fakeSmtp();
  t = await startApp();
  t.app.get<MailTransport>(MAIL_TRANSPORT).send = createMailTransport(config()).send;
});
beforeEach(() => { smtp.mode = 'kabul'; });
after(async () => { await t.close(); await smtp.close(); });

const student = () => `${unique('posta')}@ogr.balikesir.edu.tr`;
const register = (email: string) => t.client().post('/api/auth/register', { email, fullName: 'Deneme Öğrenci' });
const rows = (email: string) => t.db.selectFrom('email_outbox').selectAll().where('to_email', '=', email).orderBy('created_at').execute();
const row = async (email: string) => (await rows(email)).at(-1)!;
/** Dakika sınırını ve bekleme süresini beklemeden geçer. */
const age = (email: string) => t.db.updateTable('email_outbox').set({ created_at: new Date(Date.now() - 120_000) }).where('to_email', '=', email).execute();
const due = (email: string) => t.db.updateTable('email_outbox').set({ next_attempt_at: new Date() }).where('to_email', '=', email).execute();
const tokens = (email: string) => smtp.mails.filter((m) => m.to === email).map((m) => mailText(m.body).match(/#([\w-]+)/)![1]);
const complete = (token: string) => t.client().post('/api/auth/complete-token', { token, password: PASSWORD });

test('kayıt e-postası SMTP sunucusuna bozulmadan ulaşır, bağlantısı hesabı açar', async () => {
  const email = student();
  assert.equal((await register(email)).status, 202);
  await t.sendMail();
  const mail = smtp.mails.find((m) => m.to === email)!;
  assert.equal(mail.from, 'ali@gmail.com');
  const text = mailText(mail.body);
  assert.match(text, /Merhaba Deneme Öğrenci/);
  assert.match(text, new RegExp(`${ORIGIN}/hesap-etkinlestir#[\\w-]{43}\\n`));
  assert.equal((await complete(tokens(email)[0])).status, 204);
  assert.equal((await t.client().login(email)).status, 204);
  assert.deepEqual([(await row(email)).status, (await row(email)).last_error], ['sent', null]);
});

test('her gönderim hatasında kayıt durur, neden anlaşılır yazılır; yalnızca olmayan adres hemen bırakılır', async () => {
  const cases = [['alici-yok', 'failed', /^Alıcının e-posta sunucusu adresi reddetti.*550 5\.1\.1/], ['gecici', 'queued', /şu anda kabul etmiyor.*451/], ['kota', 'queued', /günlük gönderim sınırı/], ['kopar', 'queued', /bağlantı koptu/], ['yanlis-sifre', 'queued', /uygulama şifresi yanlış.*535/]] as const;
  for (const [mode, status, reason] of cases) {
    const email = student();
    smtp.mode = mode;
    assert.equal((await register(email)).status, 202, mode);
    await t.sendMail();
    let r = await row(email);
    assert.deepEqual([r.status, r.attempts], [status, 1], mode);
    assert.match(r.last_error!, reason);
    assert.doesNotMatch(r.last_error!, /abcdefghijklmnop/);
    // Sorun düzelince yönetici yeniden dener, aynı hesap açılır.
    smtp.mode = 'kabul';
    const admin = await t.user({ roles: [['system_admin', null]] });
    assert.equal((await admin.client.post(`/api/admin/emails/${r.id}/retry`)).status, 204);
    await t.sendMail();
    r = await row(email);
    assert.deepEqual([r.status, r.last_error], ['sent', null], mode);
    assert.equal((await complete(tokens(email)[0])).status, 204, mode);
  }
});

test('altı başarısız denemeden sonra gönderilemedi olur, kişi yeniden isteyince yeni e-posta gider', async () => {
  const email = student();
  smtp.mode = 'gecici';
  await register(email);
  for (let i = 0; i < 6; i++) { await due(email); await t.sendMail(); }
  assert.deepEqual([(await row(email)).status, (await row(email)).attempts], ['failed', 6]);
  smtp.mode = 'kabul';
  await age(email); await register(email); await t.sendMail();
  assert.equal((await rows(email)).length, 2);
  assert.equal((await complete(tokens(email)[0])).status, 204);
});

test('gönderilemeyen yeni e-posta eldeki bağlantıyı bozmaz; giden yeni e-posta eskisini geçersiz kılar', async () => {
  const email = student();
  await register(email); await t.sendMail();
  smtp.mode = 'gecici';
  await age(email); await register(email); await t.sendMail();
  assert.equal(tokens(email).length, 1);
  assert.equal((await complete(tokens(email)[0])).status, 204);

  const other = student();
  await register(other); await t.sendMail().then(() => { smtp.mode = 'kabul'; });
  await due(other); await t.sendMail();
  await age(other); await register(other); await t.sendMail();
  const [first, second] = tokens(other);
  assert.equal((await complete(first)).body.error.code, 'token_invalid');
  assert.equal((await complete(second)).status, 204);
});

test('bekleyen e-posta varken yeniden istemek ikinci satır açmaz, bekleyeni öne alır', async () => {
  const email = student();
  smtp.mode = 'gecici';
  await register(email); await t.sendMail();
  smtp.mode = 'kabul';
  await register(email); await t.sendMail();
  assert.equal((await row(email)).status, 'queued', 'bir dakika dolmadan öne alınmaz');
  await age(email); await register(email); await t.sendMail();
  assert.deepEqual((await rows(email)).map((r) => r.status), ['sent']);
  await register(email); await t.sendMail();
  assert.equal(tokens(email).length, 1, 'öne alınan e-posta da dakika sınırına girer');
});

test('aynı anda gelen istekler dakika sınırını birlikte geçemez', async () => {
  const u = await t.user({ email: student() });
  await Promise.all(Array.from({ length: 12 }, () => t.client().post('/api/auth/forgot-password', { email: u.email })));
  assert.equal((await rows(u.email)).length, 1);
});

test('hesap e-postası toplu duyuruların arkasında beklemez', async () => {
  const user = await t.user();
  await t.db.insertInto('email_outbox').values(Array.from({ length: 25 }, (_, i) => ({ to_email: `duyuru${i}@example.com`, user_id: user.id, template_key: 'announcement', next_attempt_at: new Date(Date.now() - 3600_000) }))).execute();
  const email = student();
  await register(email);
  const { MailWorker } = await import('../src/mail/mail.worker');
  await t.app.get(MailWorker, { strict: false }).tick();
  assert.equal((await row(email)).status, 'sent');
  await t.sendMail();
  assert.match((await row('duyuru0@example.com')).last_error!, /Örnek adres/);
});

test('yönetici yalnızca gönderilemeyenleri süzer; organizatör başka etkinliğinkini göremez', async () => {
  const bad = student(), good = student();
  await register(good); await t.sendMail();
  smtp.mode = 'yanlis-sifre';
  await register(bad); await t.sendMail();
  const admin = await t.user({ roles: [['system_admin', null]] });
  const list = (await admin.client.get('/api/admin/emails?filter=problem&pageSize=100')).body.items as { toEmail: string; lastError: string; nextAttemptAt: string }[];
  assert.ok(!list.some((m) => m.toEmail === good));
  const mine = list.find((m) => m.toEmail === bad)!;
  assert.match(mine.lastError, /uygulama şifresi/);
  assert.ok(new Date(mine.nextAttemptAt) > new Date());
  assert.equal((await admin.client.get('/api/admin/emails?filter=baska')).status, 400);
  const e = await t.event(), org = await t.user({ roles: [['organizer', e]] });
  assert.equal((await org.client.get(`/api/events/${e}/emails?filter=problem`)).body.total, 0);
  assert.equal((await org.client.get('/api/admin/emails?filter=problem')).status, 403);
});

test('şifreli bağlantı sunmayan sunucuya şifre gönderilmez', async () => {
  const plain = await fakeSmtp('127.0.0.2');
  try {
    await assert.rejects(() => Promise.resolve(createMailTransport(config({ SMTP_URL: `smtp://a:b@127.0.0.2:${plain.port}` })).send({ to: student(), subject: 'x', text: 'x' })), { code: 'ETLS' });
    assert.deepEqual([plain.logins, plain.mails.length], [0, 0]);
  } finally { await plain.close(); }
});

test('gönderim bilgisi yalnızca geliştirme ortamında verilir, hesabın varlığını ve bağlantıyı göstermez', async () => {
  assert.deepEqual(devMailHint(config({ NODE_ENV: 'development', SMTP_URL: '' })), { devMail: 'file' });
  assert.deepEqual(devMailHint(config({ NODE_ENV: 'development', SMTP_URL: 'kapali' })), { devMail: 'off' });
  assert.deepEqual(devMailHint(config({ NODE_ENV: 'development' })), {});
  assert.deepEqual(devMailHint(config({ NODE_ENV: 'development', SMTP_URL: '', APP_URL: 'https://oyun.example.com' })), {}, 'NODE_ENV unutulsa bile canlı adreste gösterilmez');
  assert.deepEqual(devMailHint(config({ NODE_ENV: 'production', SMTP_URL: 'kapali', APP_URL: 'https://oyun.example.com' })), {});
  const dev = await startApp({ NODE_ENV: 'development', SMTP_URL: '' }), prod = await startApp({ NODE_ENV: 'production', SMTP_URL: 'kapali', APP_URL: 'https://oyun.example.com' });
  try {
    const known = await t.user({ email: student() });
    for (const [app, body, origin] of [[dev, { devMail: 'file' }, ORIGIN], [prod, {}, 'https://oyun.example.com']] as const)
      for (const email of [known.email, student()]) {
        assert.deepEqual((await app.client().send('POST', '/api/auth/register', { email, fullName: 'Deneme Kişi' }, { origin })).body, body);
        assert.deepEqual((await app.client().send('POST', '/api/auth/forgot-password', { email }, { origin })).body, body);
      }
  } finally { await dev.close(); await prod.close(); }
});

test('APP_URL sonundaki eğik çizgi bağlantıyı bozmaz', () => assert.equal(config({ APP_URL: 'http://localhost:5173/' }).APP_URL, 'http://localhost:5173'));

const output = (p: ChildProcess) => new Promise<{ code: number | null; text: string }>((r) => { let text = ''; p.stdout!.on('data', (b) => { text += b; }); p.stderr!.on('data', (b) => { text += b; }); p.on('close', (code) => r({ code, text })); });
test('kapı doluyken sunucu ne yapılacağını Türkçe söyler ve başlamış gibi görünmez', async () => {
  const old = createServer();
  await new Promise<void>((r) => old.listen(0, r));
  const { port } = old.address() as { port: number };
  try {
    const { code, text } = await output(spawn(process.execPath, [join(API_ROOT, 'dist/src/main.js')], { env: { ...process.env, NODE_ENV: 'development', APP_URL: ORIGIN, APP_SECRET: 's'.repeat(40), SMTP_URL: '', PORT: String(port) } }));
    assert.equal(code, 1);
    assert.match(text, new RegExp(`${port} kapısı dolu`));
    assert.ok(text.includes(stopCommand(port)));
    assert.doesNotMatch(text, /successfully started|EADDRINUSE/);
  } finally { old.close(); }
  assert.equal(stopCommand(3000, 'darwin'), 'kill $(lsof -tiTCP:3000 -sTCP:LISTEN)');
  assert.doesNotMatch(portBusyMessage(3000, 'win32'), /lsof|kill -9/);
  assert.match(restartWarning(3000), /ESKİ ayarla/);
});
