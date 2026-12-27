import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { toCsv } from '../src/applications/review.service';
import { samplePdf } from '../src/db/sample-pdf';
import { startApp, type TestApp, unique } from './helpers';

let t: TestApp, github: Server, facultyId: string, departmentId: string, otherDepartment: string;
let githubMode: 'ok' | 'down' = 'ok';
let githubHits: string[] = [];
const pdf = { data: samplePdf(['Test']), name: 'transkript ığüşöç.pdf' };
const ago = (d: number) => new Date(Date.now() - d * 86_400_000), ahead = (d: number) => ago(-d);

before(async () => {
  github = createServer((req, res) => {
    githubHits.push(req.url!);
    if (githubMode === 'down') return void req.socket.destroy();
    res.setHeader('content-type', 'application/json');
    if (req.url!.includes('yokki')) { res.statusCode = 404; return void res.end('{}'); }
    res.end(req.url!.includes('/repos') ? JSON.stringify([{ name: 'oyun', description: null, language: 'C#', stargazers_count: 2, pushed_at: '2026-01-01T00:00:00Z', html_url: 'javascript:alert(1)', fork: false }]) : JSON.stringify({ public_repos: 1, created_at: '2020-01-01T00:00:00Z' }));
  });
  await new Promise<void>((r) => github.listen(0, '127.0.0.1', r));
  t = await startApp({ GITHUB_API_URL: `http://127.0.0.1:${(github.address() as AddressInfo).port}` });
  facultyId = (await t.db.insertInto('faculties').values({ name: unique('Fakülte') }).returning('id').executeTakeFirstOrThrow()).id;
  const other = (await t.db.insertInto('faculties').values({ name: unique('Fakülte') }).returning('id').executeTakeFirstOrThrow()).id;
  departmentId = (await t.db.insertInto('departments').values({ faculty_id: facultyId, name: 'Bölüm' }).returning('id').executeTakeFirstOrThrow()).id;
  otherDepartment = (await t.db.insertInto('departments').values({ faculty_id: other, name: 'Başka' }).returning('id').executeTakeFirstOrThrow()).id;
});
after(async () => { await t.close(); github.close(); });

let no = 200000000;
const form = (o: Record<string, unknown> = {}) => ({ fullName: 'Aday Kişi', phone: '0500 000 00 00', studentNo: String(++no), facultyId, departmentId, classYear: 1, gpa: '3,10', category: 'programmer', answers: {}, ...o });
const student = () => t.user({ email: `${unique('aday')}@ogr.balikesir.edu.tr` });
const openEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', application_starts_at: ago(5), application_ends_at: ahead(5), programmer_quota: 1, designer_quota: 1, ...o });
const apply = async (eventId: string, o: Record<string, unknown> = {}) => {
  const u = await student();
  const r = await u.client.upload('POST', `/api/events/${eventId}/my-application`, 'transcript', pdf, form(o));
  assert.equal(r.status, 204, JSON.stringify(r.body));
  const { id } = await t.db.selectFrom('applications').select('id').where('event_id', '=', eventId).where('user_id', '=', u.id).executeTakeFirstOrThrow();
  return { ...u, applicationId: id };
};
const criterion = (eventId: string, weight = 100, name = 'Motivasyon') => t.db.insertInto('evaluation_criteria').values({ event_id: eventId, scope: 'application', name, weight, min_score: 0, max_score: 10 }).returning('id').executeTakeFirstOrThrow().then((r) => r.id);
const organizer = (eventId: string) => t.user({ roles: [['organizer', eventId]] });
const verify = (eventId: string) => t.db.updateTable('applications').set({ student_verified_at: new Date() }).where('event_id', '=', eventId).execute();
const status = async (id: string) => (await t.db.selectFrom('applications').select('status').where('id', '=', id).executeTakeFirstOrThrow()).status;
const accept = { status: 'accepted', reason: 'Test gerekçesi' };

