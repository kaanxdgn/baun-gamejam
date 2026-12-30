import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { samplePdf } from '../src/db/sample-pdf';
import { startApp, type TestApp, unique } from './helpers';

/** Başvuru ve seçimin sınır durumları: tam bitiş anı, doğrulama, öncelik, boşalan yer, arşiv. */
let t: TestApp, facultyId: string, departmentId: string;
const pdf = { data: samplePdf(['Test']), name: 'transkript ığüşöç.pdf' };
const at = (ms: number) => new Date(Date.now() + ms);
const DAY = 86_400_000;
before(async () => {
  t = await startApp();
  facultyId = (await t.db.insertInto('faculties').values({ name: unique('Fakülte') }).returning('id').executeTakeFirstOrThrow()).id;
  departmentId = (await t.db.insertInto('departments').values({ faculty_id: facultyId, name: 'Bölüm' }).returning('id').executeTakeFirstOrThrow()).id;
});
after(() => t.close());

let no = 300000000;
const form = (o: Record<string, unknown> = {}) => ({ fullName: 'Aday Kişi', phone: '0500 000 00 00', studentNo: String(++no), facultyId, departmentId, classYear: 1, gpa: '3,10', category: 'programmer', answers: {}, ...o });
const student = () => t.user({ email: `${unique('sinir')}@ogr.balikesir.edu.tr` });
const openEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', application_starts_at: at(-5 * DAY), application_ends_at: at(5 * DAY), programmer_quota: 1, designer_quota: 1, ...o });
const send = (u: Awaited<ReturnType<typeof student>>, method: string, e: string, body: unknown, file: { data: Buffer; name: string } | null = pdf) => u.client.upload(method, `/api/events/${e}/my-application`, 'transcript', file, body);
const row = (e: string, userId: string) => t.db.selectFrom('applications').selectAll().where('event_id', '=', e).where('user_id', '=', userId).executeTakeFirstOrThrow();
const apply = async (e: string, o: Record<string, unknown> = {}) => {
  const u = await student();
  const r = await send(u, 'POST', e, form(o));
  assert.equal(r.status, 204, JSON.stringify(r.body));
  return { ...u, app: (await row(e, u.id)).id, no: (await row(e, u.id)).student_no };
};
const organizer = (e: string) => t.user({ roles: [['organizer', e]] });
const verify = (e: string) => t.db.updateTable('applications').set({ student_verified_at: new Date() }).where('event_id', '=', e).execute();
const status = async (id: string) => (await t.db.selectFrom('applications').select('status').where('id', '=', id).executeTakeFirstOrThrow()).status;
const decide = (o: Awaited<ReturnType<typeof organizer>>, e: string, app: string, to: string) => o.client.post(`/api/events/${e}/applications/${app}/decision`, { status: to, reason: 'Test gerekçesi' });

test('başvuru tam bitiş anında kapanır, bir an öncesinde açıktır', async () => {
  // Sunucu ve test aynı saati kullanır; saat dondurularak sınırın kendisi denenir.
  const real = Date.now, start = real() + 10 * 60_000, end = start + 10 * 60_000;
  const turkish = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().replace('Z', '+03:00');
  const e = await openEvent({ application_starts_at: turkish(start), application_ends_at: turkish(end) });
  const people = [await student(), await student(), await student(), await student()];
  const tryAt = async (ms: number, i: number) => { Date.now = () => ms; try { return (await send(people[i], 'POST', e, form())).status; } finally { Date.now = real; } };
  assert.equal(await tryAt(start - 1, 0), 409);
  assert.equal(await tryAt(start, 1), 204);
  assert.equal(await tryAt(end - 1, 2), 204);
  assert.equal(await tryAt(end, 3), 409);
  Date.now = () => end;
  try { assert.equal((await people[2].client.get('/api/my-applications')).body[0].canEdit, false, 'ekran da aynı anda kapanır'); } finally { Date.now = real; }
  // Ortak veritabanında "başvurular kapanıyor" hatırlatmasını tetiklemesin.
  await t.db.updateTable('events').set({ application_starts_at: at(-2 * DAY), application_ends_at: at(-DAY) }).where('id', '=', e).execute();
});

