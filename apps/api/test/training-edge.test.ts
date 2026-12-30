import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { minutesSchema, rateSchema, type Role } from '@gj/shared';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const open = () => t.event({ status: 'published' });
const member = (e: string, ...roles: Role[]) => t.user({ roles: roles.map((r): [Role, string] => [r, e]) });
type User = Awaited<ReturnType<typeof member>>;
const as = (u: User, role = 'instructor') => ({ userId: u.id, role });
const body = (o: Record<string, unknown> = {}) => ({ title: 'Godot', description: '', location: 'Lab', startsAt: hours(-3), endsAt: hours(-1), staff: [], ...o });
async function training(e: string, org: User, o: Record<string, unknown> = {}) {
  const r = await org.client.post(`/api/events/${e}/trainings`, body(o));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
}
const rate = (e: string, org: User, u: User, hourlyRate: unknown, trainingId = '', role = 'instructor') => org.client.send('PUT', `/api/events/${e}/fee-rates`, { userId: u.id, role, trainingId, hourlyRate });
const earningOf = (tr: string, u: User) => t.db.selectFrom('earnings').selectAll().where('training_id', '=', tr).where('user_id', '=', u.id).executeTakeFirstOrThrow();

test('aynı eğitmene iki ayrı etkinlikte eş zamanlı olarak çakışan eğitim verilemez', async () => {
  for (let i = 0; i < 8; i++) {
    const [a, b] = [await open(), await open()];
    const admin = await t.user({ roles: [['system_admin', null]] });
    const ins = await t.user({ roles: [['instructor', a], ['instructor', b]] });
    const rs = await Promise.all([a, b].map((e) => admin.client.post(`/api/events/${e}/trainings`, body({ staff: [as(ins)] }))));
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 400], `${i + 1}. deneme`);
  }
});

test('görevi geri alınan eğitmenin onaylı hakedişi varken eğitim düzenlenebilir', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), next = await member(e, 'instructor');
  const id = await training(e, org, { staff: [as(ins)] });
  await rate(e, org, ins, 600);
  assert.equal((await org.client.post(`/api/events/${e}/earnings/${(await earningOf(id, ins)).id}/approve`, { minutes: 60 })).status, 204);
  await t.db.deleteFrom('role_assignments').where('user_id', '=', ins.id).execute();
  const url = `/api/events/${e}/trainings/${id}`;
  assert.equal((await org.client.send('PATCH', url, body({ location: 'Salon 2', staff: [as(ins), as(next)], version: 1 }))).status, 204);
  assert.equal((await org.client.send('PATCH', url, body({ staff: [as(next)], version: 2 }))).body.error.code, 'has_earnings');
  assert.ok((await org.client.post(`/api/events/${e}/trainings`, body({ startsAt: hours(4), endsAt: hours(5), staff: [as(ins)] }))).body.error.fields.staff, 'yeni eğitime atanamaz');
  assert.equal((await ins.client.get(url)).status, 403, 'eski atama yetki vermez');
});

test('boş bırakılan dakika ve ücret sıfır sayılmaz', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor');
  const id = await training(e, org, { staff: [as(ins)] });
  assert.equal((await rate(e, org, ins, null)).status, 400);
  await rate(e, org, ins, 600);
  const url = `/api/events/${e}/earnings/${(await earningOf(id, ins)).id}`;
  for (const minutes of ['', '  ', null]) {
    assert.ok((await org.client.post(`${url}/approve`, { minutes })).body?.error.fields.minutes, JSON.stringify(minutes));
    assert.equal((await ins.client.send('PUT', `${url}/actual`, { minutes })).status, 400);
  }
  assert.equal((await org.client.post(`${url}/approve`, { minutes: '60' })).status, 204);
  assert.equal((await org.client.post(`${url}/adjust`, { minutes: '', hourlyRate: 600, reason: 'Ders erken bitti' })).status, 400);
  assert.equal(minutesSchema.safeParse({ minutes: 0 }).success, true, 'bilerek yazılan sıfır geçerlidir');
  const { settings } = (await org.client.get(`/api/events/${e}`)).body;
  for (const k of ['minPercent', 'latePercent']) assert.equal((await org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, attendance: { ...settings.attendance, [k]: '' } })).status, 400, k);
});