test('KT-01 mükerrer başvuru engellenir (aynı kişi, aynı numara, eş zamanlı istek)', async () => {
  const e = await openEvent();
  const u = await student();
  const body = form();
  const url = `/api/events/${e}/my-application`;
  const rs = await Promise.all([1, 2, 3].map(() => u.client.upload('POST', url, 'transcript', pdf, body)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409, 409]);
  const v = await student();
  const same = await v.client.upload('POST', url, 'transcript', pdf, form({ studentNo: body.studentNo }));
  assert.equal(same.status, 409);
  assert.ok(same.body.error.fields.studentNo);
  assert.equal((await t.db.selectFrom('files').select('id').where('event_id', '=', e).execute()).length, 1, 'başarısız isteklerin dosyası kalmaz');
});

test('KT-02 son kontenjan için iki eş zamanlı kabul kotayı aşmaz', async () => {
  for (let i = 0; i < 5; i++) {
    const e = await openEvent();
    const [a, b, org1, org2] = [await apply(e), await apply(e), await organizer(e), await organizer(e)];
    await verify(e);
    const rs = await Promise.all([org1.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept), org2.client.post(`/api/events/${e}/applications/${b.applicationId}/decision`, accept)]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409]);
    assert.equal(rs.find((r) => r.status === 409)!.body.error.code, 'quota_full');
  }
  // Uygulama kuralı atlansa bile veritabanı kotayı korur.
  const e = await openEvent();
  await apply(e); await apply(e);
  await assert.rejects(t.db.updateTable('applications').set({ status: 'accepted' }).where('event_id', '=', e).execute(), /kontenjan dolu/);
});

test('KT-03 önceki yılda reddedilen aday tanınır ve öncelik puanı alır', async () => {
  const first = await openEvent(), second = await openEvent();
  const a = await apply(first);
  await t.db.updateTable('applications').set({ status: 'rejected' }).where('id', '=', a.applicationId).execute();
  const { student_no } = await t.db.selectFrom('applications').select('student_no').where('id', '=', a.applicationId).executeTakeFirstOrThrow();
  // Başka bir hesapla gelse de öğrenci numarasından tanınır.
  const again = await apply(second, { studentNo: student_no, classYear: 2 });
  const fresh = await apply(second);
  const org = await organizer(second);
  const d = (await org.client.get(`/api/events/${second}/applications/${again.applicationId}`)).body;
  assert.deepEqual([d.previouslyRejected, d.bonus], [true, 10], '2. sınıf (5) + önceki ret (5)');
  assert.equal((await org.client.get(`/api/events/${second}/applications/${fresh.applicationId}`)).body.bonus, 0);
  assert.equal((await org.client.get(`/api/events/${second}/applications?repeat=yes`)).body.total, 1);
});

