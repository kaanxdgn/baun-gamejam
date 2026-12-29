import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { sql } from 'kysely';
import { budgetEntrySchema, sponsorSchema } from '@gj/shared';
import { toCsv, trNumber } from '../src/common/csv';
import { PASSWORD, startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

const inHours = (h: number) => new Date(Date.now() + h * 3600_000);
const photo = () => sharp({ create: { width: 200, height: 150, channels: 3, background: '#335577' } }).jpeg().toBuffer();
const media = (o: object = {}) => ({ caption: 'Atölyeden', albumId: null, isPublic: true, users: [], teams: [], ...o });
async function setup(o: Record<string, unknown> = {}) {
  const id = await t.event({ status: 'published', ...o });
  const [org, member, other] = await Promise.all([t.user({ roles: [['organizer', id]] }), t.user({ roles: [['participant', id]] }), t.user({ roles: [['participant', id]] })]);
  return { id, org, member, other };
}
const share = async (e: Awaited<ReturnType<typeof setup>>, o: object = {}) => {
  const r = await e.member.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data: await photo(), name: 'a.jpg', type: 'image/jpeg' }, media(o));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
};
const archive = (id: string) => t.db.updateTable('events').set({ status: 'archived', archived_at: new Date() }).where('id', '=', id).execute();
const notices = async (u: { client: { get(p: string): Promise<{ body: any }> } }, kind: string) => (await u.client.get('/api/notifications')).body.items.filter((n: { kind: string }) => n.kind === kind);

test('arşivlenen etkinliğin galerisi ve belge şablonu salt okunurdur, kişi yine de fotoğrafını kaldırabilir', async () => {
  const e = await setup();
  const id = await share(e, { users: [e.other.id] }), url = `/api/events/${e.id}/media/${id}`;
  await e.other.client.send('PUT', `${url}/like`);
  await archive(e.id);
  const template = { title: 'Yeni başlık', body: '{{ad}} katıldı, tebrikler.', auto: false, minAttendance: 0, requireSubmission: false, signName: 'Sonradan', signTitle: '' };
  for (const r of [
    await e.member.client.send('PUT', url, media({ caption: 'Sonradan değişti' })), await e.member.client.send('PUT', `${url}/like`), await e.other.client.send('DELETE', `${url}/like`),
    await e.other.client.post(`${url}/comments`, { body: 'Sonradan yorum' }), await e.org.client.send('PUT', `/api/events/${e.id}/certificate-templates/participant`, template),
  ]) assert.deepEqual([r.status, r.body?.error.code], [409, 'archived']);
  const seen = (await e.member.client.get(`/api/public/media/${id}`)).body;
  assert.deepEqual([seen.caption, seen.likes, seen.commentList.length, seen.locked], ['Atölyeden', 1, 0, true]);
  // Kişinin kendi görüntüsü üzerindeki hakkı arşivde de sürer.
  assert.equal((await e.other.client.send('DELETE', `${url}/my-tag`)).status, 204);
  assert.equal((await e.member.client.send('DELETE', url)).status, 204);
});

test('duyuru silinince gönderilmemiş e-postası iptal olur, uzun duyurunun tamamına bağlantı verilir', async () => {
  const e = await setup();
  const url = `/api/events/${e.id}/announcements`, long = 'Uzun duyuru metni. '.repeat(100).trim();
  assert.equal((await e.org.client.post(url, { title: 'Yanlış duyuru', body: long, audience: ['participant'], isPublic: false, sendEmail: true, publishAt: '' })).status, 204);
  await t.publish();
  const [n] = await notices(e.member, 'announcement');
  assert.ok(n.body.length <= 1000 && n.body.endsWith('…'));
  assert.equal(n.link, `/kamp/${e.id}?bolum=duyurular`);
  const [a] = (await e.member.client.get(url)).body;
  assert.equal(a.body, long);
  assert.equal((await e.org.client.send('DELETE', `${url}/${a.id}`)).status, 204);
  await t.sendMail();
  assert.equal(t.mails.filter((m) => m.subject.includes('Yanlış duyuru')).length, 0);
  assert.equal((await notices(e.member, 'announcement')).length, 0);
});

