import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { fullName } from '@gj/shared';
import { writeZip } from '../src/common/zip';
import { samplePdf } from '../src/db/sample-pdf';
import { inspectBuild, inspectMaterial, inspectPdf } from '../src/files/inspect';
import { extractHtml5 } from '../src/jam/html5';
import { ORIGIN, PASSWORD, startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

test('bozuk istek sunucu hatası (500) üretmez: NUL karakteri, bilinmeyen karakter seti ve sıkıştırma', async () => {
  const u = await t.user({ roles: [['system_admin', null]] });
  const profile = { fullName: 'Ad Soyad', phone: '', bio: 'a\u0000b', githubUrl: '', portfolioUrl: '' };
  assert.equal((await u.client.send('PATCH', '/api/auth/profile', profile)).status, 400);
  assert.equal((await u.client.get('/api/admin/users?search=%00')).status, 400);
  for (const headers of [{ 'content-type': 'application/json; charset=xyz' }, { 'content-encoding': 'zzz' }, { 'content-encoding': 'gzip' }] as Record<string, string>[]) {
    const r = await t.client().send('POST', '/api/auth/login', {}, headers);
    assert.ok(r.status >= 400 && r.status < 500, `${JSON.stringify(headers)} -> ${r.status}`);
    assert.equal(r.body.error.code, 'bad_request');
  }
});

test('kayıt formundaki ad, e-postaya satır veya bağlantı taşıyamaz', async () => {
  for (const bad of ['Ali\n\nŞifreni yenile', 'Ali https://kotu.example', 'Ali www.kotu.com', 'Ali <b>', 'Ali\u2028Veli', 'ali@kotu.example']) assert.equal(fullName.safeParse(bad).success, false, bad);
  for (const good of ['Ayşe Gül Öztürk-Şen', "Conan O'Brien", 'Prof. Dr. Ali Işık', 'A.B. Yılmaz', 'Işıl Ünsal 2']) assert.equal(fullName.safeParse(good).success, true, good);
  const r = await t.client().post('/api/auth/register', { email: 'hedef@ogr.balikesir.edu.tr', fullName: 'Ali\n\nhttps://kotu.example' });
  assert.equal(r.status, 400);
  assert.equal(await t.db.selectFrom('users').select('id').where('email', '=', 'hedef@ogr.balikesir.edu.tr').executeTakeFirst(), undefined);
});

test('açık oturumda mevcut şifre sınırsız denenemez; asıl sahibin girişi kilitlenmez', async () => {
  const [a, b] = [await t.user(), await t.user()];
  const guess = (u: typeof a, currentPassword: string) => u.client.post('/api/auth/change-password', { currentPassword, newPassword: 'yepyeni uzun sifre' });
  for (let i = 0; i < 5; i++) assert.equal((await guess(a, 'yanlış')).status, 400);
  assert.equal((await guess(a, PASSWORD)).body.error.code, 'password_locked');
  assert.equal((await a.client.post('/api/my-data/delete-account', { password: PASSWORD })).body.error.code, 'password_locked');
  assert.equal((await t.client().login(a.email)).status, 204);
  // Birkaç yanlıştan sonra doğru yazan kişi engellenmez.
  for (let i = 0; i < 4; i++) await guess(b, 'yanlış');
  assert.equal((await guess(b, PASSWORD)).status, 204);
});

test('şifre sıfırlama isteği, hesap olsa da olmasa da en az aynı süreyi bekler', async () => {
  const u = await t.user();
  for (const email of [u.email, 'hic-yok@example.com']) {
    const started = performance.now();
    assert.equal((await t.client().post('/api/auth/forgot-password', { email })).status, 202);
    assert.ok(performance.now() - started >= 190, email);
  }
});

test('görsel ve paylaşım uçları dosya dışındaki dev form alanlarını belleğe almaz', async () => {
  const e = await t.event({ status: 'published' });
  const u = await t.user({ roles: [['organizer', e], ['participant', e]] });
  const id = '00000000-0000-4000-8000-000000000000';
  const send = (path: string, fields: number, size: number) => new Promise<number>((ok, no) => {
    const r = request(t.base + path, { method: 'POST', headers: { origin: ORIGIN, cookie: u.client.cookie, 'x-csrf-token': u.client.csrf, 'content-type': 'multipart/form-data; boundary=q' } }, (s) => { s.resume(); s.on('end', () => ok(s.statusCode!)); });
    r.on('error', no);
    for (let i = 0; i < fields; i++) r.write(`--q\r\nContent-Disposition: form-data; name="f${i}"\r\n\r\n${'a'.repeat(size)}\r\n`);
    r.end('--q--\r\n');
  });
  for (const path of [`/api/events/${e}/media`, `/api/events/${e}/images/logo`, `/api/events/${e}/teams/${id}/logo`, `/api/events/${e}/teams/${id}/game/cover`, `/api/events/${e}/sponsors/${id}/logo`]) {
    // Sınır aşılınca multer isteği okumayı bırakır; işleyici hiç çalışmaz.
    const body = await new Promise<string>((ok, no) => {
      const form = new FormData();
      for (let i = 0; i < 3; i++) form.append(`f${i}`, 'x');
      fetch(t.base + path, { method: 'POST', headers: { origin: ORIGIN, cookie: u.client.cookie, 'x-csrf-token': u.client.csrf }, body: form }).then((r) => r.text()).then(ok, no);
    });
    assert.equal(JSON.parse(body).error.code, 'bad_request', path);
    assert.ok([400, 413].includes(await send(path, 1, 200_000)), path);
  }
});

test('PDF denetimi: sahte "stream", sıkıştırılmamış veya adı gizlenmiş nesne akışı betiği saklayamaz', () => {
  const action = '/OpenAction << /S /JavaScript /JS (app.alert(1)) >>';
  const script = Buffer.from('1 0 << /S /JavaScript /JS (x) >>');
  const objStm = (dict: string, data: Buffer) => Buffer.concat([Buffer.from(`%PDF-1.5\n1 0 obj\n<< ${dict} >>\nstream\n`), data, Buffer.from('\nendstream\nendobj\n%%EOF')]);
  const bad: Record<string, Buffer> = {
    'yorumda stream': samplePdf(['x'], `%stream\n${action} `), 'metinde stream': samplePdf(['x'], `/Q (>>\nstream\n) ${action} `),
    'sıkıştırılmamış nesne akışı': objStm('/Type /ObjStm', script), 'kaçışlı süzgeç adı': objStm('/Type /ObjStm /Filter /Fl#61teDecode', deflateSync(script)),
    'kaçışlı akış adı': objStm('/Type /Obj#53tm /Filter /FlateDecode', deflateSync(script)), 'uzun sözlük': objStm(`/Type /ObjStm /Filter /FlateDecode /P (${'a'.repeat(700)})`, deflateSync(script)),
    'onaltılık süzgeç': objStm('/Type /ObjStm /Filter /ASCIIHexDecode', Buffer.from(`${script.toString('hex')}>`)),
  };
  for (const [name, data] of Object.entries(bad)) assert.throws(() => inspectPdf(data, 'transcript'), name);
  inspectPdf(samplePdf(['Sade belge']), 'transcript');
  inspectPdf(objStm('/Type /ObjStm /Filter /FlateDecode', deflateSync('1 0 << /Type /Page >>')), 'transcript');
  // Kaçış dizisiyle dolu 10 MB'lık dosya sunucuyu saniyelerce kilitlememeli.
  const started = performance.now();
  inspectPdf(Buffer.from(`%PDF-1.4\n${'#41'.repeat(3_300_000)}\n%%EOF`), 'transcript');
  assert.ok(performance.now() - started < 2000);
});

test('ZIP denetimi: dosya sayısı az yazılarak veya ad sonuna nokta konarak betik saklanamaz', () => {
  const files = [{ name: 'index.html', data: 'x' }, { name: 'kur.bat', data: 'x' }];
  const lying = writeZip(files);
  lying.writeUInt16LE(1, lying.length - 14); lying.writeUInt16LE(1, lying.length - 12);
  assert.throws(() => inspectBuild(lying, false));
  assert.throws(() => inspectMaterial(lying, 'a.zip', 'source'));
  for (const name of ['kur.bat.', 'kur.cmd ', 'kur.pif', 'C:/Windows/a.txt']) assert.throws(() => inspectBuild(writeZip([{ name, data: 'x' }]), false), name);
  inspectBuild(writeZip([{ name: 'oyun.exe', data: 'x' }, { name: 'veri/', data: '' }]), false);
});

test('INDEX.HTML adıyla yüklenen oyun index.html olarak açılır; her oynamada ZIP yeniden açılmaz', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gj-html5-')), zip = join(dir, 'a.zip');
  writeFileSync(zip, writeZip([{ name: 'Oyun/INDEX.HTML', data: 'x' }, { name: 'Oyun/a.js', data: '' }]));
  await extractHtml5(zip, join(dir, 'acik'));
  assert.deepEqual(readdirSync(join(dir, 'acik')).sort(), ['a.js', 'index.html']);
});

test('site sayfaları kamera, mikrofon ve konum iznini kapatır', async () => {
  assert.match((await t.client().raw('/api/health')).headers.get('permissions-policy')!, /camera=\(\).*microphone=\(\).*geolocation=\(\)/);
});