test('KT-04 e-posta hatasında kabul kaydı korunur ve yeniden gönderilir', async () => {
  const e = await openEvent();
  const a = await apply(e), org = await organizer(e);
  await verify(e); await t.sendMail();
  t.mail.fail = true;
  assert.equal((await org.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept)).status, 204);
  await t.sendMail();
  assert.equal(await status(a.applicationId), 'accepted');
  const mail = (await org.client.get(`/api/events/${e}/emails`)).body.items.find((m: any) => m.templateKey === 'application_accepted');
  assert.deepEqual([mail.status, mail.lastError], ['queued', 'SMTP kapalı']);
  t.mail.fail = false;
  const stranger = await organizer(await t.event());
  assert.equal((await stranger.client.post(`/api/events/${e}/emails/${mail.id}/retry`)).status, 403);
  assert.equal((await org.client.post(`/api/events/${e}/emails/${mail.id}/retry`)).status, 204);
  await t.sendMail();
  const sent = t.mails.findLast((m) => m.to === a.email)!;
  assert.match(sent.subject, /Test Etkinliği: kabul edildin/);
  assert.doesNotMatch(sent.text, /\{\{|undefined/);
});

test('KT-06 başkasının transkriptine erişilemez', async () => {
  const e = await openEvent();
  const a = await apply(e), b = await apply(e);
  const url = `/api/events/${e}/applications/${a.applicationId}/transcript`;
  assert.equal((await b.client.get(url)).status, 403);
  assert.equal((await a.client.get(url)).status, 403, 'aday organizatör adresini kullanamaz');
  const other = await t.event();
  const stranger = await organizer(other);
  assert.equal((await stranger.client.get(url)).status, 403);
  assert.equal((await stranger.client.get(`/api/events/${other}/applications/${a.applicationId}/transcript`)).status, 404, 'kendi etkinliği üzerinden de ulaşamaz');
  const jury = await t.user({ roles: [['jury', e]] });
  assert.equal((await jury.client.get(url)).status, 403);
  const { transcript_file_id } = await t.db.selectFrom('applications').select('transcript_file_id').where('id', '=', a.applicationId).executeTakeFirstOrThrow();
  assert.equal((await t.client().get(`/api/public/files/${transcript_file_id}`)).status, 404, 'genel dosya adresinden sızmaz');
  const own = await a.client.raw(`/api/events/${e}/my-application/transcript`);
  assert.equal(own.status, 200);
  assert.match(own.headers.get('content-disposition')!, /^attachment/);
  assert.deepEqual(Buffer.from(await own.arrayBuffer()), pdf.data);
  const org = await organizer(e);
  assert.equal((await org.client.raw(url)).status, 200);
  assert.ok(await t.db.selectFrom('audit_logs').select('id').where('action', '=', 'application.transcript_viewed').where('entity_id', '=', a.applicationId).executeTakeFirst(), 'görüntüleme kaydedilir');
});

test('KT-19 zararlı veya izinsiz dosya reddedilir', async () => {
  const e = await openEvent();
  const u = await student();
  const bomb = deflateSync(Buffer.alloc(40 * 1024 * 1024));
  const objStm = (inner: string | Buffer) => { const z = typeof inner === 'string' ? deflateSync(inner) : inner; return Buffer.concat([Buffer.from('%PDF-1.5\n1 0 obj\n<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n'), z, Buffer.from('\nendstream\nendobj\n%%EOF')]); };
  const bad: [string, Buffer][] = [
    ['PDF adlı HTML', Buffer.from('<html><script>alert(1)</script></html>')], ['çalıştırılabilir dosya', Buffer.from('MZ\x90\x00 %PDF-1.4 %%EOF')],
    ['JavaScript içeren PDF', samplePdf(['x'], '/OpenAction << /S /JavaScript /JS (app.alert(1)) >>')], ['gizlenmiş JavaScript', samplePdf(['x'], '/OpenAction << /S /J#61vaScript >>')],
    ['sıkıştırılmış JavaScript', objStm('<< /S /JavaScript >>')], ['açılınca şişen PDF', objStm(bomb)], ['ek dosyalı PDF', samplePdf(['x'], '/Names << /EmbeddedFiles 9 0 R >>')],
    ['virüs deneme imzası', samplePdf(['X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR'])],
  ];
  // samplePdf parantezleri kaçırdığı için imza ayrıca ham olarak denenir.
  bad.push(['ham virüs deneme imzası', Buffer.from(`%PDF-1.4\n${['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!'].join('')}\n%%EOF`)]);
  for (const [name, data] of bad.filter(([n]) => n !== 'virüs deneme imzası')) {
    const r = await u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', { data, name: 'belge.pdf' }, form());
    assert.equal(r.body?.error.code, 'file_rejected', name);
  }
  assert.equal((await u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', { data: Buffer.alloc(10 * 1024 * 1024 + 1, 'a'), name: 'b.pdf' }, form())).status, 413);
  assert.equal((await u.client.upload('POST', `/api/events/${e}/my-application`, 'transcript', null, form())).status, 400);
  assert.equal((await t.db.selectFrom('files').select('id').where('owner_id', '=', u.id).execute()).length, 0);
});

test('KT-21 GitHub kesintisinde sistem çalışır; adayın adresine istek gitmez', async () => {
  const e = await openEvent();
  await t.db.insertInto('application_fields').values({ event_id: e, key: 'github_url', label: 'GitHub', field_type: 'url' }).execute();
  const org = await organizer(e);
  const ask = async (url: string) => (await org.client.get(`/api/events/${e}/applications/${(await apply(e, { answers: { github_url: url } })).applicationId}/github`));
  const ok = await ask('https://github.com/ornekkisi');
  assert.equal(ok.body.state, 'ok');
  assert.equal(ok.body.recent[0].url, 'https://github.com/ornekkisi/oyun', 'bağlantı dış veriden alınmaz');
  assert.equal((await ask('https://github.com/yokki')).body.state, 'not_found');
  githubMode = 'down';
  const down = await ask('https://github.com/baskakisi');
  assert.deepEqual([down.status, down.body.state], [200, 'unavailable']);
  githubMode = 'ok'; githubHits = [];
  for (const url of ['http://169.254.169.254/latest', 'https://github.com.kotu.example/x', 'https://kotu.example/github.com/x']) assert.equal((await ask(url)).body.state, 'invalid');
  assert.deepEqual(githubHits, []);
});

test('başvuru kuralları: süre, taslak, üniversite e-postası, bölüm ve dinamik alanlar', async () => {
  const send = async (e: string, body: unknown, u?: Awaited<ReturnType<typeof student>>) => (u ?? await student()).client.upload('POST', `/api/events/${e}/my-application`, 'transcript', pdf, body);
  assert.equal((await send(await openEvent({ application_ends_at: ago(1) }), form())).body.error.code, 'applications_closed');
  assert.equal((await send(await openEvent({ application_starts_at: ahead(1) }), form())).body.error.code, 'applications_closed');
  assert.equal((await send(await openEvent({ status: 'draft' }), form())).status, 404);
  const e = await openEvent();
  assert.equal((await send(e, form(), await t.user())).body.error.code, 'not_student');
  assert.ok((await send(e, form({ departmentId: otherDepartment }))).body.error.fields.departmentId);
  assert.ok((await send(e, form({ gpa: '4,5' }))).body.error.fields.gpa);
  await t.db.insertInto('application_fields').values([
    { event_id: e, key: 'motivation', label: 'Neden?', field_type: 'textarea', is_required: true }, { event_id: e, key: 'tisort', label: 'Beden', field_type: 'select', options: JSON.stringify(['S', 'M']), is_required: true },
    { event_id: e, key: 'kapali', label: 'Kapalı', field_type: 'text', is_required: true, is_enabled: false },
  ]).execute();
  const r = await send(e, form({ answers: { tisort: 'XXL' } }));
  assert.deepEqual(Object.keys(r.body.error.fields).sort(), ['answers.motivation', 'answers.tisort']);
  const a = await apply(e, { answers: { motivation: 'İstek', tisort: 'M', uydurma: 'x', status: 'accepted' } });
  const row = await t.db.selectFrom('applications').selectAll().where('id', '=', a.applicationId).executeTakeFirstOrThrow();
  assert.deepEqual([row.extra, row.motivation, row.status], [{ tisort: 'M' }, 'İstek', 'submitted']);
});

test('süre içinde güncelleme: yeni transkript eskisini siler ve öğrenci onayını düşürür; süre bitince kapanır', async () => {
  const e = await openEvent();
  const a = await apply(e);
  await verify(e);
  const url = `/api/events/${e}/my-application`;
  const mine = () => t.db.selectFrom('applications').selectAll().where('id', '=', a.applicationId).executeTakeFirstOrThrow();
  const before = await mine();
  assert.equal((await a.client.upload('PUT', url, 'transcript', null, form({ studentNo: before.student_no, fullName: 'Yeni İsim' }))).status, 204);
  assert.ok((await mine()).student_verified_at, 'belge değişmediyse onay kalır');
  const next = samplePdf(['Yeni']);
  assert.equal((await a.client.upload('PUT', url, 'transcript', { data: next, name: 'yeni.pdf' }, form({ studentNo: before.student_no }))).status, 204);
  assert.equal((await mine()).student_verified_at, null);
  assert.deepEqual(Buffer.from(await (await a.client.raw(`${url}/transcript`)).arrayBuffer()), next);
  assert.ok((await t.db.selectFrom('files').select('deleted_at').where('id', '=', before.transcript_file_id).executeTakeFirstOrThrow()).deleted_at);
  await t.db.updateTable('events').set({ application_ends_at: ago(1) }).where('id', '=', e).execute();
  assert.equal((await a.client.upload('PUT', url, 'transcript', null, form())).body.error.code, 'applications_closed');
});

test('organizatör puanları bağımsızdır, özel not yazana özeldir', async () => {
  const e = await openEvent();
  const c = await criterion(e);
  const a = await apply(e), x = await organizer(e), y = await organizer(e);
  const url = `/api/events/${e}/applications/${a.applicationId}`;
  assert.equal((await x.client.send('PUT', `${url}/review`, { scores: { [c]: 11 } })).status, 400, 'aralık dışı puan');
  assert.equal((await x.client.send('PUT', `${url}/review`, { scores: {} })).status, 400, 'eksik puan');
  assert.equal((await x.client.send('PUT', `${url}/review`, { scores: { [c]: 8 }, privateNote: 'gizli düşünce' })).status, 204);
  const before = await y.client.get(url);
  assert.deepEqual([before.body.reviews.length, before.body.hiddenReviews], [0, 1]);
  await y.client.send('PUT', `${url}/review`, { scores: { [c]: 4 }, privateNote: '' });
  const after = await y.client.get(url);
  assert.deepEqual(after.body.reviews.map((r: any) => r.total).sort((m: number, n: number) => m - n), [40, 80]);
  assert.doesNotMatch(JSON.stringify(after.body), /gizli düşünce/);
  await assert.rejects(t.db.updateTable('application_scores').set({ score: 99 }).where('criterion_id', '=', c).execute(), /araligi/);
  assert.equal((await x.client.send('PUT', `/api/events/${e}/criteria/application`, { criteria: [{ name: 'Yeni', minScore: 0, maxScore: 10, weight: 100 }] })).body.error.code, 'criteria_in_use');
});

test('hatalı ağırlıklar reddedilir', async () => {
  const e = await openEvent();
  const org = await organizer(e);
  const save = (...w: number[]) => org.client.send('PUT', `/api/events/${e}/criteria/application`, { criteria: w.map((weight, i) => ({ name: `Kriter ${i}`, minScore: 0, maxScore: 10, weight })) });
  assert.equal((await save(50, 40)).status, 400);
  assert.equal((await save(120, -20)).status, 400);
  assert.equal((await save(33.33, 33.33, 33.34)).status, 204);
});

test('puan sırasına göre asil ve yedek seçilir; liste değiştiyse uygulanmaz', async () => {
  const e = await openEvent({ settings: JSON.stringify({ visibility: { people: true, quota: true, schedule: true }, selection: { classYearBonus: { 2: 5 }, previousRejectionBonus: 0, waitlist: { programmer: 1, designer: 0 }, autoInviteWaitlist: true, responseHours: 48 } }) });
  const c = await criterion(e);
  const org = await organizer(e);
  const people = [await apply(e, { classYear: 1 }), await apply(e, { classYear: 2 }), await apply(e), await apply(e), await apply(e)];
  const score = (i: number, s: number) => org.client.send('PUT', `/api/events/${e}/applications/${people[i].applicationId}/review`, { scores: { [c]: s } });
  await score(0, 8); await score(1, 7.8); await score(2, 5); await score(3, 9);
  await t.db.updateTable('applications').set({ student_verified_at: new Date() }).where('id', 'in', [0, 1, 2, 4].map((i) => people[i].applicationId)).execute();
  const preview = async () => (await org.client.get(`/api/events/${e}/selection`)).body;
  let p = await preview();
  const list = p.categories.find((x: any) => x.category === 'programmer').ranked;
  assert.deepEqual(list.map((r: any) => [r.id, r.final, r.proposed]), [[people[1].applicationId, 83, 'accepted'], [people[0].applicationId, 80, 'waitlisted'], [people[2].applicationId, 50, 'rejected']], '2. sınıf önceliği sırayı değiştirir');
  assert.deepEqual(p.blocked.map((b: any) => b.reason).sort(), ['Henüz puanlanmadı', 'Öğrenci durumu onaylanmadı']);
  assert.equal((await org.client.post(`/api/events/${e}/selection`, { token: p.token })).body.error.code, 'applications_open');
  await t.db.updateTable('events').set({ application_ends_at: ago(1) }).where('id', '=', e).execute();
  await score(2, 10);
  assert.equal((await org.client.post(`/api/events/${e}/selection`, { token: p.token })).body.error.code, 'stale');
  await score(2, 5);
  p = await preview();
  const both = await Promise.all([1, 2].map(() => org.client.post(`/api/events/${e}/selection`, { token: p.token })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], 'iki kez uygulanamaz');
  assert.deepEqual(await Promise.all([1, 0, 2, 3, 4].map((i) => status(people[i].applicationId))), ['accepted', 'waitlisted', 'rejected', 'submitted', 'submitted']);

  // Davet reddedilince yedek kendiliğinden çağrılır, onaylayınca katılımcı olur.
  assert.equal((await people[0].client.post(`/api/events/${e}/my-invitation`, { accept: true })).status, 404, 'daveti olmayan onaylayamaz');
  assert.equal((await people[1].client.post(`/api/events/${e}/my-invitation`, { accept: false })).status, 204);
  assert.equal(await status(people[0].applicationId), 'accepted');
  assert.equal((await people[0].client.post(`/api/events/${e}/my-invitation`, { accept: true })).status, 204);
  assert.ok((await people[0].client.get('/api/auth/me')).body.user.roles.some((r: any) => r.role === 'participant' && r.eventId === e));
  assert.equal((await people[0].client.post(`/api/events/${e}/my-invitation`, { accept: true })).status, 404, 'davet ikinci kez kullanılamaz');
});

test('süresi dolan davet kapanır, onaylanamaz ve yerine yedek çağrılır', async () => {
  const e = await openEvent();
  const a = await apply(e), b = await apply(e), org = await organizer(e);
  await verify(e);
  await org.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept);
  await org.client.post(`/api/events/${e}/applications/${b.applicationId}/decision`, { status: 'waitlisted', reason: 'Yedek adayı' });
  await t.db.updateTable('invitations').set({ respond_by: ago(0.01) }).where('application_id', '=', a.applicationId).execute();
  assert.equal((await a.client.post(`/api/events/${e}/my-invitation`, { accept: true })).body.error.code, 'invitation_expired');
  await Promise.all([t.expireInvitations(), t.expireInvitations()]);
  assert.deepEqual([await status(a.applicationId), await status(b.applicationId)], ['withdrawn', 'accepted']);
  assert.equal((await t.db.selectFrom('selection_decisions').select('id').where('application_id', '=', b.applicationId).where('to_status', '=', 'accepted').execute()).length, 1);
});

test('manuel karar gerekçe ve öğrenci onayı ister; kabul geri alınınca katılımcı yetkisi düşer', async () => {
  const e = await openEvent();
  const a = await apply(e), org = await organizer(e);
  const url = `/api/events/${e}/applications/${a.applicationId}`;
  assert.equal((await org.client.post(`${url}/decision`, { status: 'accepted', reason: '' })).status, 400);
  assert.equal((await org.client.post(`${url}/decision`, accept)).body.error.code, 'not_verified');
  await org.client.send('PUT', `${url}/verification`, { verified: true });
  await org.client.post(`${url}/decision`, accept);
  await a.client.post(`/api/events/${e}/my-invitation`, { accept: true });
  assert.equal((await org.client.send('PATCH', `/api/events/${e}`, { name: 'Ad Soyad', year: 2027, tagline: '', description: 'a', location: 'b', contactEmail: 'a@example.com', contactPhone: '', rules: 'c', applicationStartsAt: ago(5).toISOString(), applicationEndsAt: ahead(5).toISOString(), confirmationDeadline: null, trainingStartsAt: ahead(10).toISOString(), trainingEndsAt: ahead(11).toISOString(), jamStartsAt: ahead(12).toISOString(), jamEndsAt: ahead(13).toISOString(), resultsAt: ahead(14).toISOString(), programmerQuota: 0, designerQuota: 1, version: 1 })).status, 400, 'kontenjan kabul sayısının altına inemez');
  await org.client.post(`${url}/decision`, { status: 'rejected', reason: 'Kayıt dondurdu' });
  assert.ok(!(await a.client.get('/api/auth/me')).body.user.roles.some((r: any) => r.role === 'participant'));
  const d = (await org.client.get(url)).body;
  assert.deepEqual([d.invitation, d.decisions[0].reason], ['cancelled', 'Kayıt dondurdu']);
});

test('aday geri çekilirken verilen karar tutarsız kayıt bırakmaz', async () => {
  for (let i = 0; i < 5; i++) {
    const e = await openEvent();
    const a = await apply(e), org = await organizer(e);
    await verify(e);
    const [w, d] = await Promise.all([a.client.send('DELETE', `/api/events/${e}/my-application`), org.client.post(`/api/events/${e}/applications/${a.applicationId}/decision`, accept)]);
    assert.deepEqual([w.status, d.status].sort(), [204, 409]);
    const open = await t.db.selectFrom('invitations').select('id').where('application_id', '=', a.applicationId).execute();
    assert.equal(open.length, (await status(a.applicationId)) === 'accepted' ? 1 : 0);
  }
});

test('CSV: formül etkisizleştirilir, aktarım etkinlikle sınırlıdır', async () => {
  assert.equal(toCsv([['=HYPERLINK("x")', 'a;b', 'düz']]), '\uFEFF"\'=HYPERLINK(""x"")";"a;b";düz\r\n');
  const e = await openEvent();
  await apply(e, { fullName: '=1+1 Kişi' });
  const org = await organizer(e);
  const csv = await (await org.client.raw(`/api/events/${e}/applications-export`)).text();
  assert.match(csv, /'=1\+1 Kişi/);
  assert.equal(csv.trim().split('\r\n').length, 2);
});

test('KT-20 kopyalanan etkinliğin görseli değişince eski etkinliğin görseli kalır', async () => {
  const admin = await t.user({ roles: [['system_admin', null]] });
  const src = await t.event();
  const png = async (c: string) => ({ data: await sharp({ create: { width: 900, height: 300, channels: 3, background: c } }).withExif({ IFD0: { Copyright: 'gizli-konum' } }).png().toBuffer(), name: 'a.png', type: 'image/png' });
  const logo = async (e: string) => (await admin.client.get(`/api/events/${e}`)).body.theme.logoUrl;
  const set = async (e: string, f: Awaited<ReturnType<typeof png>>) => admin.client.upload('POST', `/api/events/${e}/images/logo`, 'image', f);
  assert.equal((await set(src, await png('red'))).status, 204);
  const old = await logo(src);
  const { id } = (await admin.client.post('/api/events', { name: 'Görsel Kopyası', year: 2030, copyFromId: src })).body;
  assert.equal(await logo(id), old);
  assert.equal((await set(id, await png('blue'))).status, 204);
  assert.notEqual(await logo(id), old);
  const res = await t.client().raw(old);
  assert.equal(res.status, 200, 'eski görsel yayında kalır');
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal((await sharp(bytes).metadata()).width, 512);
  assert.ok(!bytes.includes('gizli-konum'), 'üst veri silinir');
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'GIF89a', 'x']) assert.equal((await set(id, { data: Buffer.from(bad), name: 'a.png', type: 'image/png' })).body.error.code, 'file_rejected');
  await admin.client.send('DELETE', `/api/events/${src}/images/logo`);
  assert.equal((await t.client().raw(old)).status, 404, 'kimse kullanmayınca silinir');
});

test('görünürlük kapalıysa bilgi yanıtta hiç yer almaz; okunmayan tema reddedilir', async () => {
  const e = await openEvent();
  const org = await organizer(e);
  const { settings, slug, theme } = (await org.client.get(`/api/events/${e}`)).body;
  assert.equal((await org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, visibility: { people: false, quota: false, schedule: false } })).status, 204);
  const pub = (await t.client().get(`/api/public/events/${slug}`)).body;
  assert.deepEqual([pub.people, pub.programmerQuota, pub.theme.layout.includes('schedule')], [[], null, false]);
  assert.equal('settings' in pub, false);
  const save = (o: object) => org.client.send('PUT', `/api/events/${e}/theme`, { ...theme, ...o });
  assert.equal((await save({ colorText: '#dddddd' })).status, 400);
  assert.equal((await save({ colorPrimary: 'red;}' })).status, 400);
  assert.equal((await save({ layout: ['about'] })).status, 204);
});