test('KT-03 öğrenci numarası sonradan düzeltilirse önceki ret yeniden aranır', async () => {
  const first = await openEvent(), second = await openEvent();
  const a = await apply(first);
  await t.db.updateTable('applications').set({ status: 'rejected' }).where('id', '=', a.app).execute();
  const b = await apply(second);
  assert.equal((await row(second, b.id)).previously_rejected, false);
  assert.equal((await send(b, 'PUT', second, form({ studentNo: a.no }), null)).status, 204);
  assert.equal((await row(second, b.id)).previously_rejected, true);
  assert.equal((await send(b, 'PUT', second, form(), null)).status, 204);
  assert.equal((await row(second, b.id)).previously_rejected, false, 'başkasının numarasıyla alınan öncelik kalmaz');
});

test('transkriptten doğrulanan bilgi değişince öğrenci onayı düşer, iletişim bilgisi değişince kalır', async () => {
  const e = await openEvent();
  const a = await apply(e);
  for (const [change, keeps] of [[{ phone: '0500 111 11 11', category: 'designer' }, true], [{ classYear: 3 }, false], [{ classYear: 3, gpa: '4,00' }, false], [{ classYear: 3, gpa: 4 }, true]] as const) {
    await verify(e);
    assert.equal((await send(a, 'PUT', e, form({ studentNo: a.no, ...change }), null)).status, 204);
    assert.equal(!!(await row(e, a.id)).student_verified_at, keeps, JSON.stringify(change));
  }
});

test('organizatör kendi başvurusunu onaylayamaz ve kabul edemez', async () => {
  const e = await openEvent();
  const a = await apply(e);
  await t.db.insertInto('role_assignments').values({ user_id: a.id, role: 'organizer', event_id: e }).execute();
  await a.client.refreshCsrf();
  assert.equal((await a.client.send('PUT', `/api/events/${e}/applications/${a.app}/verification`, { verified: true })).status, 403);
  await verify(e);
  assert.equal((await decide(a, e, a.app, 'accepted')).status, 403);
  assert.equal(await status(a.app), 'submitted');
});

test('aday belgesini değiştirdiyse organizatörün eski ekrandan verdiği onay geçmez', async () => {
  const e = await openEvent();
  const a = await apply(e), org = await organizer(e);
  const url = `/api/events/${e}/applications/${a.app}`;
  const { version } = (await org.client.get(url)).body;
  await send(a, 'PUT', e, form({ studentNo: a.no }), { data: samplePdf(['Başka belge']), name: 'b.pdf' });
  assert.equal((await org.client.send('PUT', `${url}/verification`, { verified: true, version })).body.error.code, 'stale');
  assert.equal((await org.client.send('PUT', `${url}/verification`, { verified: true, version: version + 1 })).status, 204);
});

test('kriter, puan ve öncelikte virgüllü sayı kabul edilir, boş puan 0 sayılmaz', async () => {
  const e = await openEvent();
  const a = await apply(e), org = await organizer(e);
  assert.equal((await org.client.send('PUT', `/api/events/${e}/criteria/application`, { criteria: [{ name: 'Bir', minScore: '0', maxScore: '10', weight: '33,5' }, { name: 'İki', minScore: '0', maxScore: '10', weight: '66,5' }] })).status, 204);
  const [x, y] = (await org.client.get(`/api/events/${e}/criteria/application`)).body;
  assert.deepEqual([x.weight, y.weight], [33.5, 66.5]);
  const review = (v: unknown) => org.client.send('PUT', `/api/events/${e}/applications/${a.app}/review`, { scores: { [x.id]: v, [y.id]: '7,5' } });
  for (const v of ['', null]) assert.ok((await review(v)).body.error.fields[`scores.${x.id}`]);
  assert.equal((await review(0)).status, 204);
  const { settings } = (await org.client.get(`/api/events/${e}`)).body;
  assert.equal((await org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, selection: { ...settings.selection, previousRejectionBonus: '2,5' } })).status, 204);
  assert.equal((await org.client.get(`/api/events/${e}`)).body.settings.selection.previousRejectionBonus, 2.5);
});

