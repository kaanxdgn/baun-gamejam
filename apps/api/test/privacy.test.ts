import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { samplePdf } from '../src/db/sample-pdf';
import { sampleGame } from '../src/db/sample-zip';
import { FilesService } from '../src/files/files.service';
import { ORIGIN, PASSWORD, startApp, type TestApp, unique } from './helpers';

let t: TestApp, facultyId: string, departmentId: string, no = 700000000;
before(async () => {
  t = await startApp();
  facultyId = (await t.db.insertInto('faculties').values({ name: unique('F') }).returning('id').executeTakeFirstOrThrow()).id;
  departmentId = (await t.db.insertInto('departments').values({ faculty_id: facultyId, name: 'B' }).returning('id').executeTakeFirstOrThrow()).id;
});
after(() => t.close());

const DAY = 86_400_000;
const days = (n: number) => new Date(Date.now() + n * DAY);
const root = () => t.app.get(FilesService, { strict: false }).root;
/** Gerçek yoldan yüklenmiş transkriptli başvuru. */
async function applied(o: Record<string, unknown> = {}) {
  const e = await t.event({ status: 'published', application_starts_at: days(-2), application_ends_at: days(2), programmer_quota: 5, designer_quota: 5 });
  await t.db.insertInto('application_fields').values({ event_id: e, key: 'motivation', label: 'Neden?', field_type: 'textarea' }).execute();
  const u = await t.user({ email: `${unique()}@ogr.balikesir.edu.tr` });
  await t.db.updateTable('users').set({ phone: '0500 999 8877', full_name: 'Gizem Örnek' }).where('id', '=', u.id).execute();
  const r = await u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', { data: samplePdf(['x']), name: 't.pdf' }, { fullName: 'Gizem Örnek', phone: '0500 999 8877', studentNo: String(++no), facultyId, departmentId, classYear: 2, gpa: '3,10', category: 'designer', answers: { motivation: 'Kişisel motivasyon yazısı' }, ...o });
  assert.ok(r.status < 300, JSON.stringify(r.body));
  const a = await t.db.selectFrom('applications as a').innerJoin('files as f', 'f.id', 'a.transcript_file_id').select(['a.id', 'a.motivation', 'a.student_no', 'f.storage_key', 'f.id as file']).where('a.user_id', '=', u.id).executeTakeFirstOrThrow();
  assert.equal(a.motivation, 'Kişisel motivasyon yazısı');
  return { e, u, ...a, path: join(root(), a.storage_key) };
}

test('saklama süresi dolan transkript diskten silinir, başvurunun kişisel alanları arşivde bile temizlenir', async () => {
  const old = await applied(), fresh = await applied();
  await t.db.updateTable('applications').set({ status: 'rejected' }).where('id', '=', old.id).execute();
  await t.db.updateTable('events').set({ results_at: days(-800), status: 'archived' }).where('id', '=', old.e).execute();
  assert.ok(existsSync(old.path));
  await t.retain(); await t.retain();
  assert.ok(!existsSync(old.path) && existsSync(fresh.path));
  const a = await t.db.selectFrom('applications').selectAll().where('id', '=', old.id).executeTakeFirstOrThrow();
  assert.deepEqual([a.phone, a.motivation, Number(a.gpa), a.status, a.category], ['', null, 0, 'rejected', 'designer']);
  assert.ok(a.anonymized_at && a.student_no !== old.student_no && !JSON.stringify(a).includes(old.u.email) && !JSON.stringify(a).includes('Gizem'));
  assert.equal((await t.db.selectFrom('applications').select('phone').where('id', '=', fresh.id).executeTakeFirstOrThrow()).phone, '0500 999 8877');
  // İstisna yalnızca silme içindir; arşivdeki başvurunun sonucu yine değiştirilemez.
  await assert.rejects(t.db.updateTable('applications').set({ status: 'accepted' }).where('id', '=', old.id).execute(), /arsivlenmis/);
  const org = await t.user({ roles: [['organizer', old.e]] });
  assert.equal((await org.client.raw(`/api/events/${old.e}/applications/${old.id}/transcript`)).status, 404);
});

test('kişi verisini indirir ve şifresiyle hesabını siler; izi kalmaz', async () => {
  const x = await applied();
  const other = await t.user();
  const data = (await x.u.client.get('/api/my-data')).body;
  assert.equal(data.applications[0].student_no, x.student_no);
  assert.ok(!JSON.stringify((await other.client.get('/api/my-data')).body).includes(x.student_no));
  assert.equal((await x.u.client.post('/api/my-data/delete-account', { password: 'yanlış şifre' })).status, 400);
  assert.equal((await x.u.client.post('/api/my-data/delete-account', { password: PASSWORD })).status, 204);
  assert.equal((await x.u.client.get('/api/auth/sessions')).status, 401);
  assert.equal((await t.client().login(x.u.email)).status, 401);
  assert.ok(!existsSync(x.path));
  const rows = JSON.stringify([
    await t.db.selectFrom('users').selectAll().where('id', '=', x.u.id).execute(), await t.db.selectFrom('applications').selectAll().where('user_id', '=', x.u.id).execute(), await t.db.selectFrom('email_outbox').selectAll().where('user_id', '=', x.u.id).execute(), await t.db.selectFrom('sessions').selectAll().where('user_id', '=', x.u.id).execute(),
  ]);
  for (const secret of [x.u.email, 'Gizem', '0500 999 8877', x.student_no, 'motivasyon']) assert.ok(!rows.includes(secret), secret);
  const admin = await t.user({ roles: [['system_admin', null]] });
  assert.equal((await admin.client.send('PATCH', `/api/admin/users/${x.u.id}/status`, { status: 'active', reason: 'yeniden aç' })).body.error.code, 'erased');
  // Aynı e-posta yeniden kayıt olabilir.
  assert.equal((await t.client().post('/api/auth/register', { email: x.u.email, fullName: 'Yeni Kişi' })).status, 202);
});

