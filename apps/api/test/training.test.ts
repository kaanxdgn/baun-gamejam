import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Role } from '@gj/shared';
import { samplePdf } from '../src/db/sample-pdf';
import { amountKurus } from '../src/training/fees.service';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

const H = 3600_000;
const hours = (h: number) => new Date(Date.now() + h * H);
const open = () => t.event({ status: 'published' });
const member = (e: string, ...roles: Role[]) => t.user({ roles: roles.map((r): [Role, string] => [r, e]) });
type User = Awaited<ReturnType<typeof member>>;
const body = (o: Record<string, unknown> = {}) => ({ title: 'Unity', description: '', location: 'Lab', startsAt: hours(-3).toISOString(), endsAt: hours(-1).toISOString(), staff: [], ...o });
const staff = (u: User, role = 'instructor') => ({ userId: u.id, role });
async function training(e: string, org: User, o: Record<string, unknown> = {}) {
  const r = await org.client.post(`/api/events/${e}/trainings`, body(o));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
}
const earningOf = (tr: string, u: User) => t.db.selectFrom('earnings').selectAll().where('training_id', '=', tr).where('user_id', '=', u.id).executeTakeFirstOrThrow();

/** Bitmiş eğitim, saatlik ücret ve taslak hakediş. */
async function paidSetup(rate: unknown = 600) {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor');
  const tr = await training(e, org, { staff: [staff(ins)] });
  assert.equal((await org.client.send('PUT', `/api/events/${e}/fee-rates`, { userId: ins.id, role: 'instructor', trainingId: '', hourlyRate: rate })).status, 204);
  const { id } = await earningOf(tr, ins);
  return { e, org, ins, tr, id, url: `/api/events/${e}/earnings/${id}` };
}
async function session(o: Record<string, unknown> = {}) {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), kid = await member(e, 'participant');
  const tr = await training(e, org, { staff: [staff(ins)], startsAt: hours(-1).toISOString(), endsAt: hours(1).toISOString() });
  const r = await ins.client.post(`/api/events/${e}/trainings/${tr}/sessions`, { label: 'Giriş', startsAt: hours(-0.5).toISOString(), lateAfter: hours(0.2).toISOString(), closesAt: hours(0.5).toISOString(), ...o });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { e, org, ins, kid, tr, id: r.body.id as string, url: `/api/events/${e}/sessions/${r.body.id}` };
}
const qr = async (s: Awaited<ReturnType<typeof session>>) => (await s.ins.client.post(`${s.url}/qr`)).body.token as string;

test('program: çakışan görevli reddedilir, eş zamanlı istekte de', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), out = await t.user();
  assert.ok((await org.client.post(`/api/events/${e}/trainings`, body({ staff: [staff(out)] }))).body.error.fields.staff, 'görevi olmayan atanamaz');
  const rs = await Promise.all([1, 2, 3].map((i) => org.client.post(`/api/events/${e}/trainings`, body({ title: `Eğitim ${i}`, staff: [staff(ins)] }))));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 400, 400]);
  assert.equal((await org.client.post(`/api/events/${e}/trainings`, body({ startsAt: hours(-1).toISOString(), endsAt: hours(0).toISOString(), staff: [staff(ins)] }))).status, 201, 'biter bitmez başlayan çakışmaz');
  assert.equal((await ins.client.post(`/api/events/${e}/trainings`, body())).status, 403);
});

test('program değişikliği katılımcılara ve eğitmene bildirilir', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), kid = await member(e, 'participant');
  const o = { startsAt: hours(5).toISOString(), endsAt: hours(6).toISOString(), staff: [staff(ins)] };
  const id = await training(e, org, o);
  const url = `/api/events/${e}/trainings/${id}`;
  await org.client.send('PATCH', url, body({ ...o, description: 'yalnızca açıklama', version: 1 }));
  await t.sendMail();
  assert.equal(t.mails.filter((m) => m.to === kid.email).length, 0, 'açıklama değişikliği bildirilmez');
  assert.equal((await org.client.send('PATCH', url, body({ ...o, location: 'Yeni Salon', version: 2 }))).status, 204);
  assert.equal((await org.client.send('PATCH', url, body({ ...o, version: 2 }))).body.error.code, 'stale');
  assert.equal((await org.client.post(`${url}/cancel`)).status, 204);
  await t.sendMail();
  for (const u of [kid, ins]) {
    const got = t.mails.filter((m) => m.to === u.email);
    assert.equal(got.length, 2);
    assert.ok(got.some((m) => m.text.includes('Yeni yer: Yeni Salon')) && got.some((m) => m.subject.includes('iptal')));
    assert.ok(got.every((m) => !/\{\{|undefined/.test(m.text)));
  }
});