test('kabul geri alınınca boşalan yere sıradaki yedek çağrılır, yedeğe alınan kişi hemen geri çağrılmaz', async () => {
  const e = await openEvent();
  const [a, b] = [await apply(e), await apply(e)], org = await organizer(e);
  await verify(e);
  await decide(org, e, a.app, 'accepted');
  assert.equal((await decide(org, e, a.app, 'waitlisted')).status, 204);
  assert.deepEqual([await status(a.app), await status(b.app)], ['waitlisted', 'submitted']);
  await decide(org, e, b.app, 'accepted');
  assert.equal((await decide(org, e, b.app, 'rejected')).status, 204);
  assert.deepEqual([await status(b.app), await status(a.app)], ['rejected', 'accepted']);
});

test('eğitim başlamadan ayrılan katılımcının yerine yedek çağrılır', async () => {
  const e = await openEvent({ training_starts_at: at(8 * DAY) });
  const [a, b] = [await apply(e), await apply(e)], org = await organizer(e);
  await verify(e);
  await decide(org, e, a.app, 'accepted');
  await a.client.post(`/api/events/${e}/my-invitation`, { accept: true });
  await decide(org, e, b.app, 'waitlisted');
  assert.equal((await a.client.post(`/api/events/${e}/leave`, { reason: 'Katılamayacağım' })).status, 204);
  assert.deepEqual([await status(a.app), await status(b.app)], ['withdrawn', 'accepted']);
});

test('seçim yeniden uygulanınca sırası değişmeyen yedeğe ikinci e-posta gitmez', async () => {
  const e = await openEvent();
  const { id: c } = await t.db.insertInto('evaluation_criteria').values({ event_id: e, scope: 'application', name: 'Genel', weight: 100, min_score: 0, max_score: 10 }).returning('id').executeTakeFirstOrThrow();
  const org = await organizer(e), list = [await apply(e), await apply(e), await apply(e)];
  await verify(e);
  for (const [i, a] of list.entries()) await org.client.send('PUT', `/api/events/${e}/applications/${a.app}/review`, { scores: { [c]: 9 - i } });
  await t.db.updateTable('events').set({ application_ends_at: at(-1000) }).where('id', '=', e).execute();
  const run = async () => org.client.post(`/api/events/${e}/selection`, { token: (await org.client.get(`/api/events/${e}/selection`)).body.token });
  assert.equal((await run()).status, 201);
  const mails = async () => (await t.db.selectFrom('email_outbox').select('id').where('event_id', '=', e).where('template_key', '=', 'application_waitlisted').execute()).length;
  assert.equal(await mails(), 2);
  // Sıralama aynıyken yeniden uygulanır.
  assert.equal((await run()).body.error?.code, 'nothing_to_apply');
  assert.equal(await mails(), 2);
  // Ön sıradaki yedek geri çekilir; arkadaki yalnızca sıra atlar.
  await list[1].client.send('DELETE', `/api/events/${e}/my-application`);
  assert.equal((await run()).status, 201);
  assert.equal((await row(e, list[2].id)).waitlist_rank, 1);
  assert.equal(await mails(), 2);
});

test('arşivlenen etkinliğin daveti yanıtlanamaz, başvurusu geri çekilemez', async () => {
  const e = await openEvent({ programmer_quota: 1 });
  const [a, b] = [await apply(e), await apply(e)], org = await organizer(e);
  await verify(e);
  await decide(org, e, a.app, 'accepted');
  await t.db.updateTable('events').set({ status: 'archived' }).where('id', '=', e).execute();
  for (const accept of [true, false]) assert.equal((await a.client.post(`/api/events/${e}/my-invitation`, { accept })).status, 409);
  assert.equal((await b.client.send('DELETE', `/api/events/${e}/my-application`)).status, 409);
  assert.equal((await t.db.selectFrom('role_assignments').select('id').where('event_id', '=', e).where('role', '=', 'participant').execute()).length, 0);
});

test('anlamsız telefon ve boş gönderilen sayılar kabul edilmez', async () => {
  const e = await openEvent();
  const u = await student();
  for (const [k, v] of [['phone', '----------'], ['phone', '(((( ))))12'], ['gpa', null], ['classYear', null], ['gpa', 'NaN'], ['classYear', 1.5], ['studentNo', '12 345 678']] as const)
    assert.ok((await send(u, 'POST', e, form({ [k]: v }))).body?.error.fields?.[k], `${k}=${v}`);
  assert.equal((await send(u, 'POST', e, form({ phone: '+90 (500) 000-00-00', gpa: '4' }))).status, 204);
});