test('organizatör, yönetici ve hakedişi olan kişi hesabını kendi silemez', async () => {
  const e = await t.event({ status: 'published' });
  const [org, admin, teacher] = await Promise.all([t.user({ roles: [['organizer', e]] }), t.user({ roles: [['system_admin', null]] }), t.user({ roles: [['instructor', e]] })]);
  const tr = await t.db.insertInto('trainings').values({ event_id: e, title: 'x', starts_at: days(-1), ends_at: days(0) }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('earnings').values({ training_id: tr.id, user_id: teacher.id, role: 'instructor', planned_minutes: 60 }).execute();
  for (const [u, code] of [[org, 'organizer'], [admin, 'is_admin'], [teacher, 'has_earnings']] as const) assert.equal((await u.client.post('/api/my-data/delete-account', { password: PASSWORD })).body.error.code, code);
});

test('STORAGE=database: disk sıfırlansa da transkript, görsel ve tarayıcı oyunu geri gelir', async () => {
  const s = await startApp({ STORAGE: 'database' });
  try {
    const files = s.app.get(FilesService, { strict: false });
    const e = await s.event({ status: 'published' });
    const u = await s.user({ roles: [['participant', e], ['organizer', e]] });
    const meta = { ownerId: u.id, eventId: e };
    const pdf = samplePdf(['kalıcı']), zip = sampleGame('Kalıcı', '#123456');
    const id = await files.storeTranscript(s.db, { buffer: pdf, originalname: 'a.pdf' }, meta, async (f) => f);
    const team = await s.db.insertInto('teams').values({ event_id: e, name: 'T' }).returning('id').executeTakeFirstOrThrow();
    const g = await s.db.insertInto('games').values({ event_id: e, team_id: team.id, slug: 'k', name: 'K', description: 'x', published_at: new Date() }).returning('id').executeTakeFirstOrThrow();
    await s.db.updateTable('events').set({ jam_starts_at: days(-2), jam_ends_at: days(1) }).where('id', '=', e).execute();
    await files.storeBuild(s.db, { buffer: zip, originalname: 'g.zip' }, true, meta, async (build) => { await s.db.insertInto('game_submissions').values({ game_id: g.id, version_no: 1, submitted_by: u.id, build_file_id: build, html5_status: 'pending' }).execute(); });
    await s.extractGames();
    const play = async () => { const { url } = (await s.client().get(`/api/public/games/${g.id}/play`)).body; return fetch(s.base + new URL(url).pathname); };
    assert.equal((await play()).status, 200);
    rmSync(files.root, { recursive: true, force: true });
    const [a, b] = await Promise.all([play(), play()]);
    assert.deepEqual([a.status, b.status], [200, 200]);
    const f = await s.db.selectFrom('files').select('storage_key').where('id', '=', id).executeTakeFirstOrThrow();
    assert.ok(existsSync(await files.local(f.storage_key)));
    await files.markDeleted(s.db, id); await files.purge(id);
    assert.equal(await s.db.selectFrom('file_blobs').select('storage_key').where('storage_key', '=', f.storage_key).executeTakeFirst(), undefined);
  } finally { await s.close(); }
});

test('ziyaretçi önbelleği: girişli yanıt saklanmaz, yazma isteği önbelleği boşaltır, değişmeyen yanıt 304 döner', async () => {
  const mails = { send: async () => {} };
  const app = await createApp(readConfig({ ...process.env, NODE_ENV: 'development', APP_URL: ORIGIN, APP_SECRET: 't'.repeat(40), SMTP_URL: '', PUBLIC_CACHE_SECONDS: '60' }), mails);
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  try {
    const base = await app.getUrl();
    const e = await t.event({ status: 'draft' });
    const slug = (await t.db.selectFrom('events').select('slug').where('id', '=', e).executeTakeFirstOrThrow()).slug;
    const org = await t.user({ roles: [['organizer', e]] });
    const url = `${base}/api/public/events/${slug}`;
    // Organizatörün taslak ön izlemesi ziyaretçiye sızmaz.
    assert.equal((await fetch(url, { headers: { cookie: org.client.cookie } })).status, 200);
    assert.equal((await fetch(url)).status, 404);
    await t.db.updateTable('events').set({ status: 'published' }).where('id', '=', e).execute();
    const first = await fetch(url), second = await fetch(url);
    assert.deepEqual([first.status, first.headers.get('x-cache'), second.headers.get('x-cache')], [200, null, 'HIT']);
    assert.equal((await fetch(url, { headers: { cookie: org.client.cookie } })).headers.get('x-cache'), null);
    // fetch, koşullu istekte kendisi no-cache ekler; tarayıcının isteği http ile taklit edilir.
    assert.equal(await new Promise((ok) => request(url, { headers: { 'if-none-match': second.headers.get('etag')!, 'accept-encoding': 'gzip, deflate' } }, (r) => { r.resume(); ok(r.statusCode); }).end()), 304);
    await fetch(`${base}/api/auth/logout`, { method: 'POST' });
    assert.equal((await fetch(url)).headers.get('x-cache'), null);
  } finally { await app.close(); }
});