test('materyal: yalnızca atanmış eğitmen ekler, dosya türü denetlenir, etkinlik dışından indirilemez', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), other = await member(e, 'instructor'), kid = await member(e, 'participant');
  const id = await training(e, org, { staff: [staff(ins)] });
  const url = `/api/events/${e}/trainings/${id}`;
  const send = (u: User, kind: string, name: string, data: Buffer | null, extra = {}) => u.client.upload('POST', `${url}/materials`, 'file', data && { data, name }, { kind, title: 'Materyal', body: '', url: '', ...extra });
  assert.equal((await send(other, 'pdf', 'a.pdf', samplePdf(['a']))).status, 403, 'başka eğitimin eğitmeni ekleyemez');
  assert.equal((await send(kid, 'pdf', 'a.pdf', samplePdf(['a']))).status, 403);
  assert.equal((await send(ins, 'pdf', 'a.pdf', samplePdf(['a']))).status, 204);
  const zip = (name: string) => { const n = Buffer.from(name), c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(n.length, 28); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(4, 16); return Buffer.concat([Buffer.from('PK\x03\x04'), c, n, end]); };
  assert.equal((await send(ins, 'source', 'kod.zip', zip('src/main.cs'))).status, 204);
  assert.equal((await send(ins, 'source', 'Oyuncu.cs', Buffer.from('class Oyuncu {}'))).status, 204);
  for (const [kind, name, data] of [['source', 'kod.zip', zip('araç/kur.exe')], ['source', 'x.zip', Buffer.from('PK\x03\x04bozuk')], ['slides', 'x.pptx', zip('ppt/vbaProject.bin')], ['source', 'x.html', Buffer.from('<script>')], ['pdf', 'x.pdf', Buffer.from('<html>')], ['video', 'x.mp4', Buffer.from('MZ')], ['note', 'x.txt', Buffer.from('x')]] as const)
    assert.equal((await send(ins, kind, name, data, { body: 'x' })).body?.error.code, 'file_rejected', name);
  assert.equal((await send(ins, 'link', '', null, { url: 'javascript:alert(1)' })).status, 400);
  const m = (await kid.client.get(url)).body.materials;
  assert.equal(m.length, 3);
  const file = `${url}/materials/${m[0].id}/file`;
  const got = await kid.client.raw(file);
  assert.equal(got.status, 200);
  assert.match(got.headers.get('content-disposition')!, /^attachment/);
  const e2 = await open();
  const stranger = await member(e2, 'participant');
  assert.equal((await stranger.client.get(file)).status, 403);
  assert.equal((await stranger.client.get(file.replace(e, e2))).status, 404);
  assert.equal((await t.db.updateTable('role_assignments').set({ role: 'jury' }).where('user_id', '=', ins.id).execute()).length, 1);
  assert.equal((await send(ins, 'pdf', 'a.pdf', samplePdf(['a']))).status, 403, 'görevi alınan eğitmen eski atamasıyla ekleyemez');
});

test('soru, cevap ve değerlendirme', async () => {
  const e = await open();
  const org = await member(e, 'organizer'), ins = await member(e, 'instructor'), kid = await member(e, 'participant'), kid2 = await member(e, 'participant');
  const id = await training(e, org, { staff: [staff(ins)] }), future = await training(e, org, { startsAt: hours(2).toISOString(), endsAt: hours(3).toISOString() });
  const url = `/api/events/${e}/trainings/${id}`;
  assert.equal((await kid.client.post(`${url}/questions`, { body: 'Nasıl?' })).status, 204);
  const q = (await kid.client.get(url)).body.questions[0].id;
  assert.equal((await kid2.client.post(`${url}/questions/${q}/answers`, { body: 'Böyle' })).status, 403);
  assert.equal((await ins.client.post(`${url}/questions/${q}/answers`, { body: 'Böyle' })).status, 204);
  assert.equal((await kid2.client.send('DELETE', `${url}/questions/${q}`)).status, 403);
  assert.equal((await kid.client.send('PUT', `/api/events/${e}/trainings/${future}/rating`, { rating: 5, comment: '' })).body.error.code, 'not_finished');
  await kid.client.send('PUT', `${url}/rating`, { rating: 2, comment: 'Hızlıydı' });
  await kid.client.send('PUT', `${url}/rating`, { rating: 4, comment: 'Hızlıydı' });
  const seen = (await ins.client.get(url)).body;
  assert.deepEqual(seen.ratings, { count: 1, average: 4, comments: [{ rating: 4, comment: 'Hızlıydı' }] });
  assert.equal((await kid2.client.get(url)).body.ratings, null);
  assert.equal((await kid.client.send('DELETE', `${url}/questions/${q}`)).status, 204);
});