test('transkript adı Türkçe kalır; tam 10 MB kabul, bir bayt fazlası ret', async () => {
  const e = await openEvent();
  const u = await student();
  const MB10 = 10 * 1024 * 1024;
  const sized = (n: number) => { const tail = Buffer.from('\n%%EOF'); return Buffer.concat([pdf.data, Buffer.alloc(n - pdf.data.length - tail.length, ' '), tail]); };
  assert.equal((await send(u, 'POST', e, form(), { data: sized(MB10 + 1), name: 'a.pdf' })).status, 413);
  assert.equal((await send(u, 'POST', e, form(), { data: sized(MB10), name: pdf.name })).status, 204);
  assert.equal((await u.client.get('/api/my-applications')).body[0].transcriptName, pdf.name);
});

test('form hataları İngilizce görünmez', async () => {
  const id = await t.event();
  const org = await organizer(id);
  const r = await org.client.send('PATCH', `/api/events/${id}`, { name: 'x'.repeat(200), year: 1990, tagline: 'x'.repeat(201), description: '', location: '', contactEmail: '', contactPhone: '', rules: '', applicationStartsAt: null, applicationEndsAt: null, confirmationDeadline: null, trainingStartsAt: null, trainingEndsAt: null, jamStartsAt: null, jamEndsAt: null, resultsAt: null, programmerQuota: 5000, designerQuota: 'abc', version: 1 });
  assert.equal(r.status, 400);
  assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['designerQuota', 'name', 'programmerQuota', 'tagline', 'year']);
  assert.doesNotMatch(JSON.stringify(r.body.error.fields), /expected|Invalid|Too (big|small)|received/i, JSON.stringify(r.body.error.fields));
});

test('aynı anda aynı adla açılan etkinlikler hata vermez', async () => {
  const admin = await t.user({ roles: [['system_admin', null]] });
  const rs = await Promise.all([1, 2, 3, 4].map(() => admin.client.post('/api/events', { name: 'Eş Zamanlı Etkinlik', year: 2031 })));
  assert.deepEqual(rs.map((r) => r.status), [201, 201, 201, 201], JSON.stringify(rs.map((r) => r.body)));
  assert.equal(new Set(rs.map((r) => r.body.slug)).size, 4);
});

test('onay süresi: tam bitiş anında yanıt kabul edilmez ve en az süre korunur', async () => {
  const e = await openEvent({ confirmation_deadline: at(DAY / 2) });
  const a = await apply(e), org = await organizer(e);
  await verify(e);
  await decide(org, e, a.app, 'accepted');
  const inv = await t.db.selectFrom('invitations').selectAll().where('application_id', '=', a.app).executeTakeFirstOrThrow();
  assert.ok(Math.abs(inv.respond_by.getTime() - Date.now() - 48 * 3600_000) < 60_000, 'onay son tarihi yakınsa ayardaki 48 saat verilir');
  await t.db.updateTable('sessions').set({ expires_at: at(30 * DAY), last_seen_at: at(2 * DAY) }).execute();
  const real = Date.now, respond = async (ms: number) => { Date.now = () => ms; try { return (await a.client.post(`/api/events/${e}/my-invitation`, { accept: true })).status; } finally { Date.now = real; } };
  assert.equal(await respond(inv.respond_by.getTime()), 409);
  assert.equal(await respond(inv.respond_by.getTime() - 1), 204);
});

test('son yer için eş zamanlı kabul, davet reddi ve seçim birlikte kotayı aşmaz', async () => {
  const e = await openEvent({ programmer_quota: 2 });
  const people = await Promise.all(Array.from({ length: 6 }, () => apply(e))), orgs = [await organizer(e), await organizer(e)];
  await verify(e);
  for (const i of [0, 1]) assert.equal((await decide(orgs[0], e, people[i].app, 'accepted')).status, 204);
  await decide(orgs[0], e, people[2].app, 'waitlisted');
  const rs = await Promise.all([people[0].client.post(`/api/events/${e}/my-invitation`, { accept: false }), ...[3, 4, 5].map((i) => decide(orgs[i % 2], e, people[i].app, 'accepted'))]);
  assert.equal(rs[0].status, 204);
  assert.ok(rs.every((r) => r.status < 500));
  assert.equal((await t.db.selectFrom('applications').select('id').where('event_id', '=', e).where('status', '=', 'accepted').execute()).length, 2);
});