test('kapatılan bildirimden sonra gelen yeni bildirim organizatöre yeniden haber verilir', async () => {
  const e = await setup();
  const id = await share(e);
  const [x, y, z] = await Promise.all([t.user(), t.user(), t.user()]);
  await x.client.post(`/api/media/${id}/report`, { reason: 'Uygunsuz görüntü' });
  await y.client.post(`/api/media/${id}/report`, { reason: 'Uygunsuz görüntü' });
  assert.equal((await notices(e.org, 'media_report')).length, 1);
  assert.equal((await e.org.client.post(`/api/events/${e.id}/media/${id}/moderate`, { action: 'dismiss' })).status, 204);
  await z.client.post(`/api/media/${id}/report`, { reason: 'Hâlâ uygunsuz' });
  assert.equal((await notices(e.org, 'media_report')).length, 2);
});

test('Türkçe yazılan tutar doğru okunur', () => {
  const amount = (v: unknown) => budgetEntrySchema.safeParse({ direction: 'expense', categoryId: '', sponsorId: '', amount: v, description: 'Deneme', occurredOn: '2027-01-05' }).data?.amount;
  for (const [text, n] of [['1.250', 1250], ['1.234,56', 1234.56], ['12.345.678', 12345678], ['1250,5', 1250.5], ['1250.50', 1250.5], ['0,29', 0.29], [' 40 ', 40], [12.5, 12.5]] as const) assert.equal(amount(text), n, String(text));
  for (const bad of ['', '-5', '12,345', '1.23.456', '1,234.56', 'on', '0', '1.250,555']) assert.equal(amount(bad), undefined, bad);
  assert.equal(sponsorSchema.parse({ name: 'Örnek', website: '', tier: '', cash: '25.000', inKind: '' }).cash, 25000);
});

test('CSV: eksi tutar sayı kalır, formül ve Türkçe harf güvenle yazılır', async () => {
  assert.equal(toCsv([[trNumber(-1234.5), '-5', '-2+3', '=1+1', '+90', '@x', '\t=1', 'ğüşıöçİĞÜŞÖÇ;"a"']]), '\uFEFF-1234,5;-5;\'-2+3;\'=1+1;\'+90;\'@x;\'\t=1;"ğüşıöçİĞÜŞÖÇ;""a"""\r\n');
  const e = await setup();
  await e.org.client.post(`/api/events/${e.id}/budget-entries`, { direction: 'expense', categoryId: '', sponsorId: '', amount: '1.500,25', description: 'Afiş', occurredOn: '2027-01-05' });
  assert.match(await (await e.org.client.raw(`/api/events/${e.id}/reports/budget/csv`)).text(), /Kalan;-1500,25\r\n/);
});

test('rapor ve bütçe toplamları SQL ile aynıdır, aynı adlı iki eğitmen ayrı satırda kalır', async () => {
  const e = await setup();
  // Yardımcı işlev herkese aynı adı verir: iki farklı "Test Kişisi".
  const staff = await Promise.all([t.user({ roles: [['instructor', e.id]] }), t.user({ roles: [['instructor', e.id]] })]);
  const amounts = [[90, 50_000, 75_000, 'paid'], [60, 33_333, 33_333, 'approved']] as const;
  for (const [i, s] of staff.entries()) {
    const tr = await t.db.insertInto('trainings').values({ event_id: e.id, title: `Eğitim ${i}`, starts_at: inHours(-9 + i), ends_at: inHours(-7 + i) }).returning('id').executeTakeFirstOrThrow();
    const [minutes, rate, amount, status] = amounts[i];
    await t.db.insertInto('earnings').values({ training_id: tr.id, user_id: s.id, role: 'instructor', planned_minutes: 120, approved_minutes: minutes, rate_kurus_snapshot: rate, amount_kurus: amount, status, ...(status === 'paid' && { paid_at: new Date() }) }).execute();
  }
  for (const [direction, amount] of [['income', '10.000'], ['expense', '0,10'], ['expense', '0,20'], ['expense', '99,99']]) assert.equal((await e.org.client.post(`/api/events/${e.id}/budget-entries`, { direction, categoryId: '', sponsorId: '', amount, description: 'Kayıt', occurredOn: '2027-01-05' })).status, 204);
  const people = (await e.org.client.get(`/api/events/${e.id}/reports/earnings`)).body[0].rows;
  assert.deepEqual(people.map((r: unknown[]) => r.slice(1)).sort((a: number[], b: number[]) => a[0] - b[0]), [[1, 333.33, 0], [1.5, 750, 750]]);
  const { rows: [q] } = await sql<{ income: string; expense: string }>`SELECT (SELECT sum(amount_kurus) FROM budget_entries WHERE event_id = ${e.id} AND direction = 'income') AS income,
    (SELECT sum(amount_kurus) FROM budget_entries WHERE event_id = ${e.id} AND direction = 'expense') + (SELECT sum(x.amount_kurus) FROM earnings x JOIN trainings r ON r.id = x.training_id WHERE r.event_id = ${e.id}) AS expense`.execute(t.db);
  const b = (await e.org.client.get(`/api/events/${e.id}/budget`)).body, years = (await e.org.client.get('/api/reports/years')).body[2].rows[0];
  assert.deepEqual([b.income, b.expense, b.balance], [Number(q.income) / 100, Number(q.expense) / 100, (Number(q.income) - Number(q.expense)) / 100]);
  assert.deepEqual([years[1], years[3]], [b.expense, b.income]);
  assert.equal(b.expense, 1183.62);
});