test('KT-08 süresi dolmuş QR reddedilir', async () => {
  const s = await session();
  const token = await qr(s);
  assert.ok((await t.db.selectFrom('attendance_qr_tokens').selectAll().where('session_id', '=', s.id).execute()).every((r) => !r.token_hash.toString('utf8').includes(token)));
  await t.db.updateTable('attendance_qr_tokens').set({ expires_at: hours(-0.001) }).where('session_id', '=', s.id).execute();
  assert.equal((await s.kid.client.post('/api/attendance/check-in', { token })).body.error.code, 'qr_expired');
  assert.equal((await s.kid.client.post('/api/attendance/check-in', { token: 'uydurma-bir-anahtar-degeri' })).body.error.code, 'qr_expired');
  const fresh = await qr(s);
  await t.db.updateTable('attendance_sessions').set({ closes_at: hours(-0.001), late_after: hours(-0.1) }).where('id', '=', s.id).execute();
  assert.equal((await s.kid.client.post('/api/attendance/check-in', { token: fresh })).body.error.code, 'qr_expired', 'oturum kapanınca geçerli kod da işe yaramaz');
  assert.equal((await s.ins.client.post(`${s.url}/qr`)).body.error.code, 'closed');
});

test('KT-09 mükerrer yoklama reddedilir, eş zamanlı istekte de', async () => {
  const s = await session();
  const token = await qr(s);
  const rs = await Promise.all([1, 2, 3, 4].map(() => s.kid.client.post('/api/attendance/check-in', { token })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409, 409]);
  assert.equal(rs.find((r) => r.status === 201)!.body.status, 'present');
  assert.equal((await s.kid.client.post('/api/attendance/check-in', { token: await qr(s) })).status, 409, 'yeni kodla da ikinci kez alınmaz');
  const outsider = await member(await open(), 'participant');
  assert.equal((await outsider.client.post('/api/attendance/check-in', { token })).status, 403);
  assert.equal((await t.client().post('/api/attendance/check-in', { token })).status, 401);
  const other = await member(s.e, 'instructor');
  assert.equal((await other.client.post(`${s.url}/qr`)).status, 403, 'bu eğitime atanmamış eğitmen kod üretemez');
});

test('geç katılım, elle kayıt, gerekçeli değişiklik ve geçmişi', async () => {
  const s = await session({ lateAfter: hours(-0.2).toISOString() });
  assert.equal((await s.kid.client.post('/api/attendance/check-in', { token: await qr(s) })).body.status, 'late');
  const put = (u: User, b: object, c = s.ins) => c.client.send('PUT', `${s.url}/records/${u.id}`, b);
  assert.equal((await put(s.kid, { status: 'present' })).body.error.fields.reason !== undefined, true);
  assert.equal((await put(s.kid, { status: 'present', reason: 'Kapıda bekletildi' })).status, 204);
  assert.equal((await put(s.kid, { status: 'present' }, s.kid)).status, 403);
  assert.equal((await put(await t.user(), { status: 'present' })).status, 404, 'katılımcı olmayana kayıt açılmaz');
  const r = (await s.org.client.get(s.url)).body;
  assert.deepEqual([r.changes.length, r.changes[0].from, r.changes[0].to, r.changes[0].reason], [1, 'late', 'present', 'Kapıda bekletildi']);
  await assert.rejects(t.db.deleteFrom('attendance_changes').execute(), /degistirilemez/);
});