test('Türkçe yazılan ücret doğru okunur', () => {
  const read = (hourlyRate: unknown) => { const r = rateSchema.safeParse({ userId: '7c9e6679-7425-40de-944b-e07fc1f90ae7', role: 'instructor', trainingId: '', hourlyRate }); return r.success ? r.data.hourlyRate : null; };
  assert.deepEqual(['1.250', '1.250,50', '12.500', '1250,5', '1250.50', '600', '0,75', '99.999,99'].map(read), [1250, 1250.5, 12500, 1250.5, 1250.5, 600, 0.75, 99999.99]);
  assert.deepEqual(['12,3456', '1.25.0', '-5', 'abc', '100.001', '0,005'].map(read), Array(6).fill(null));
});

test('organizatör kendi eğitime özel ücretini kaldırıp daha yüksek genel ücrete geçemez', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), both = await member(e, 'organizer', 'instructor');
  const id = await training(e, org, { staff: [as(both)] });
  await rate(e, org, both, 900);
  await rate(e, org, both, 100, id);
  const own = await t.db.selectFrom('fee_rates').select('id').where('training_id', '=', id).executeTakeFirstOrThrow();
  assert.equal((await both.client.send('DELETE', `/api/events/${e}/fee-rates/${own.id}`)).status, 403);
  assert.equal((await org.client.send('DELETE', `/api/events/${e}/fee-rates/${own.id}`)).status, 204);
});

test('başka etkinliğin eğitimine ücret bağlanamaz; ileri tarihli ödeme reddedilir', async () => {
  const [e, e2] = [await open(), await open()];
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), org2 = await member(e2, 'organizer');
  const id = await training(e, org, { staff: [as(ins)] }), foreign = await training(e2, org2);
  assert.ok((await rate(e, org, ins, 500, foreign)).status < 500);
  assert.equal(await t.db.selectFrom('fee_rates').select('id').where('training_id', '=', foreign).executeTakeFirst(), undefined);
  await rate(e, org, ins, 500);
  const url = `/api/events/${e}/earnings/${(await earningOf(id, ins)).id}`;
  await org.client.post(`${url}/approve`, { minutes: 60 });
  await org.client.post(`${url}/payment`, { status: 'approved' });
  assert.ok((await org.client.post(`${url}/payment`, { status: 'paid', paidAt: hours(20) })).body?.error.fields.paidAt, 'yarının tarihi');
  assert.equal((await org.client.post(`${url}/payment`, { status: 'paid', paidAt: hours(-2) })).status, 204);
  assert.equal((await org2.client.post(`/api/events/${e2}/earnings/${(await earningOf(id, ins)).id}/adjust`, { minutes: 1, hourlyRate: 1, reason: 'yetkisiz' })).status, 404, 'başka etkinliğin organizatörü');
});

async function session() {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor');
  const kids: User[] = [];
  for (let i = 0; i < 4; i++) kids.push(await member(e, 'participant'));
  const tr = await training(e, org, { staff: [as(ins)], startsAt: hours(-1), endsAt: hours(1) });
  const r = await ins.client.post(`/api/events/${e}/trainings/${tr}/sessions`, { label: 'Giriş', startsAt: hours(-0.5), lateAfter: hours(0.2), closesAt: hours(0.5) });
  return { e, org, ins, kids, tr, id: r.body.id as string, url: `/api/events/${e}/sessions/${r.body.id}` };
}

test('elle yok veya geç yazılıp sınırın altına düşen de uyarılır, mazeretli uyarılmaz', async () => {
  const s = await session();
  const [came, late, excused, absent] = s.kids;
  for (const [u, status] of [[came, 'present'], [late, 'late'], [excused, 'excused'], [absent, 'absent']] as const) assert.equal((await s.ins.client.send('PUT', `${s.url}/records/${u.id}`, { status })).status, 204);
  await t.db.updateTable('attendance_sessions').set({ closes_at: hours(-0.001), late_after: hours(-0.1) }).where('id', '=', s.id).execute();
  await t.closeSessions(); await t.closeSessions(); await t.sendMail();
  assert.deepEqual(s.kids.map((u) => t.mails.filter((m) => m.to === u.email).length), [0, 1, 0, 1]);
});

test('QR kodun kalan süresi sunucudan gelir; eğitmen bilgisayarının saatine bağlı değildir', async () => {
  const s = await session();
  const q = (await s.ins.client.post(`${s.url}/qr`)).body;
  assert.ok(q.validMs > 40_000 && q.validMs <= 45_000, String(q.validMs));
});