test('hesabını silen kişiye arşivde yeni belge düzenlenmez; adı başkasının bildiriminde kalmaz', async () => {
  const e = await setup({ jam_ends_at: inHours(-40), results_at: inHours(-1), results_finalized_at: inHours(-2) });
  await t.db.updateTable('users').set({ full_name: 'Gizem Örnek' }).where('id', '=', e.member.id).execute();
  await share(e, { users: [e.other.id] });
  await e.org.client.send('PUT', `/api/events/${e.id}/certificate-templates/participant`, { title: 'Katılım', body: '{{ad}} katıldı, tebrikler.', auto: false, minAttendance: 0, requireSubmission: false, signName: '', signTitle: '' });
  await archive(e.id);
  assert.equal((await notices(e.other, 'media_tag')).length, 1);
  assert.equal((await e.member.client.post('/api/my-data/delete-account', { password: PASSWORD })).status, 204);
  assert.equal((await notices(e.other, 'media_tag')).length, 0);
  const url = `/api/events/${e.id}/certificates`;
  assert.deepEqual((await e.org.client.get(url)).body.candidates.map((c: { userId: string }) => c.userId), [e.other.id]);
  assert.equal((await e.org.client.post(url, { kind: 'participant' })).body.count, 1);
  assert.equal((await e.org.client.post(`${url}/one`, { kind: 'participant', userId: e.member.id, reason: 'Yanlışlıkla' })).status, 404);
});

test('indirilen kişisel veride kişinin yazdığı içerikler de vardır, başkasınınki yoktur', async () => {
  const e = await setup();
  const id = await share(e);
  await e.member.client.post(`/api/events/${e.id}/media/${id}/comments`, { body: 'Benim yorumum' });
  await e.other.client.post(`/api/events/${e.id}/media/${id}/comments`, { body: 'Başkasının yorumu' });
  await t.db.insertInto('creative_inputs').values({ event_id: e.id, user_id: e.member.id, kind: 'kavram', position: 1, value: 'Deniz feneri' }).execute();
  const team = await t.db.insertInto('teams').values({ event_id: e.id, name: 'Kuzey' }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('devlogs').values({ team_id: team.id, author_id: e.member.id, title: 'İlk gün', body: 'Günlük yazım' }).execute();
  await t.db.insertInto('support_requests').values({ team_id: team.id, created_by: e.member.id, subject: 'Yardım', body: 'Destek talebim' }).execute();
  const tr = await t.db.insertInto('trainings').values({ event_id: e.id, title: 'Unity', starts_at: inHours(-5), ends_at: inHours(-3) }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('training_ratings').values({ training_id: tr.id, user_id: e.member.id, rating: 5, comment: 'Eğitim görüşüm' }).execute();
  const text = JSON.stringify((await e.member.client.get('/api/my-data')).body);
  for (const own of ['Atölyeden', 'Benim yorumum', 'Deniz feneri', 'Günlük yazım', 'Destek talebim', 'Eğitim görüşüm']) assert.ok(text.includes(own), own);
  assert.ok(!text.includes('Başkasının yorumu'));
});