test('oturum kapanınca gelmeyen yok yazılır, sınırın altı bir kez uyarılır; oran ayara göre hesaplanır', async () => {
  const s = await session();
  const late = await member(s.e, 'participant'), excused = await member(s.e, 'participant'), absent = await member(s.e, 'participant');
  await s.kid.client.post('/api/attendance/check-in', { token: await qr(s) });
  await s.ins.client.send('PUT', `${s.url}/records/${late.id}`, { status: 'late' });
  await s.ins.client.send('PUT', `${s.url}/records/${excused.id}`, { status: 'excused', note: 'Sağlık raporu' });
  await t.db.updateTable('attendance_sessions').set({ closes_at: hours(-0.001), late_after: hours(-0.1) }).where('id', '=', s.id).execute();
  await Promise.all([t.closeSessions(), t.closeSessions()]);
  await t.sendMail();
  assert.equal(t.mails.filter((m) => m.to === absent.email && m.subject.includes('devam')).length, 1);
  assert.equal(t.mails.filter((m) => m.to === s.kid.email).length, 0);
  const read = async () => { const { people } = (await s.org.client.get(`/api/events/${s.e}/attendance`)).body; return [s.kid, late, excused, absent].map((u) => { const p = people.find((x: any) => x.userId === u.id); return [p.percent, p.meets]; }); };
  assert.deepEqual(await read(), [[100, true], [50, false], [null, null], [0, false]]);
  const { settings } = (await s.org.client.get(`/api/events/${s.e}`)).body;
  assert.equal((await s.org.client.send('PUT', `/api/events/${s.e}/settings`, { ...settings, attendance: { minPercent: 80, latePercent: 80, excused: 'present', qrSeconds: 60 } })).status, 204);
  assert.deepEqual(await read(), [[100, true], [80, true], [100, true], [0, false]]);
  assert.equal((await absent.client.get(`/api/events/${s.e}/my-attendance`)).body.records[0].status, 'absent');
  assert.equal((await absent.client.get(`/api/events/${s.e}/attendance`)).status, 403, 'katılımcı herkesinkini göremez');
});

test('KT-16 ücret değişince onaylı hakediş korunur', async () => {
  const a = await paidSetup('600,50');
  assert.equal((await a.org.client.post(`${a.url}/approve`, { minutes: 100 })).status, 204);
  assert.equal(Number((await earningOf(a.tr, a.ins)).amount_kurus), 100083);
  await a.org.client.send('PUT', `/api/events/${a.e}/fee-rates`, { userId: a.ins.id, role: 'instructor', trainingId: '', hourlyRate: 900 });
  assert.equal(Number((await earningOf(a.tr, a.ins)).amount_kurus), 100083);
  const { version } = (await a.org.client.get(`/api/events/${a.e}/trainings/${a.tr}`)).body;
  assert.equal((await a.org.client.send('PATCH', `/api/events/${a.e}/trainings/${a.tr}`, body({ staff: [], version }))).body.error.code, 'has_earnings');
  assert.equal((await a.org.client.post(`/api/events/${a.e}/trainings/${a.tr}/cancel`)).body.error.code, 'has_earnings');
  await assert.rejects(t.db.updateTable('earnings').set({ amount_kurus: 1 }).where('id', '=', a.id).execute(), /duzeltme kaydi/);
  await assert.rejects(t.db.deleteFrom('earnings').where('id', '=', a.id).execute(), /silinemez/);
});

test('KT-17 süre düzeltmesi gerekçeyle yapılır ve denetim kaydı bırakır', async () => {
  const a = await paidSetup();
  assert.equal((await a.org.client.post(`${a.url}/adjust`, { minutes: 90, hourlyRate: 600, reason: 'Eksik yazıldı' })).body.error.code, 'not_approved');
  await a.org.client.post(`${a.url}/approve`, { minutes: 120 });
  assert.equal((await a.org.client.post(`${a.url}/adjust`, { minutes: 90, hourlyRate: 600, reason: '' })).status, 400);
  assert.equal((await a.org.client.post(`${a.url}/adjust`, { minutes: 90, hourlyRate: 600, reason: 'Ders erken bitti' })).status, 204);
  const e = (await a.org.client.get(`/api/events/${a.e}/fees`)).body.earnings[0];
  assert.deepEqual([e.amount, e.adjustments[0].oldAmount, e.adjustments[0].newAmount, e.adjustments[0].reason], [900, 1200, 900, 'Ders erken bitti']);
  assert.ok(await t.db.selectFrom('audit_logs').select('id').where('action', '=', 'earning.adjusted').where('entity_id', '=', a.id).executeTakeFirst());
  await assert.rejects(t.db.updateTable('earning_adjustments').set({ reason: 'başka gerekçe' }).execute(), /degistirilemez/);
});

