import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Role } from '@gj/shared';
import { samplePdf } from '../src/db/sample-pdf';
import { PASSWORD, startApp, type TestApp, tokenFrom, unique } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());
const admin = () => t.user({ roles: [['system_admin', null]] });
const reason = 'Deneme gerekçesi';
const activeAdmins = async (ids: string[]) => (await t.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select('u.id').where('r.role', '=', 'system_admin').where('u.status', '=', 'active').where('u.id', 'in', ids).execute()).length;
const clearThrottle = () => t.db.deleteFrom('login_throttles').execute();

test('iki yönetici birbirini aynı anda kapatır veya yetkisini alırsa en az biri kalır', async () => {
  for (let i = 0; i < 12; i++) {
    const [a, b] = [await admin(), await admin()];
    const act = (x: typeof a, y: typeof a, kind: number) => (kind ? x.client.send('DELETE', `/api/admin/users/${y.id}/admin`) : x.client.send('PATCH', `/api/admin/users/${y.id}/status`, { status: 'disabled', reason }));
    const rs = await Promise.all([act(a, b, i % 2), act(b, a, i % 3 ? 1 : 0)]);
    assert.equal(await activeAdmins([a.id, b.id]), 1, `${i}. deneme: ${rs.map((r) => r.status)}`);
    assert.ok(rs.every((r) => [204, 401, 403].includes(r.status)), String(rs.map((r) => r.status)));
  }
});

test('değişiklik yaratmayan yönetici işlemi denetim kaydına yazılmaz', async () => {
  const a = await admin(), u = await t.user();
  const logs = async (id: string) => (await t.db.selectFrom('audit_logs').select('action').where('entity_id', '=', id).execute()).map((l) => l.action);
  assert.equal((await a.client.send('DELETE', `/api/admin/users/${u.id}/admin`)).status, 409);
  assert.deepEqual(await logs(u.id), []);
  assert.equal((await a.client.send('PUT', `/api/admin/users/${u.id}/admin`)).status, 204);
  assert.equal((await a.client.send('PUT', `/api/admin/users/${u.id}/admin`)).status, 409);
  assert.deepEqual(await logs(u.id), ['role.granted']);
  const none = '00000000-0000-4000-8000-000000000000';
  assert.equal((await a.client.send('DELETE', `/api/admin/users/${none}/sessions`)).status, 404);
  assert.deepEqual(await logs(none), []);
});

test('yetki geri alınınca açık oturum bir sonraki istekte yetkisiz kalır', async () => {
  const a = await admin(), b = await admin(), e = await t.event();
  assert.equal((await b.client.get('/api/admin/users')).status, 200);
  await a.client.send('DELETE', `/api/admin/users/${b.id}/admin`);
  assert.equal((await b.client.get('/api/admin/users')).status, 403);
  const j = await t.user();
  assert.equal((await a.client.post(`/api/events/${e}/roles`, { email: j.email, role: 'jury' })).status, 204);
  assert.equal((await j.client.get(`/api/events/${e}`)).status, 200);
  const row = (await a.client.get(`/api/events/${e}/roles`)).body.find((r: { userId: string }) => r.userId === j.id);
  assert.equal((await a.client.send('DELETE', `/api/events/${e}/roles/${row.id}`)).status, 204);
  assert.equal((await j.client.get(`/api/events/${e}`)).status, 403);
});

test('rol atama: organizatör yalnızca izinli rolleri, yalnızca kendi etkinliğinde verir', async () => {
  const e = await t.event(), other = await t.event(), org = await t.user({ roles: [['organizer', e]] }), u = await t.user();
  const give = (event: string, role: string, extra = {}) => org.client.post(`/api/events/${event}/roles`, { email: u.email, role, ...extra });
  assert.equal((await give(e, 'organizer')).status, 403);
  for (const role of ['system_admin', 'participant', 'applicant']) assert.equal((await give(e, role)).status, 400, role);
  assert.equal((await give(other, 'jury')).status, 403);
  assert.equal((await give(e, 'instructor', { eventId: other, event_id: other })).status, 204);
  assert.equal((await give(e, 'jury')).status, 204);
  assert.equal((await give(e, 'jury')).status, 409);
  const rows = await t.db.selectFrom('role_assignments').select(['role', 'event_id']).where('user_id', '=', u.id).orderBy('role').execute();
  assert.deepEqual(rows, [{ role: 'instructor', event_id: e }, { role: 'jury', event_id: e }]);
  const closed = await t.user();
  await t.db.updateTable('users').set({ status: 'disabled' }).where('id', '=', closed.id).execute();
  assert.equal((await org.client.post(`/api/events/${e}/roles`, { email: closed.email, role: 'jury' })).status, 400);
});

