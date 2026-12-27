import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { slugify } from '../src/events/events.service';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

const day = (n: number) => new Date(Date.UTC(2027, 0, n)).toISOString();
const complete = (version = 1) => ({
  name: 'Kış Şenliği', year: 2027, tagline: '', description: 'Açıklama', location: 'Çağış', contactEmail: 'iletisim@example.com', contactPhone: '', rules: 'Kurallar',
  applicationStartsAt: day(1), applicationEndsAt: day(10), confirmationDeadline: day(12), trainingStartsAt: day(15), trainingEndsAt: day(18), jamStartsAt: day(19), jamEndsAt: day(21), resultsAt: day(23),
  programmerQuota: 16, designerQuota: 8, version,
});
const admin = () => t.user({ roles: [['system_admin', null]] });

test('slug Türkçe harfleri dönüştürür', () => {
  assert.equal(slugify('Kış Game Jam: Çığ & Işık!'), 'kis-game-jam-cig-isik');
  assert.equal(slugify('!!!'), 'etkinlik');
});

test('aynı yıl aynı adla iki etkinlik farklı adres alır', async () => {
  const a = await admin();
  const x = await a.client.post('/api/events', { name: 'İkiz Etkinlik', year: 2028 });
  const y = await a.client.post('/api/events', { name: 'İkiz Etkinlik', year: 2028 });
  assert.deepEqual([x.body.slug, y.body.slug], ['ikiz-etkinlik-2028', 'ikiz-etkinlik-2028-2']);
});

test('eksik etkinlik yayınlanamaz, tamamlanınca yayınlanır ve herkese görünür', async () => {
  const id = await t.event();
  const org = await t.user({ roles: [['organizer', id]] });
  const { slug } = (await org.client.get(`/api/events/${id}`)).body;
  const bad = await org.client.post(`/api/events/${id}/status`, { status: 'published' });
  assert.equal(bad.body.error.code, 'incomplete');
  assert.ok(bad.body.error.fields.jamEndsAt);
  assert.equal((await t.client().get(`/api/public/events/${slug}`)).status, 404, 'taslak ziyaretçiye görünmez');
  assert.equal((await org.client.get(`/api/public/events/${slug}`)).status, 200, 'organizatör ön izler');
  assert.equal((await org.client.send('PATCH', `/api/events/${id}`, complete())).status, 204);
  assert.equal((await org.client.post(`/api/events/${id}/status`, { status: 'published' })).status, 204);
  const pub = await t.client().get(`/api/public/events/${slug}`);
  assert.equal(pub.body.name, 'Kış Şenliği');
  assert.doesNotMatch(JSON.stringify(pub.body), /version|copied|@example\.com.*@example\.com/);
});

test('tarih sırası yanlışsa alan bazında hata döner', async () => {
  const id = await t.event();
  const org = await t.user({ roles: [['organizer', id]] });
  const r = await org.client.send('PATCH', `/api/events/${id}`, { ...complete(), jamEndsAt: day(2) });
  assert.equal(r.status, 400);
  assert.ok(r.body.error.fields.jamEndsAt);
});

test('eş zamanlı düzenlemede ikinci kayıt birincisini ezmez', async () => {
  const id = await t.event();
  const org = await t.user({ roles: [['organizer', id]] });
  const rs = await Promise.all(['Bir Etkinlik', 'İki Etkinlik'].map((name) => org.client.send('PATCH', `/api/events/${id}`, { ...complete(), name })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409]);
  assert.equal(rs.find((r) => r.status === 409)!.body.error.code, 'stale');
});

test('kopyalanan etkinliğin teması eskisinden bağımsızdır', async () => {
  const src = await t.event();
  await t.db.updateTable('event_themes').set({ color_primary: '#aa0000' }).where('event_id', '=', src).execute();
  await t.db.insertInto('event_faqs').values({ event_id: src, question: 'Soru', answer: 'Yanıt' }).execute();
  await t.db.insertInto('evaluation_criteria').values({ event_id: src, scope: 'jury', name: 'Oynanış', weight: 100 }).execute();
  const { id } = (await (await admin()).client.post('/api/events', { name: 'Kopya Etkinlik', year: 2029, copyFromId: src })).body;
  await t.db.updateTable('event_themes').set({ color_primary: '#00aa00' }).where('event_id', '=', id).execute();
  const color = async (e: string) => (await t.db.selectFrom('event_themes').select('color_primary').where('event_id', '=', e).executeTakeFirstOrThrow()).color_primary;
  assert.deepEqual([await color(src), await color(id)], ['#aa0000', '#00aa00']);
  for (const table of ['event_faqs', 'evaluation_criteria'] as const)
    assert.equal((await t.db.selectFrom(table).select('id').where('event_id', '=', id).execute()).length, 1);
  assert.equal((await t.db.selectFrom('events').select('jam_starts_at').where('id', '=', id).executeTakeFirstOrThrow()).jam_starts_at, null);
});