test('KT-18 başka kişinin ücreti okunamaz ve değiştirilemez', async () => {
  const a = await paidSetup();
  const other = await member(a.e, 'instructor'), kid = await member(a.e, 'participant');
  await a.org.client.post(`${a.url}/approve`, { minutes: 60 });
  assert.equal((await a.ins.client.get(`/api/events/${a.e}/my-earnings`)).body[0].amount, 600);
  assert.deepEqual((await other.client.get(`/api/events/${a.e}/my-earnings`)).body, []);
  for (const u of [other, a.ins, kid]) for (const p of ['fees', 'fees-export']) assert.equal((await u.client.get(`/api/events/${a.e}/${p}`)).status, 403);
  assert.equal((await other.client.send('PUT', `${a.url}/actual`, { minutes: 999 })).status, 404);
  const stranger = await member(await open(), 'organizer');
  assert.equal((await stranger.client.get(`/api/events/${a.e}/fees`)).status, 403);
  assert.doesNotMatch(JSON.stringify([(await other.client.get(`/api/events/${a.e}/trainings/${a.tr}`)).body, (await other.client.get(`/api/events/${a.e}/trainings`)).body]), /rate_kurus|hourlyRate|amount/);
});

test('hakediş akışı: bildirim, onay, ödeme; kişi kendi hakedişini onaylayamaz', async () => {
  const a = await paidSetup();
  assert.equal((await a.ins.client.send('PUT', `${a.url}/actual`, { minutes: 110 })).status, 204);
  assert.equal((await a.ins.client.post(`${a.url}/approve`, { minutes: 110 })).status, 403);
  assert.equal((await a.org.client.post(`${a.url}/payment`, { status: 'paid' })).body.error.code, 'invalid_transition');
  const both = await Promise.all([110, 120].map((minutes) => a.org.client.post(`${a.url}/approve`, { minutes })));
  assert.deepEqual(both.map((r) => r.status).sort(), [204, 409]);
  assert.equal((await a.org.client.post(`${a.url}/payment`, { status: 'approved' })).status, 204);
  assert.equal((await a.org.client.post(`${a.url}/payment`, { status: 'paid', paidAt: hours(-1).toISOString(), note: 'Dekont 12' })).status, 204);
  assert.equal((await a.ins.client.get(`/api/events/${a.e}/my-earnings`)).body[0].note, 'Dekont 12');
  const both2 = await member(a.e, 'organizer', 'assistant_instructor');
  const tr = await training(a.e, a.org, { startsAt: hours(-6).toISOString(), endsAt: hours(-5).toISOString(), staff: [staff(both2, 'assistant_instructor')] });
  assert.equal((await both2.client.send('PUT', `/api/events/${a.e}/fee-rates`, { userId: both2.id, role: 'assistant_instructor', trainingId: '', hourlyRate: 9999 })).status, 403);
  assert.equal((await both2.client.post(`/api/events/${a.e}/earnings/${(await earningOf(tr, both2)).id}/approve`, { minutes: 60 })).status, 403);
});

test('eğitime özel ücret genel ücretin önüne geçer; toplamlar kuruşu kuruşuna tutar', async () => {
  const a = await paidSetup(333.33);
  await a.org.client.send('PUT', `/api/events/${a.e}/fee-rates`, { userId: a.ins.id, role: 'instructor', trainingId: a.tr, hourlyRate: 500 });
  await a.org.client.post(`${a.url}/approve`, { minutes: 60 });
  const tr2 = await training(a.e, a.org, { startsAt: hours(-9).toISOString(), endsAt: hours(-8).toISOString(), staff: [staff(a.ins)] });
  await a.org.client.post(`/api/events/${a.e}/earnings/${(await earningOf(tr2, a.ins)).id}/approve`, { minutes: 50 });
  const r = (await a.org.client.get(`/api/events/${a.e}/fees`)).body;
  assert.deepEqual([r.totalAmount, r.totalMinutes, r.people[0].amount], [777.78, 110, 777.78]);
  assert.equal(amountKurus(50, 33333), 27778);
  assert.match(await (await a.org.client.raw(`/api/events/${a.e}/fees-export`)).text(), /777,78/);
});