test('yayındaki etkinlik, hesabı kapalı organizatörle baş başa bırakılamaz', async () => {
  const a = await admin(), e = await t.event({ status: 'published' });
  const [x, y] = [await t.user({ roles: [['organizer', e]] }), await t.user({ roles: [['organizer', e]] })];
  await a.client.send('PATCH', `/api/admin/users/${x.id}/status`, { status: 'disabled', reason });
  const roles = (await a.client.get(`/api/events/${e}/roles`)).body as { id: string; userId: string }[];
  const remove = (id: string) => a.client.send('DELETE', `/api/events/${e}/roles/${roles.find((r) => r.userId === id)!.id}`);
  assert.equal((await remove(y.id)).body?.error?.code, 'last_organizer');
  assert.equal((await remove(x.id)).status, 204, 'kapalı hesabın görevi alınabilir');
});

test('hesabı kapatılan kişi giremez, şifre sıfırlayamaz; açılınca eski oturumu geri gelmez', async () => {
  await clearThrottle();
  const a = await admin(), u = await t.user();
  await t.client().post('/api/auth/forgot-password', { email: u.email });
  await t.sendMail();
  const token = tokenFrom(t.mails.findLast((m) => m.to === u.email)!);
  const status = (s: string) => a.client.send('PATCH', `/api/admin/users/${u.id}/status`, { status: s, reason });
  await status('disabled');
  assert.equal((await t.client().post('/api/auth/complete-token', { token, password: 'yepyeni uzun sifre' })).status, 400);
  const n = t.mails.length;
  assert.equal((await t.client().post('/api/auth/forgot-password', { email: u.email })).status, 202);
  await t.sendMail();
  assert.equal(t.mails.length, n);
  await status('active');
  assert.equal((await u.client.get('/api/auth/me')).body.user, null);
  assert.equal((await t.client().login(u.email)).status, 204);
});

test('oturum: hareketsiz ve süresi dolan oturum kapanır, listede de görünmez', async () => {
  const u = await t.user(), now = await t.user();
  const set = (v: object) => t.db.updateTable('sessions').set(v).where('user_id', '=', u.id).execute();
  const DAY = 86_400_000;
  await set({ last_seen_at: new Date(Date.now() - 3 * DAY - 1000) });
  assert.equal((await u.client.get('/api/auth/sessions')).status, 401);
  // Aynı kişinin yeni oturumu, ölü oturumu açıkmış gibi göstermez.
  await t.db.updateTable('sessions').set({ user_id: u.id }).where('user_id', '=', now.id).execute();
  assert.deepEqual((await now.client.get('/api/auth/sessions')).body.map((s: { current: boolean }) => s.current), [true]);
  await set({ last_seen_at: new Date(), expires_at: new Date(Date.now() - 1000) });
  assert.equal((await now.client.get('/api/auth/sessions')).status, 401);
});

test('şifre değişince diğer cihazların oturumu kapanır; yanlış mevcut şifre sınırsız denenemez', async () => {
  await clearThrottle();
  const u = await t.user(), phone = t.client();
  await phone.login(u.email);
  const change = (currentPassword: string, newPassword = 'yepyeni uzun sifre') => u.client.post('/api/auth/change-password', { currentPassword, newPassword });
  assert.equal((await change(PASSWORD)).status, 204);
  await u.client.refreshCsrf();
  assert.equal((await phone.get('/api/auth/me')).body.user, null);
  const codes: number[] = [];
  for (let i = 0; i < 12; i++) codes.push((await change(`yanlis deneme ${i}`)).status);
  assert.ok(codes.includes(429), codes.join());
});