test('QR yoklaması kodu okutanın kendi hesabına yazılır; istekte başka kişi gönderilse de', async () => {
  const s = await session();
  const { token } = (await s.ins.client.post(`${s.url}/qr`)).body;
  assert.equal((await s.kids[0].client.post('/api/attendance/check-in', { token, userId: s.kids[1].id })).status, 201);
  const rows = await t.db.selectFrom('attendance_records').select(['user_id', 'source']).where('session_id', '=', s.id).execute();
  assert.deepEqual(rows, [{ user_id: s.kids[0].id, source: 'qr' }]);
  assert.equal((await s.kids[0].client.send('PUT', `${s.url}/records/${s.kids[1].id}`, { status: 'present' })).status, 403);
  for (const u of [s.kids[0], s.org]) assert.equal((await u.client.post('/api/attendance/check-in', { token })).status, u === s.org ? 403 : 409);
  const cancelled = await s.org.client.post(`/api/events/${s.e}/trainings/${s.tr}/cancel`);
  assert.equal(cancelled.status, 204);
  assert.equal((await s.kids[1].client.post('/api/attendance/check-in', { token })).body.error.code, 'qr_expired', 'iptal edilen eğitim');
});

test('devam oranı: 21 oturumda 17 katılım %81 sınırını karşılıyor gibi yuvarlanmaz', async () => {
  const s = await session();
  const [kid] = s.kids;
  await t.db.updateTable('events').set({ settings: JSON.stringify({ ...((await t.db.selectFrom('events').select('settings').where('id', '=', s.e).executeTakeFirstOrThrow()).settings as object), attendance: { minPercent: 81, latePercent: 50, excused: 'exclude', qrSeconds: 45 } }) }).where('id', '=', s.e).execute();
  for (let i = 0; i < 21; i++) {
    const { id } = await t.db.insertInto('attendance_sessions').values({ training_id: s.tr, label: `Oturum ${i}`, starts_at: hours(-3), late_after: hours(-2), closes_at: hours(-1), processed_at: hours(-1) }).returning('id').executeTakeFirstOrThrow();
    await t.db.insertInto('attendance_records').values({ session_id: id, user_id: kid.id, status: i < 17 ? 'present' : 'absent', source: 'manual' }).execute();
  }
  const a = (await kid.client.get(`/api/events/${s.e}/my-attendance`)).body;
  assert.deepEqual([a.percent, a.meets, a.total], [80.9, false, 21]); // 17 / 21 = %80,952
});

test('hakediş: elle hesaplanan tutarlar, kişi toplamları ve genel toplam', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), a = await member(e, 'instructor'), b = await member(e, 'assistant_instructor');
  await rate(e, org, a, '750,55'); await rate(e, org, b, 333.33, '', 'assistant_instructor');
  // dakika, a (75055 kuruş/saat), b (33333 kuruş/saat); elle bölünüp yarım kuruş yukarı yuvarlandı.
  const rows: [number, number, number][] = [[1, 1251, 556], [50, 62546, 27778], [90, 112583, 50000], [95, 118837, 52777], [0, 0, 0], [30, 37528, 16667]];
  let start = -40;
  for (const [minutes, ka, kb] of rows) {
    const id = await training(e, org, { startsAt: hours(start), endsAt: hours(start + 1.5), staff: [as(a), as(b, 'assistant_instructor')] });
    start += 2;
    for (const [u, k] of [[a, ka], [b, kb]] as const) {
      const x = await earningOf(id, u);
      assert.equal(x.planned_minutes, 90);
      assert.equal((await org.client.post(`/api/events/${e}/earnings/${x.id}/approve`, { minutes })).status, 204);
      assert.equal(Number((await earningOf(id, u)).amount_kurus), k, `${minutes} dakika`);
    }
  }
  const r = (await org.client.get(`/api/events/${e}/fees`)).body;
  const of = (u: User) => r.people.find((p: any) => p.userId === u.id);
  assert.deepEqual([of(a).amount, of(b).amount, r.totalAmount, r.totalMinutes, r.totalPaid], [3327.45, 1477.78, 4805.23, 532, 0]);
  const budget = (await org.client.get(`/api/events/${e}/budget`)).body;
  assert.equal(budget.instructors.approved, 4805.23, 'bütçe aynı toplamı gösterir');
});