test('arşiv: bitmeyen arşivlenemez, arşivlenen API ve veritabanı düzeyinde kilitlidir', async () => {
  const id = await t.event();
  const org = await t.user({ roles: [['organizer', id]] });
  await org.client.send('PATCH', `/api/events/${id}`, complete());
  await org.client.post(`/api/events/${id}/status`, { status: 'published' });
  assert.equal((await org.client.post(`/api/events/${id}/status`, { status: 'archived' })).body.error.code, 'not_finished');
  const past = (n: number) => new Date(Date.now() - n * 86_400_000);
  await t.db.updateTable('events').set({ application_starts_at: past(90), application_ends_at: past(80), confirmation_deadline: past(75), training_starts_at: past(70), training_ends_at: past(60), jam_starts_at: past(50), jam_ends_at: past(48), results_at: past(40) }).where('id', '=', id).execute();
  assert.equal((await org.client.post(`/api/events/${id}/status`, { status: 'archived' })).status, 204);
  const { version } = (await org.client.get(`/api/events/${id}`)).body;
  assert.equal((await org.client.send('PATCH', `/api/events/${id}`, complete(version))).body.error.code, 'archived');
  await assert.rejects(t.db.updateTable('event_themes').set({ color_primary: '#000000' }).where('event_id', '=', id).execute(), /arsivlenmis/);
  await assert.rejects(t.db.updateTable('events').set({ name: 'Değişti' }).where('id', '=', id).execute(), /arsivlenmis/);
  assert.equal((await org.client.post(`/api/events/${id}/status`, { status: 'published', reason: 'Düzeltme gerekiyor' })).status, 403);
  const a = await admin();
  assert.equal((await a.client.post(`/api/events/${id}/status`, { status: 'published' })).status, 400, 'gerekçe gerekir');
  assert.equal((await a.client.post(`/api/events/${id}/status`, { status: 'published', reason: 'Düzeltme gerekiyor' })).status, 204);
});

test('organizatör eğitmen atar, organizatör atayamaz; mükerrer rol engellenir', async () => {
  const id = await t.event();
  const org = await t.user({ roles: [['organizer', id]] });
  const u = await t.user();
  assert.equal((await org.client.post(`/api/events/${id}/roles`, { email: u.email, role: 'instructor' })).status, 204);
  assert.equal((await org.client.post(`/api/events/${id}/roles`, { email: u.email, role: 'jury' })).status, 204, 'aynı kişide ikinci rol');
  assert.equal((await org.client.post(`/api/events/${id}/roles`, { email: u.email, role: 'instructor' })).status, 409);
  assert.equal((await org.client.post(`/api/events/${id}/roles`, { email: u.email, role: 'organizer' })).status, 403);
  assert.equal((await org.client.post(`/api/events/${id}/roles`, { email: u.email, role: 'system_admin' })).status, 400);
  assert.deepEqual((await u.client.get('/api/auth/me')).body.user.roles.map((r: any) => r.role).sort(), ['instructor', 'jury']);
});

test('başka etkinliğin rol kaydı bu etkinlik üzerinden silinemez', async () => {
  const mine = await t.event(), other = await t.event();
  const org = await t.user({ roles: [['organizer', mine]] });
  const victim = await t.user({ roles: [['jury', other]] });
  const { id } = await t.db.selectFrom('role_assignments').select('id').where('user_id', '=', victim.id).executeTakeFirstOrThrow();
  assert.equal((await org.client.send('DELETE', `/api/events/${mine}/roles/${id}`)).status, 404);
});

test('yayındaki etkinliğin iki organizatörü aynı anda çıkarılırsa biri kalır', async () => {
  const id = await t.event({ status: 'published' });
  const a = await admin();
  await t.user({ roles: [['organizer', id]] });
  await t.user({ roles: [['organizer', id]] });
  const roles = await t.db.selectFrom('role_assignments').select('id').where('event_id', '=', id).execute();
  const rs = await Promise.all(roles.map((r) => a.client.send('DELETE', `/api/events/${id}/roles/${r.id}`)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409]);
});