test('kilit: mesajda söylendiği gibi şifre sıfırlamak kilidi açar', async () => {
  await clearThrottle();
  const u = await t.user();
  for (let i = 0; i < 6; i++) await t.client().login(u.email, 'yanlis sifre');
  assert.equal((await t.client().login(u.email.toUpperCase())).status, 429, 'büyük harfle yazmak sınırı aşmaz');
  await t.client().post('/api/auth/forgot-password', { email: u.email });
  await t.sendMail();
  assert.equal((await t.client().post('/api/auth/complete-token', { token: tokenFrom(t.mails.findLast((m) => m.to === u.email)!), password: 'yepyeni uzun sifre' })).status, 204);
  assert.equal((await t.client().login(u.email, 'yepyeni uzun sifre')).status, 204);
  await clearThrottle();
});

test('profil isteğindeki yabancı alanlar rolü, durumu veya e-postayı değiştirmez', async () => {
  const u = await t.user();
  assert.equal((await u.client.send('PATCH', '/api/auth/profile', { fullName: 'Yeni Ad', phone: '', bio: '', githubUrl: '', portfolioUrl: '', id: 'x', email: 'x@example.com', status: 'pending', role: 'system_admin', isSystemAdmin: true, must_change_password: true })).status, 204);
  const me = (await u.client.get('/api/auth/me')).body.user;
  assert.deepEqual([me.email, me.fullName, me.isSystemAdmin, me.roles, me.mustChangePassword], [u.email, 'Yeni Ad', false, [], false]);
});

test('organizatör kendi başvurusunun öğrenci durumunu onaylayamaz ve sonucuna karar veremez', async () => {
  const e = await t.event({ status: 'published', application_starts_at: new Date(Date.now() - 1000), application_ends_at: new Date(Date.now() + 3600_000), programmer_quota: 5 });
  const f = await t.db.insertInto('faculties').values({ name: unique('Fakülte') }).returning('id').executeTakeFirstOrThrow();
  const d = await t.db.insertInto('departments').values({ faculty_id: f.id, name: 'Bölüm' }).returning('id').executeTakeFirstOrThrow();
  const apply = async (roles: [Role, string][]) => {
    const u = await t.user({ email: `${unique('aday')}@ogr.balikesir.edu.tr`, roles });
    const r = await u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', { data: samplePdf(['x']), name: 'a.pdf' }, { fullName: 'Aday Kişi', phone: '05551112233', studentNo: `20${Date.now()}`.slice(0, 12), facultyId: f.id, departmentId: d.id, classYear: 2, gpa: 3, category: 'programmer', answers: {} });
    assert.equal(r.status, 204, JSON.stringify(r.body));
    return { ...u, app: (await t.db.selectFrom('applications').select('id').where('user_id', '=', u.id).executeTakeFirstOrThrow()).id };
  };
  const self = await apply([['organizer', e]]);
  const url = (id: string, p: string) => `/api/events/${e}/applications/${id}/${p}`;
  assert.equal((await self.client.send('PUT', url(self.app, 'verification'), { verified: true })).status, 403);
  assert.equal((await self.client.post(url(self.app, 'decision'), { status: 'waitlisted', reason })).status, 403);
  const boss = await t.user({ roles: [['organizer', e]] });
  assert.equal((await boss.client.send('PUT', url(self.app, 'verification'), { verified: true })).status, 204);
  assert.equal((await self.client.post(url(self.app, 'decision'), { status: 'accepted', reason })).status, 403);
  assert.equal((await boss.client.post(url(self.app, 'decision'), { status: 'accepted', reason })).status, 204);
});

test('eğitmenlik de yapan organizatör kendi ücret tarifesini belirleyemez ve silemez', async () => {
  const e = await t.event({ status: 'published' }), u = await t.user({ roles: [['organizer', e], ['instructor', e]] });
  const rate = await t.db.insertInto('fee_rates').values({ event_id: e, user_id: u.id, role: 'instructor', hourly_rate_kurus: 100 }).returning('id').executeTakeFirstOrThrow();
  assert.equal((await u.client.send('PUT', `/api/events/${e}/fee-rates`, { userId: u.id, role: 'instructor', trainingId: '', hourlyRate: 900 })).status, 403);
  assert.equal((await u.client.send('DELETE', `/api/events/${e}/fee-rates/${rate.id}`)).status, 403);
  assert.ok(await t.db.selectFrom('fee_rates').select('id').where('id', '=', rate.id).executeTakeFirst(), 'kayıt yerinde kalır');
  assert.equal((await (await admin()).client.send('DELETE', `/api/events/${e}/fee-rates/${rate.id}`)).status, 204);
});
