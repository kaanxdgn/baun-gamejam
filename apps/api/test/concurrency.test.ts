import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Role } from '@gj/shared';
import { sql } from 'kysely';
import pg from 'pg';
import sharp from 'sharp';
import { samplePdf } from '../src/db/sample-pdf';
import { sampleGame } from '../src/db/sample-zip';
import { limiter } from '../src/common/limit';
import { FilesService } from '../src/files/files.service';
import { notify } from '../src/mail/notices';
import { type Reply, startApp, type TestApp, unique } from './helpers';

/** Aynı anda gelen isteklerde kuralların bozulmadığını ve hiçbir isteğin beklenmeyen hatayla dönmediğini sınar. */
let t: TestApp, facultyId: string, departmentId: string;
before(async () => {
  t = await startApp();
  facultyId = (await t.db.insertInto('faculties').values({ name: unique('F') }).returning('id').executeTakeFirstOrThrow()).id;
  departmentId = (await t.db.insertInto('departments').values({ faculty_id: facultyId, name: 'B' }).returning('id').executeTakeFirstOrThrow()).id;
});
after(() => t.close());

const H = 3600_000;
const hours = (h: number) => new Date(Date.now() + h * H);
type User = Awaited<ReturnType<TestApp['user']>>;
let no = 400000000;
const member = (e: string, ...roles: Role[]) => t.user({ roles: roles.map((r): [Role, string] => [r, e]) });
const codes = (rs: Reply[]) => rs.map((r) => r.body?.error?.code ?? r.status).sort();
const expected = (rs: Reply[]) => { const bad = rs.filter((r) => r.status >= 500 || r.body?.error?.message.startsWith('Aradığın sayfa') || r.body?.error?.code === 'retry'); assert.deepEqual(bad.map((r) => r.body), [], 'beklenmeyen hata veya kilitlenme'); return rs; };
const pdf = { data: samplePdf(['Test']), name: 'transkript.pdf' };
const form = (o: Record<string, unknown> = {}) => ({ fullName: 'Aday Kişi', phone: '0500 000 00 00', studentNo: String(++no), facultyId, departmentId, classYear: 1, gpa: '3,10', category: 'programmer', answers: {}, ...o });
const openEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', application_starts_at: hours(-48), application_ends_at: hours(48), programmer_quota: 3, designer_quota: 3, ...o });
/** Belgesi onaylı başvuru, doğrudan veritabanına. */
async function applicant(e: string, status: 'submitted' | 'accepted' | 'waitlisted' = 'submitted', o: { rank?: number; roles?: [Role, string][] } = {}) {
  const u = await t.user({ email: `${unique('aday')}@ogr.balikesir.edu.tr`, roles: o.roles });
  const f = await t.db.insertInto('files').values({ owner_id: u.id, event_id: e, purpose: 'transcript', original_name: 'a.pdf', storage_key: unique('k'), mime_type: 'application/pdf', size_bytes: 1, sha256: Buffer.from('x') }).returning('id').executeTakeFirstOrThrow();
  const { id } = await t.db.insertInto('applications').values({ event_id: e, user_id: u.id, full_name: 'Aday', student_no: String(++no), phone: '0', email: u.email, faculty_id: facultyId, department_id: departmentId, class_year: 1, gpa: 3, category: 'programmer', transcript_file_id: f.id, status, student_verified_at: new Date(), waitlist_rank: o.rank ?? null }).returning('id').executeTakeFirstOrThrow();
  return { ...u, applicationId: id };
}
const acceptedCount = async (e: string) => (await t.db.selectFrom('applications').select('id').where('event_id', '=', e).where('status', '=', 'accepted').execute()).length;
const accept = { status: 'accepted', reason: 'Test gerekçesi' };
const jamEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', jam_starts_at: hours(-2), jam_ends_at: hours(2), results_at: hours(48), programmer_quota: 100, designer_quota: 100, ...o });
const info = { name: 'Oyun', description: 'Yeterince uzun açıklama', genre: '', engine: '', technologies: [], instructions: '', videoUrl: '' };
const sub = { notes: '', sourceUrl: 'https://github.com/a/b', downloadUrl: '' };
const submit = (u: User, url: string, data: Buffer | null = null, o: object = {}) => u.client.upload('POST', `${url}/submissions`, 'file', data && { data, name: 'oyun.zip', type: 'application/zip' }, { ...sub, ...o });
async function team(e: string, ...members: User[]) {
  const { id } = await t.db.insertInto('teams').values({ event_id: e, name: unique('Takım') }).returning('id').executeTakeFirstOrThrow();
  for (const m of members) await t.db.insertInto('team_members').values({ team_id: id, event_id: e, user_id: m.id, category: 'programmer' }).execute();
  return { id, url: `/api/events/${e}/teams/${id}` };
}
const camper = (e: string) => applicant(e, 'accepted', { roles: [['participant', e]] });
/** Söz verilen sürede bitmezse false döner. */
const within = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms).unref())]);

test('40 aday aynı anda başvururken organizatörler kabul ve puan verir; kayıp ve fazlalık olmaz', async () => {
  const e = await openEvent();
  const [o1, o2, ...ready] = await Promise.all([member(e, 'organizer'), member(e, 'organizer'), ...Array.from({ length: 8 }, () => applicant(e))]);
  const people = await Promise.all(Array.from({ length: 40 }, () => t.user({ email: `${unique('aday')}@ogr.balikesir.edu.tr` })));
  const [sent, decided] = await Promise.all([
    Promise.all(people.map((u) => u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', pdf, form()))),
    Promise.all((ready as Awaited<ReturnType<typeof applicant>>[]).flatMap((a) => [o1, o2].map((o) => o.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept)))),
  ]);
  assert.ok(expected(sent).every((r) => r.status === 204));
  assert.equal(expected(decided).filter((r) => r.status === 204).length, 3);
  assert.equal(await acceptedCount(e), 3);
  const apps = await t.db.selectFrom('applications').select('id').where('event_id', '=', e).execute();
  assert.equal(apps.length, 48);
  // Kabul edilen kişi başına tam bir davet vardır.
  assert.equal((await t.db.selectFrom('invitations as i').innerJoin('applications as a', 'a.id', 'i.application_id').select('i.id').where('a.event_id', '=', e).execute()).length, 3);
});

test('aynı öğrenci numarasıyla iki kişi aynı anda başvurursa yalnızca biri kaydolur', async () => {
  const e = await openEvent(), same = form();
  const people = await Promise.all(Array.from({ length: 6 }, () => t.user({ email: `${unique('aday')}@ogr.balikesir.edu.tr` })));
  const rs = expected(await Promise.all(people.map((u) => u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', pdf, same))));
  assert.deepEqual(codes(rs), [204, ...Array(5).fill('duplicate_application')]);
});

test('ret, kabul, yedekten çağırma ve kontenjan düşürme aynı anda gelirse kontenjan aşılmaz', async () => {
  for (let round = 0; round < 5; round++) {
    const e = await openEvent({ application_ends_at: hours(-1), description: 'x', location: 'x', contact_email: 'a@example.com', rules: 'x', training_starts_at: hours(100), training_ends_at: hours(110), jam_starts_at: hours(120), jam_ends_at: hours(130), results_at: hours(140) });
    const org = await member(e, 'organizer');
    const wait = await Promise.all([1, 2, 3].map((rank) => applicant(e, 'waitlisted', { rank })));
    const extra = await applicant(e);
    const first = await Promise.all(Array.from({ length: 3 }, () => applicant(e)));
    for (const a of first) assert.equal((await org.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept)).status, 204);
    const managed = (await org.client.get(`/api/events/${e}`)).body;
    const rs = expected(await Promise.all([
      ...first.slice(0, 2).map((a) => a.client.post(`/api/events/${e}/my-invitation`, { accept: false })),
      // Aynı davete çift tıklama ve iki sekmeden zıt yanıt.
      first[2].client.post(`/api/events/${e}/my-invitation`, { accept: true }), first[2].client.post(`/api/events/${e}/my-invitation`, { accept: false }),
      org.client.post(`/api/events/${e}/applications/${extra.applicationId}/decision`, accept),
      org.client.post(`/api/events/${e}/applications/${wait[0].applicationId}/decision`, accept),
      org.client.send('PATCH', `/api/events/${e}`, { ...managed, programmerQuota: 2, tagline: '', contactPhone: '', confirmationDeadline: null }),
    ]));
    assert.equal(rs.slice(2, 4).filter((r) => r.status === 204).length, 1, 'davete tek yanıt verilir');
    const { programmer_quota: quota } = await t.db.selectFrom('events').select('programmer_quota').where('id', '=', e).executeTakeFirstOrThrow();
    const n = await acceptedCount(e);
    assert.ok(n <= quota, `${n} kabul, kontenjan ${quota}`);
    // Etkin daveti olan ile kabul edilen aynı kişilerdir.
    const active = await t.db.selectFrom('invitations as i').innerJoin('applications as a', 'a.id', 'i.application_id').select('a.status').where('a.event_id', '=', e).where('i.status', 'in', ['pending', 'confirmed']).execute();
    assert.deepEqual(active.map((a) => a.status), Array(n).fill('accepted'));
  }
});

test('aynı kişi aynı anda birkaç takıma taşınır ve ayrılırsa tek etkin üyeliği kalır', async () => {
  for (let round = 0; round < 4; round++) {
    const e = await jamEvent({ jam_starts_at: hours(5), jam_ends_at: hours(9) });
    const [o1, o2, u] = await Promise.all([member(e, 'organizer'), member(e, 'organizer'), camper(e)]);
    const teams = await Promise.all([team(e, u), team(e), team(e), team(e)]);
    const move = (o: User, id: string) => o.client.post(`/api/events/${e}/teams-move`, { userId: u.id, teamId: id, reason: 'Denge için' });
    expected(await Promise.all([move(o1, teams[1].id), move(o2, teams[2].id), move(o1, teams[3].id), ...(round % 2 ? [u.client.post(`/api/events/${e}/leave`, { reason: 'Katılamıyorum' })] : [])]));
    const live = await t.db.selectFrom('team_members').select('id').where('event_id', '=', e).where('user_id', '=', u.id).where('left_at', 'is', null).execute();
    const role = await t.db.selectFrom('role_assignments').select('id').where('event_id', '=', e).where('user_id', '=', u.id).where('role', '=', 'participant').execute();
    assert.equal(live.length, role.length, 'rolü olmayanın üyeliği kalmaz');
  }
});

test('bir takımın süren teslimi diğer takımların teslimini bekletmez', async () => {
  const e = await jamEvent();
  const [a, b] = await Promise.all([camper(e), camper(e)]);
  const [x, y] = [await team(e, a), await team(e, b)];
  for (const [u, tm] of [[a, x], [b, y]] as const) assert.equal((await u.client.send('PUT', `${tm.url}/game`, info)).status, 204);
  let slow!: Promise<Reply>;
  await t.db.transaction().execute(async (trx) => {
    // A takımının teslimi yarıda bekletilir (büyük dosya yazılıyor gibi).
    await trx.selectFrom('games').select('id').where('team_id', '=', x.id).forUpdate().execute();
    slow = submit(a, x.url);
    assert.equal(await within(slow, 300), false);
    assert.ok(await within(submit(b, y.url).then((r) => assert.equal(r.status, 204)), 3000), 'B takımı A takımını beklememeli');
  });
  assert.equal((await slow).status, 204);
});

test('teslim sürerken takım üyeliği değişikliği sırasını bekler', async () => {
  const e = await jamEvent();
  const [org, a] = await Promise.all([member(e, 'organizer'), camper(e)]);
  const x = await team(e, a);
  assert.equal((await a.client.send('PUT', `${x.url}/game`, info)).status, 204);
  let slow!: Promise<Reply>, change!: Promise<Reply>;
  await t.db.transaction().execute(async (trx) => {
    await trx.selectFrom('games').select('id').where('team_id', '=', x.id).forUpdate().execute();
    slow = submit(a, x.url);
    await within(slow, 300);
    change = org.client.post(`/api/events/${e}/teams-move`, { userId: a.id, teamId: null, reason: 'Ayrılmak istedi' });
    assert.equal(await within(change, 500), false, 'üyelik değişikliği teslim bitmeden uygulanmaz');
  });
  assert.equal((await slow).status, 204);
  assert.equal((await change).status, 204);
  assert.equal((await submit(a, x.url)).status, 403, 'takımdan çıkarılan kişi artık teslim edemez');
});

test('30 takım son dakikada aynı anda, üyeleri de çift tıklayarak teslim eder', async () => {
  const e = await jamEvent();
  const org = await member(e, 'organizer');
  const zip = sampleGame('Yük', '#335577');
  const list = await Promise.all(Array.from({ length: 30 }, async () => { const u = await camper(e); return { u, tm: await team(e, u) }; }));
  // Adları aynı oyunlar: adresler (slug) çakışmamalı.
  assert.ok(expected(await Promise.all(list.map(({ u, tm }) => u.client.send('PUT', `${tm.url}/game`, info)))).every((r) => r.status === 204));
  const [rs] = await Promise.all([
    Promise.all(list.flatMap(({ u, tm }) => [submit(u, tm.url, zip, { html5: true }), submit(u, tm.url, zip, { html5: true })])),
    org.client.post(`/api/events/${e}/extensions`, { teamId: null, newDeadline: hours(3).toISOString(), reason: 'Elektrik kesildi' }),
  ]);
  assert.ok(expected(rs).every((r) => r.status === 204));
  const rows = await t.db.selectFrom('game_submissions as s').innerJoin('games as g', 'g.id', 's.game_id').select(['g.id', 's.version_no']).where('g.event_id', '=', e).execute();
  assert.equal(new Set(rows.map((r) => `${r.id}:${r.version_no}`)).size, 60);
  assert.ok(rows.every((r) => r.version_no <= 2), 'sürüm numarası atlamaz');
  assert.equal(new Set((await t.db.selectFrom('games').select('slug').where('event_id', '=', e).execute()).map((g) => g.slug)).size, 30);
  while (await t.extractGames()); // Kuyrukta kalan oyunlar diğer test dosyalarını etkilemesin.
  const states = await t.db.selectFrom('game_submissions as s').innerJoin('games as g', 'g.id', 's.game_id').select('s.html5_status').where('g.event_id', '=', e).execute();
  assert.ok(states.every((x) => x.html5_status === 'ready'));
});

test('jüri çift tıklar, sonuç hesaplanır ve kesinleşir: onaylı puan ile sonuç hep tutarlı kalır', async () => {
  const e = await jamEvent();
  const [org, j1, j2, u] = await Promise.all([member(e, 'organizer'), member(e, 'jury'), member(e, 'jury'), camper(e)]);
  const x = await team(e, u);
  await u.client.send('PUT', `${x.url}/game`, info);
  assert.equal((await submit(u, x.url)).status, 204);
  const { id: game } = await t.db.selectFrom('games').select('id').where('team_id', '=', x.id).executeTakeFirstOrThrow();
  const { id: c } = await t.db.insertInto('evaluation_criteria').values({ event_id: e, scope: 'jury', name: 'Oynanış', weight: 100, min_score: 0, max_score: 10 }).returning('id').executeTakeFirstOrThrow();
  await t.db.updateTable('events').set({ jam_ends_at: hours(-1) }).where('id', '=', e).execute();
  const put = (j: User, score: number) => j.client.send('PUT', `/api/events/${e}/jury/games/${game}`, { scores: { [c]: score }, feedback: 'Güzel bir oyun olmuş', submit: true });
  const rs = expected(await Promise.all([put(j1, 2), put(j1, 4), put(j1, 6), put(j1, 8)]));
  assert.deepEqual(codes(rs), [204, 'evaluation_locked', 'evaluation_locked', 'evaluation_locked']);
  const steps = expected(await Promise.all([put(j2, 10), org.client.post(`/api/events/${e}/results`, { allowMissing: true }), org.client.post(`/api/events/${e}/results/finalize`)]));
  assert.ok(steps.length);
  if ((await t.db.selectFrom('events').select('results_finalized_at').where('id', '=', e).executeTakeFirstOrThrow()).results_finalized_at === null) {
    await org.client.post(`/api/events/${e}/results`, { allowMissing: true });
    assert.equal((await org.client.post(`/api/events/${e}/results/finalize`)).status, 204);
  }
  const { rows } = await sql<{ real: string; saved: string }>`SELECT (SELECT avg(score) * 10 FROM jury_scores s JOIN jury_evaluations v ON v.id = s.evaluation_id WHERE v.game_id = ${game} AND v.status = 'submitted') AS real, (SELECT final_score FROM game_results WHERE game_id = ${game}) AS saved`.execute(t.db);
  assert.equal(Number(rows[0].saved), Number(rows[0].real));
});

test('QR, elle giriş ve kapanış aynı ana denk gelirse kişi başına tek kayıt olur', async () => {
  const e = await t.event({ status: 'published' });
  const org = await member(e, 'organizer');
  const kids = await Promise.all(Array.from({ length: 20 }, () => member(e, 'participant')));
  const { id: tr } = await t.db.insertInto('trainings').values({ event_id: e, title: 'Unity', starts_at: hours(-1), ends_at: hours(1) }).returning('id').executeTakeFirstOrThrow();
  const { id: s } = await t.db.insertInto('attendance_sessions').values({ training_id: tr, label: 'Giriş', starts_at: hours(-1), late_after: hours(0.5), closes_at: hours(1) }).returning('id').executeTakeFirstOrThrow();
  const { token } = (await org.client.post(`/api/events/${e}/sessions/${s}/qr`)).body;
  assert.ok(token);
  const [scans] = await Promise.all([
    Promise.all(kids.flatMap((k) => [k.client.post('/api/attendance/check-in', { token }), k.client.post('/api/attendance/check-in', { token })])),
    Promise.all(kids.slice(0, 10).map((k) => org.client.send('PUT', `/api/events/${e}/sessions/${s}/records/${k.id}`, { status: 'present' }))),
  ]);
  expected(scans);
  await t.db.updateTable('attendance_sessions').set({ closes_at: hours(-0.001), late_after: hours(-0.5) }).where('id', '=', s).execute();
  await Promise.all([t.closeSessions(), t.closeSessions(), ...kids.map((k) => k.client.post('/api/attendance/check-in', { token }))]);
  const rows = await t.db.selectFrom('attendance_records').select(['user_id', 'status']).where('session_id', '=', s).execute();
  assert.equal(rows.length, 20);
  assert.ok(rows.every((r) => r.status === 'present'), 'katılan kişi kapanışta yok yazılmaz');
});

test('şifremi unuttum isteği aynı anda çok kez gelse de tek e-posta kuyruğa girer', async () => {
  const u = await t.user();
  await Promise.all(Array.from({ length: 12 }, () => t.client().post('/api/auth/forgot-password', { email: u.email })));
  assert.equal((await t.db.selectFrom('email_outbox').select('id').where('user_id', '=', u.id).execute()).length, 1);
});

test('hesap silme ile kabul aynı anda gelirse kilitlenme olmaz, silinen kişi kabul listesinde kalmaz', async () => {
  for (let round = 0; round < 8; round++) {
    const e = await openEvent();
    const [org, admin, a] = await Promise.all([member(e, 'organizer'), t.user({ roles: [['system_admin', null]] }), applicant(e)]);
    const rs = expected(await Promise.all([org.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept), a.client.post('/api/my-data/delete-account', { password: 'mavi kapı uzun yol' }), admin.client.get('/api/admin/users')]));
    assert.equal(rs[1].status, 204, JSON.stringify(rs[1].body));
    assert.equal(await acceptedCount(e), 0);
    assert.equal((await t.db.selectFrom('invitations').select('id').where('application_id', '=', a.applicationId).where('status', 'in', ['pending', 'confirmed']).execute()).length, 0);
  }
});

test('hesap silme önce etkinliği kilitler; ters sırayla kilitlenme olamaz', async () => {
  const e = await openEvent(), a = await applicant(e);
  let erase!: Promise<Reply>;
  await t.db.transaction().execute(async (trx) => {
    await trx.selectFrom('events').select('id').where('id', '=', e).forUpdate().execute();
    erase = a.client.post('/api/my-data/delete-account', { password: 'mavi kapı uzun yol' });
    assert.equal(await within(erase, 1000), false);
    // Silme işlemi beklerken kişi satırını tutmuyor olmalı; tutsaydı kabul işlemi onu, o da kabulü beklerdi.
    await trx.selectFrom('users').select('id').where('id', '=', a.id).forUpdate().noWait().execute();
  });
  assert.equal((await erase).status, 204);
});

test('sahibinin sildiği fotoğraf, aynı anda gelen moderasyonla geri gelmez', async () => {
  const e = await t.event({ status: 'published' });
  const [org, u] = await Promise.all([member(e, 'organizer'), member(e, 'participant')]);
  const image = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#335577' } }).png().toBuffer();
  for (let round = 0; round < 10; round++) {
    const r = await u.client.upload('POST', `/api/events/${e}/media`, 'file', { data: image, name: 'a.png', type: 'image/png' }, { caption: 'Foto', albumId: '', isPublic: false, users: [], teams: [] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const url = `/api/events/${e}/media/${r.body.id}`;
    expected(await Promise.all([u.client.send('DELETE', url), org.client.post(`${url}/moderate`, { action: 'restore', reason: '' }), org.client.post(`${url}/moderate`, { action: 'hide', reason: 'Uygun değil' })]));
    assert.equal((await t.db.selectFrom('media_posts').select('status').where('id', '=', r.body.id).executeTakeFirstOrThrow()).status, 'removed');
  }
});

test('fotoğraflar küçültülürken diğer istekler veritabanı bağlantısı beklemez', async () => {
  const e = await t.event({ status: 'published' });
  const u = await member(e, 'participant');
  const files = t.app.get(FilesService, { strict: false });
  const real = files.prepareMedia.bind(files);
  let free!: () => void;
  const gate = new Promise<void>((r) => { free = r; });
  let waiting = 0;
  files.prepareMedia = async (up) => { waiting++; await gate; return real(up); };
  try {
    const image = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#335577' } }).png().toBuffer();
    // Bağlantı havuzu 15; hepsi bu yüklemelerde takılsaydı sağlık denetimi yanıt veremezdi.
    const uploads = Array.from({ length: 20 }, () => u.client.upload('POST', `/api/events/${e}/media`, 'file', { data: image, name: 'a.png', type: 'image/png' }, { caption: '', albumId: '', isPublic: false, users: [], teams: [] }));
    for (let i = 0; i < 100 && waiting < 20; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(waiting, 20);
    assert.ok(await within(t.client().get('/api/health').then((r) => assert.equal(r.status, 200)), 3000), 'site yanıt vermeli');
    free();
    assert.ok((await Promise.all(uploads)).every((r) => r.status === 201));
  } finally { free(); files.prepareMedia = real; }
});

test('10.000 kişiye bildirim tek seferde yazılabilir', async () => {
  const ids = (await sql<{ id: string }>`INSERT INTO users (email, full_name, status) SELECT 'toplu' || i || '@example.com', 'Toplu Kişi', 'disabled' FROM generate_series(1, 10000) i RETURNING id`.execute(t.db)).rows.map((r) => r.id);
  try {
    for (let i = 0; i < 2; i++) await notify(t.db, { userIds: ids, kind: 'reminder_application', title: 'Başvurular kapanıyor', dedupeKey: 'toplu' });
    const { n } = await t.db.selectFrom('notifications').select((eb) => eb.fn.countAll<string>().as('n')).where('dedupe_key', '=', 'toplu').executeTakeFirstOrThrow();
    assert.equal(Number(n), 10000);
  } finally { await t.db.deleteFrom('users').where('email', 'like', 'toplu%').execute(); }
});

test('jüri sayfasının sorgu sayısı takım sayısıyla artmaz', async () => {
  const count = async (teams: number) => {
    const e = await jamEvent({ jam_ends_at: hours(-1) });
    const jury = await member(e, 'jury');
    for (let i = 0; i < teams; i++) await team(e);
    const client = pg.Client.prototype as { query: (...a: unknown[]) => unknown }, real = client.query;
    let n = 0;
    client.query = function (this: unknown, ...a: unknown[]) { n++; return real.apply(this, a); };
    try { assert.equal((await jury.client.get(`/api/events/${e}/jury/games`)).body.started, true); } finally { client.query = real; }
    return n;
  };
  assert.equal(await count(12), await count(2));
});

test('sınırlayıcı aynı anda en çok verilen sayıda iş çalıştırır, hata sırayı tıkamaz', async () => {
  const run = limiter(2);
  let now = 0, most = 0, done = 0;
  const rs = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => run(async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; done++; if (i % 3 === 0) throw new Error('x'); return i; })));
  assert.deepEqual([most, done, rs.filter((r) => r.status === 'rejected').length], [2, 9, 3]);
  assert.equal(await run(async () => 'sonra'), 'sonra');
});
