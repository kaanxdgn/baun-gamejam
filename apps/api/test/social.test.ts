import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { startApp, type TestApp, unique } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());

const H = 3600_000;
const inHours = (h: number) => new Date(Date.now() + h * H).toISOString();
const photo = (color = '#884422') => sharp({ create: { width: 900, height: 600, channels: 3, background: color } }).withMetadata({ exif: { IFD0: { Copyright: 'gizli-konum' } } }).jpeg().toBuffer();
const box = (type: string, body: Buffer) => { const b = Buffer.alloc(8); b.writeUInt32BE(body.length + 8, 0); b.write(type, 4, 'latin1'); return Buffer.concat([b, body]); };
const video = () => Buffer.concat([box('ftyp', Buffer.from('isom0000isom')), box('moov', Buffer.concat([box('mvhd', Buffer.alloc(40)), box('udta', Buffer.from('+39.65+27.88/iPhone'))])), box('mdat', Buffer.alloc(300, 7))]);
const media = (o: object = {}) => ({ caption: 'Deneme', albumId: null, isPublic: false, users: [], teams: [], ...o });
const slugOf = async (id: string) => (await t.db.selectFrom('events').select('slug').where('id', '=', id).executeTakeFirstOrThrow()).slug;
async function setup(o: Record<string, unknown> = {}) {
  const id = await t.event({ status: 'published', ...o });
  const [org, member, other, outsider] = await Promise.all([t.user({ roles: [['organizer', id]] }), t.user({ roles: [['participant', id]] }), t.user({ roles: [['participant', id]] }), t.user()]);
  return { id, slug: await slugOf(id), org, member, other, outsider };
}
const share = async (e: Awaited<ReturnType<typeof setup>>, o: object = {}, who = e.member) => {
  const r = await who.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data: await photo(), name: 'foto.jpg', type: 'image/jpeg' }, media(o));
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.id as string;
};

test('duyuru yalnızca hedef role, zamanı gelince ve bir kez dağıtılır', async () => {
  const e = await setup();
  const jury = await t.user({ roles: [['jury', e.id]] });
  const url = `/api/events/${e.id}/announcements`;
  const body = { title: 'Salon değişti', body: 'Atölye bugün B blokta.', audience: ['participant'], isPublic: false, sendEmail: true, publishAt: inHours(5) };
  assert.equal((await e.member.client.post(url, body)).status, 403);
  assert.equal((await e.org.client.post(url, { ...body, audience: [] })).body.error.fields.audience, 'En az bir rol seç veya etkinlik sayfasında yayınla');
  assert.equal((await e.org.client.post(url, body)).status, 204);
  await t.publish();
  assert.equal((await e.member.client.get(url)).body.length, 0);
  assert.equal((await e.member.client.get('/api/notifications/unread')).body.count, 0);

  const [{ id }] = (await e.org.client.get(url)).body;
  assert.equal((await e.org.client.send('PUT', `${url}/${id}`, { ...body, publishAt: '' })).status, 204);
  await Promise.all([t.publish(), t.publish()]);
  for (const p of [e.member, e.other]) {
    const n = (await p.client.get('/api/notifications')).body;
    assert.deepEqual([n.total, n.unread, n.items[0].title], [1, 1, 'Salon değişti']);
  }
  for (const p of [jury, e.outsider]) assert.equal((await p.client.get('/api/notifications')).body.total, 0);
  assert.equal((await jury.client.get(url)).body.length, 0);
  await t.sendMail();
  assert.equal(t.mails.filter((m) => m.subject === 'Test Etkinliği: Salon değişti').length, 2);
  assert.equal((await e.org.client.send('PUT', `${url}/${id}`, body)).body.error.code, 'published');

  // Okunma durumu kişiye özeldir.
  const other = (await e.other.client.get('/api/notifications')).body.items[0].id;
  assert.equal((await e.member.client.post('/api/notifications/read', { ids: [other] })).status, 204);
  assert.equal((await e.other.client.get('/api/notifications/unread')).body.count, 1);
  assert.equal((await e.member.client.post('/api/notifications/read')).status, 204);
  assert.equal((await e.member.client.get('/api/notifications/unread')).body.count, 0);
});

test('herkese açık duyuru etkinlik sayfasında görünür', async () => {
  const e = await setup();
  await e.org.client.post(`/api/events/${e.id}/announcements`, { title: 'Kapılar açıldı', body: 'Herkesi bekleriz.', audience: [], isPublic: true, sendEmail: false, publishAt: '' });
  await e.org.client.post(`/api/events/${e.id}/announcements`, { title: 'İç duyuru', body: 'Yalnızca katılımcılar.', audience: ['participant'], isPublic: false, sendEmail: false, publishAt: '' });
  await t.publish();
  assert.deepEqual((await t.client().get(`/api/public/events/${e.slug}`)).body.record.announcements.map((a: { title: string }) => a.title), ['Kapılar açıldı']);
});

test('hatırlatmalar zamanında ve bir kez gider, 0 kapatır', async () => {
  const e = await setup({ application_starts_at: inHours(-50), application_ends_at: inHours(20) });
  const instructor = await t.user({ roles: [['instructor', e.id]] });
  const add = async (title: string, h: number) => {
    const { id } = await t.db.insertInto('trainings').values({ event_id: e.id, title, location: 'Lab 1', starts_at: inHours(h), ends_at: inHours(h + 2) }).returning('id').executeTakeFirstOrThrow();
    await t.db.insertInto('training_staff').values({ training_id: id, user_id: instructor.id, role: 'instructor' }).execute();
    return id;
  };
  const id = await add('Yakın eğitim', 10);
  await add('Uzak eğitim', 60);
  await t.remind(); await t.remind();
  const titles = async (u: { client: { get(p: string): Promise<{ body: any }> } }) => (await u.client.get('/api/notifications')).body.items.map((n: { title: string }) => n.title).filter((x: string) => x !== 'Test Etkinliği başvuruları kapanıyor').sort();
  assert.deepEqual(await titles(e.member), ['Yaklaşan eğitim: Yakın eğitim']);
  assert.deepEqual(await titles(instructor), ['Yaklaşan eğitim: Yakın eğitim']);
  assert.equal((await e.outsider.client.get('/api/notifications')).body.items.filter((n: { kind: string }) => n.kind === 'reminder_application').length, 1);
  assert.equal((await instructor.client.get('/api/notifications')).body.items.filter((n: { kind: string }) => n.kind === 'reminder_application').length, 0);
  // Saat değişirse yeni hatırlatma gider.
  await t.db.updateTable('trainings').set({ starts_at: inHours(12), ends_at: inHours(14) }).where('id', '=', id).execute();
  await t.remind();
  assert.equal((await titles(e.member)).length, 2);
  const off = await setup();
  await t.db.insertInto('trainings').values({ event_id: off.id, title: 'Kapalı', starts_at: inHours(3), ends_at: inHours(4) }).execute();
  const m = (await off.org.client.get(`/api/events/${off.id}`)).body;
  assert.equal((await off.org.client.send('PUT', `/api/events/${off.id}/settings`, { ...m.settings, reminders: { ...m.settings.reminders, training: 0 } })).status, 204);
  await t.remind();
  assert.deepEqual(await titles(off.member), []);
});

test('oyun teslimi ve jüri hatırlatmaları eksik olana gider', async () => {
  const e = await setup({ jam_starts_at: inHours(-10), jam_ends_at: inHours(4), results_at: inHours(20) });
  const jury = await t.user({ roles: [['jury', e.id]] });
  const team = await t.db.insertInto('teams').values({ event_id: e.id, name: 'Kuzey' }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('team_members').values({ team_id: team.id, event_id: e.id, user_id: e.member.id, category: 'programmer' }).execute();
  await t.remind();
  const n = (await e.member.client.get('/api/notifications')).body.items.filter((x: { kind: string }) => x.kind !== 'reminder_application');
  assert.equal(n.length, 1);
  assert.match(n[0].body, /Henüz sürüm teslim etmediniz/);
  assert.equal((await jury.client.get('/api/notifications')).body.total, 0);
  const g = await t.db.insertInto('games').values({ event_id: e.id, team_id: team.id, slug: 'x', name: 'X', description: 'Açıklama' }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('game_submissions').values({ game_id: g.id, version_no: 1, submitted_by: e.member.id, download_url: 'https://example.com/x.zip' }).execute();
  await t.remind();
  assert.equal((await jury.client.get('/api/notifications')).body.items[0].title, '1 oyun değerlendirmeni bekliyor');
});

test('e-posta şablonu etkinliğe özel değişir, geçersiz alan reddedilir', async () => {
  const e = await setup();
  const url = `/api/events/${e.id}/email-templates`;
  const list = (await e.org.client.get(url)).body as { key: string }[];
  assert.ok(list.some((x) => x.key === 'team_assigned') && !list.some((x) => x.key === 'password_reset'));
  assert.equal((await e.org.client.send('PUT', `${url}/password_reset`, { subject: 'Ele geçir', body: 'Bağlantı: {{baglanti}}' })).status, 404);
  assert.equal((await e.org.client.send('PUT', `${url}/constructor`, { subject: 'Deneme', body: 'Deneme metni' })).status, 404);
  assert.equal((await e.org.client.send('PUT', `${url}/announcement`, { subject: '{{baslik}}', body: 'Merhaba {{sifre}} {{metin}}' })).body.error.fields.body, '{{sifre}} bu e-postada kullanılamaz');
  assert.equal((await e.org.client.send('PUT', `${url}/announcement`, { subject: 'ÖZEL {{baslik}}', body: 'Selam {{ad}}: {{metin}}' })).status, 204);
  await e.org.client.post(`/api/events/${e.id}/announcements`, { title: 'Şablonlu', body: 'İçerik burada.', audience: ['participant'], isPublic: false, sendEmail: true, publishAt: '' });
  await t.publish(); await t.sendMail();
  assert.equal(t.mails.find((m) => m.to === e.member.email && m.subject === 'ÖZEL Şablonlu')?.text, 'Selam Test Kişisi: İçerik burada.');
  const admin = await t.user({ roles: [['system_admin', null]] });
  assert.equal((await admin.client.send('PUT', '/api/admin/email-templates/password_reset', { subject: 'Sıfırla', body: 'Bağlantı yok burada.' })).body.error.fields.body, 'Metinde {{baglanti}} bulunmalı');
  assert.equal((await e.org.client.send('DELETE', `${url}/announcement`)).status, 204);
});

test('paylaşımın dosyası da görünürlük kuralına uyar', async () => {
  const e = await setup();
  const closed = await share(e), open = await share(e, { isPublic: true });
  const file = (id: string) => `/api/public/media/${id}/file`;
  assert.equal((await t.client().raw(file(closed))).status, 404);
  assert.equal((await e.outsider.client.raw(file(closed))).status, 404);
  const mine = await e.other.client.raw(file(closed));
  assert.equal(mine.status, 200);
  assert.match(mine.headers.get('cache-control')!, /private/);
  const bytes = Buffer.from(await mine.arrayBuffer());
  assert.equal((await sharp(bytes).metadata()).format, 'webp');
  assert.ok(!bytes.includes('gizli-konum'));
  assert.equal((await t.client().raw(file(open))).status, 200);
  assert.deepEqual((await t.client().get(`/api/public/events/${e.slug}/media`)).body.items.map((p: { id: string }) => p.id), [open]);
  assert.equal((await e.member.client.get(`/api/public/events/${e.slug}/media`)).body.total, 2);
  // Başka etkinliğin üyesi, kendi etkinliğinin adresinden buradaki paylaşıma dokunamaz.
  const x = await setup();
  assert.equal((await x.member.client.send('PUT', `/api/events/${x.id}/media/${open}/like`)).status, 404);
  assert.equal((await x.org.client.post(`/api/events/${x.id}/media/${open}/moderate`, { action: 'hide', reason: 'deneme gerekçesi' })).status, 404);
  assert.equal((await e.other.client.send('DELETE', `/api/events/${e.id}/media/${open}`)).status, 403);
  assert.equal((await e.other.client.send('PUT', `/api/events/${e.id}/media/${open}`, media({ caption: 'ele geçti' }))).status, 403);
  assert.equal((await e.member.client.send('DELETE', `/api/events/${e.id}/media/${open}`)).status, 204);
  assert.equal((await t.client().raw(file(open))).status, 404);
});

test('videodaki konum bilgisi silinir, aralık isteği çalışır, sahte dosya reddedilir', async () => {
  const e = await setup();
  const up = (data: Buffer, name: string, type: string) => e.member.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data, name, type }, media());
  const r = await up(video(), 'video.mp4', 'video/mp4');
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const url = `${t.base}/api/public/media/${r.body.id}/file`;
  const all = Buffer.from(await (await fetch(url, { headers: { cookie: e.member.client.cookie } })).arrayBuffer());
  assert.equal(all.length, video().length);
  assert.ok(!all.includes('+39.65') && !all.includes('udta'));
  const part = await fetch(url, { headers: { cookie: e.member.client.cookie, range: 'bytes=0-15' } });
  assert.deepEqual([part.status, (await part.arrayBuffer()).byteLength, part.headers.get('content-type')], [206, 16, 'video/mp4']);
  for (const [data, name] of [[Buffer.from('<script>alert(1)</script>'), 'x.jpg'], [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.svg'], [video().subarray(0, 60), 'x.mp4'], [Buffer.from('MZ\x90\x00aaaaaaaaaaaaaaaaaaaaaa'), 'x.mp4']] as const) assert.equal((await up(data, name, 'image/jpeg')).body.error.code, 'file_rejected', name);
});

test('beğeni tekildir, yorum ve etiket yalnızca üyelere açıktır', async () => {
  const e = await setup();
  const id = await share(e, { isPublic: true, users: [e.other.id] });
  const url = `/api/events/${e.id}/media/${id}`;
  await Promise.all(Array.from({ length: 5 }, () => e.other.client.send('PUT', `${url}/like`)));
  assert.equal((await e.other.client.post(`${url}/comments`, { body: '<b>güzel</b>' })).status, 204);
  assert.equal((await e.outsider.client.post(`${url}/comments`, { body: 'merhaba' })).status, 403);
  const seen = (await e.member.client.get(`/api/public/media/${id}`)).body;
  assert.deepEqual([seen.likes, seen.commentList.length, seen.people.length], [1, 1, 1]);
  const guest = (await t.client().get(`/api/public/media/${id}`)).body;
  assert.deepEqual([guest.likes, guest.commentList, guest.people], [1, [], []]);
  assert.match((await e.other.client.get('/api/notifications')).body.items[0].title, /etiketledi/);
  assert.equal((await e.other.client.send('DELETE', `${url}/my-tag`)).status, 204);
  assert.equal((await e.member.client.get(`/api/public/media/${id}`)).body.people.length, 0);
  assert.equal((await e.member.client.send('DELETE', `/api/events/${e.id}/media-comments/${seen.commentList[0].id}`)).status, 403);
  assert.equal((await e.org.client.send('DELETE', `/api/events/${e.id}/media-comments/${seen.commentList[0].id}`)).status, 204);
  assert.equal((await e.member.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data: await photo(), name: 'a.jpg' }, media({ users: [e.outsider.id] }))).body.error.fields.users, 'Yalnızca bu etkinliğin üyeleri ve takımları etiketlenebilir');
});

test('bildirilen paylaşım gizlenince herkes için kapanır', async () => {
  const e = await setup();
  const id = await share(e, { isPublic: true });
  assert.equal((await e.outsider.client.post(`/api/media/${id}/report`, { reason: 'Uygunsuz görüntü' })).status, 204);
  assert.equal((await e.outsider.client.post(`/api/media/${id}/report`, { reason: 'Uygunsuz görüntü' })).status, 409);
  assert.equal((await e.member.client.get(`/api/events/${e.id}/media-reports`)).status, 403);
  const [r] = (await e.org.client.get(`/api/events/${e.id}/media-reports`)).body;
  assert.equal(r.reports[0].reason, 'Uygunsuz görüntü');
  assert.equal((await e.org.client.post(`/api/events/${e.id}/media/${id}/moderate`, { action: 'hide', reason: '' })).status, 400);
  assert.equal((await e.org.client.post(`/api/events/${e.id}/media/${id}/moderate`, { action: 'hide', reason: 'Kurallara aykırı' })).status, 204);
  for (const c of [t.client(), e.member.client, e.outsider.client]) for (const p of ['', '/file', '/thumb']) assert.equal((await c.raw(`/api/public/media/${id}${p}`)).status, 404);
  assert.equal((await e.org.client.raw(`/api/public/media/${id}/file`)).status, 200);
  await e.org.client.post(`/api/events/${e.id}/media/${id}/moderate`, { action: 'restore' });
  assert.equal((await t.client().raw(`/api/public/media/${id}/file`)).status, 200);
});

test('herkese açık paylaşım organizatörle sınırlanabilir', async () => {
  const e = await setup();
  const m = (await e.org.client.get(`/api/events/${e.id}`)).body;
  await e.org.client.send('PUT', `/api/events/${e.id}/settings`, { ...m.settings, media: { uploads: true, publicPosts: 'organizers' } });
  const r = await e.member.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data: await photo(), name: 'a.jpg' }, media({ isPublic: true }));
  assert.ok(r.body.error.fields.isPublic);
  await e.org.client.send('PUT', `/api/events/${e.id}/settings`, { ...m.settings, media: { uploads: false, publicPosts: 'members' } });
  assert.equal((await e.member.client.upload('POST', `/api/events/${e.id}/media`, 'file', { data: await photo(), name: 'a.jpg' }, media())).body.error.code, 'uploads_closed');
});

/** Bitmiş, sonuçları kesinleşmiş etkinlik: biri yeterli, biri yetersiz devamla iki katılımcı. */
async function finished() {
  const e = await setup({ jam_starts_at: inHours(-90), jam_ends_at: inHours(-40), results_at: inHours(-1), results_finalized_at: inHours(-2) });
  const teacher = await t.user({ roles: [['instructor', e.id]] });
  const tr = await t.db.insertInto('trainings').values({ event_id: e.id, title: 'Unity', starts_at: inHours(-120), ends_at: inHours(-118) }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('training_staff').values({ training_id: tr.id, user_id: teacher.id, role: 'instructor' }).execute();
  const s = await t.db.insertInto('attendance_sessions').values({ training_id: tr.id, label: 'Giriş', starts_at: inHours(-120), late_after: inHours(-119.9), closes_at: inHours(-119), processed_at: new Date() }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('attendance_records').values([{ session_id: s.id, user_id: e.member.id, status: 'present', source: 'qr' }, { session_id: s.id, user_id: e.other.id, status: 'absent', source: 'system' }]).execute();
  const team = await t.db.insertInto('teams').values({ event_id: e.id, name: 'Kuzey' }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('team_members').values([e.member, e.other].map((u) => ({ team_id: team.id, event_id: e.id, user_id: u.id, category: 'programmer' as const }))).execute();
  const g = await t.db.insertInto('games').values({ event_id: e.id, team_id: team.id, slug: 'pusula', name: 'Pusula', description: 'Açıklama', published_at: new Date() }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('game_submissions').values({ game_id: g.id, version_no: 1, submitted_by: e.member.id, submitted_at: inHours(-50), download_url: 'https://example.com/x.zip' }).execute();
  await t.db.insertInto('awards').values({ event_id: e.id, name: 'Birincilik', kind: 'overall', place: 1, winner_game_id: g.id }).execute();
  return { ...e, teacher };
}

test('KT-22 belgeler koşula göre bir kez düzenlenir, iptal edilen belge geçersizdir', async () => {
  const e = await finished();
  await t.issueCertificates(); await t.issueCertificates();
  const url = `/api/events/${e.id}/certificates`;
  const list = (await e.org.client.get(url)).body;
  assert.deepEqual(list.items.map((c: { kind: string }) => c.kind).sort(), ['award', 'award', 'instructor', 'participant']);
  assert.match(list.candidates.find((c: { userId: string }) => c.userId === e.other.id).note, /devam %0, en az %70/);
  const mine = (await e.member.client.get('/api/my-certificates')).body.find((c: { kind: string }) => c.kind === 'participant');
  assert.match(mine.body, /2 saat katıldı.*Kuzey takımıyla/);
  const pdf = await e.member.client.raw(`/api/my-certificates/${mine.id}/pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  assert.equal((await e.other.client.raw(`/api/my-certificates/${mine.id}/pdf`)).status, 404);
  const check = () => t.client().get(`/api/public/certificates/${mine.serialNo.toLowerCase()}`);
  const ok = (await check()).body;
  assert.deepEqual([ok.valid, ok.holderName], [true, 'Test Kişisi']);
  assert.ok(!JSON.stringify(ok).includes(e.member.email));

  assert.equal((await e.org.client.post(`${url}/${mine.id}/revoke`, { reason: 'x' })).status, 400);
  assert.equal((await e.org.client.post(`${url}/${mine.id}/revoke`, { reason: 'Yanlış kişiye düzenlendi' })).status, 204);
  const after = (await check()).body;
  assert.equal(after.valid, false);
  assert.ok(after.revokedAt && !JSON.stringify(after).includes('Yanlış kişiye'));
  assert.equal((await e.member.client.raw(`/api/my-certificates/${mine.id}/pdf`)).status, 410);
  assert.equal((await e.org.client.raw(`${url}/${mine.id}/pdf`)).status, 410);
  assert.ok((await e.member.client.get('/api/my-certificates')).body.some((c: { id: string; revokedAt: string }) => c.id === mine.id && c.revokedAt));
  // Toplu düzenleme iptali geri almaz; tek tek ve gerekçeyle yeniden düzenlenebilir, eski numara geçersiz kalır.
  assert.equal((await e.org.client.post(url, { kind: 'participant' })).body.count, 0);
  assert.equal((await e.org.client.post(`${url}/one`, { kind: 'participant', userId: e.member.id, reason: 'Adı düzeltildi' })).status, 204);
  assert.equal((await e.org.client.post(`${url}/one`, { kind: 'participant', userId: e.member.id, reason: 'Adı düzeltildi' })).status, 409);
  assert.equal((await check()).body.valid, false);
  await assert.rejects(t.db.updateTable('certificates').set({ holder_name: 'Başkası' }).where('user_id', '=', e.member.id).execute(), /degistirilemez/);
  assert.equal((await t.client().get('/api/public/certificates/BAUN-2026-YOK')).status, 404);
});

test('eş zamanlı toplu düzenleme çift belge üretmez; sonuçlar kesinleşmeden düzenlenmez', async () => {
  const e = await finished();
  const url = `/api/events/${e.id}/certificates`;
  await Promise.all(Array.from({ length: 4 }, () => e.org.client.post(url, { kind: 'award' })));
  assert.equal((await e.org.client.get(url)).body.items.length, 2);
  const early = await setup({ results_at: inHours(5) });
  assert.equal((await early.org.client.post(`/api/events/${early.id}/certificates`, { kind: 'participant' })).body.error.code, 'not_ready');
  const put = (b: object) => e.org.client.send('PUT', `/api/events/${e.id}/certificate-templates/participant`, { title: 'Katılım', body: '{{ad}} katıldı, tebrikler.', auto: false, minAttendance: 0, requireSubmission: false, signName: '', signTitle: '', ...b });
  assert.equal((await put({ body: '{{telefon}} katıldı, tebrikler.' })).body.error.fields.body, '{{telefon}} bu belgede kullanılamaz');
  assert.equal((await put({})).status, 204);
  assert.equal((await e.org.client.post(url, { kind: 'participant' })).body.count, 2);
});

test('bütçe eğitmen maliyetini içerir, sponsor tutarı dışarı sızmaz', async () => {
  const e = await setup();
  const teacher = await t.user({ roles: [['instructor', e.id]] });
  const tr = await t.db.insertInto('trainings').values({ event_id: e.id, title: 'Unity', starts_at: inHours(-5), ends_at: inHours(-3) }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('fee_rates').values({ event_id: e.id, user_id: teacher.id, role: 'instructor', hourly_rate_kurus: 50000 }).execute();
  await t.db.insertInto('earnings').values({ training_id: tr.id, user_id: teacher.id, role: 'instructor', planned_minutes: 120 }).execute();
  const api = (m: string, p: string, b?: unknown) => e.org.client.send(m, `/api/events/${e.id}/${p}`, b);
  const sponsor = (await api('POST', 'sponsors', { name: 'Örnek AŞ', website: 'https://example.com', tier: 'Ana', cash: '12345,50', inKind: 'Beş tablet' })).body.id;
  assert.equal((await api('POST', 'sponsors', { name: 'X AŞ', website: 'javascript:alert(1)', tier: '', cash: 0, inKind: '' })).status, 400);
  await api('POST', 'budget-categories', { name: 'Yemek', planned: '1000' });
  const cat = (await api('GET', 'budget')).body.categories[0].id;
  const entry = { direction: 'expense', categoryId: cat, sponsorId: '', amount: '250,25', description: 'Öğle yemeği', occurredOn: '2027-01-05' };
  assert.equal((await api('POST', 'budget-entries', entry)).status, 204);
  assert.equal((await api('POST', 'budget-entries', { ...entry, sponsorId: sponsor })).status, 400);
  assert.equal((await api('POST', 'budget-entries', { ...entry, direction: 'income', categoryId: '', sponsorId: sponsor, amount: 5000 })).status, 204);
  let b = (await api('GET', 'budget')).body;
  assert.deepEqual([b.income, b.expense, b.balance, b.pledged, b.instructors.estimated, b.categories[0].spent], [5000, 250.25, 4749.75, 12345.5, 1000, 250.25]);
  assert.equal(b.entries.find((x: { direction: string }) => x.direction === 'expense').occurredOn, '2027-01-05');
  await t.db.updateTable('earnings').set({ status: 'approved', approved_minutes: 90, rate_kurus_snapshot: 50000, amount_kurus: 75000 }).where('training_id', '=', tr.id).execute();
  b = (await api('GET', 'budget')).body;
  assert.deepEqual([b.expense, b.instructors.approved, b.instructors.estimated], [1000.25, 750, 0]);
  assert.equal((await api('DELETE', `sponsors/${sponsor}`)).status, 409);
  assert.equal((await api('DELETE', `budget-categories/${cat}`)).status, 409);
  assert.equal((await e.member.client.get(`/api/events/${e.id}/budget`)).status, 403);
  const pub = (await t.client().get(`/api/public/events/${e.slug}`)).body;
  assert.deepEqual(pub.sponsors, [{ name: 'Örnek AŞ', website: 'https://example.com', tier: 'Ana', logoUrl: null }]);
  // Başka etkinliğin kategorisi kullanılamaz.
  const x = await setup();
  assert.ok((await x.org.client.post(`/api/events/${x.id}/budget-entries`, entry)).body.error.fields.categoryId);
});

test('ekipman aynı anda tek yerde olur, takım kendi alanını görür', async () => {
  const e = await setup();
  const team = await t.db.insertInto('teams').values({ event_id: e.id, name: 'Kuzey' }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('team_members').values({ team_id: team.id, event_id: e.id, user_id: e.member.id, category: 'designer' }).execute();
  const api = (m: string, p: string, b?: unknown) => e.org.client.send(m, `/api/events/${e.id}/resources${p}`, b);
  assert.equal((await api('POST', '/workspaces', { name: 'Lab 1', capacity: '', teamId: team.id })).status, 204);
  assert.ok((await api('POST', '/workspaces', { name: 'Lab 2', capacity: 5, teamId: team.id })).body.error.fields.teamId);
  assert.equal((await api('POST', '/equipment', { name: 'Tablet', serialNo: 'T-1', notes: '' })).status, 204);
  assert.ok((await api('POST', '/equipment', { name: 'Tablet', serialNo: 'T-1', notes: '' })).body.error.fields.serialNo);
  const id = (await api('GET', '')).body.equipment[0].id;
  const both = await Promise.all([1, 2, 3].map(() => api('POST', `/equipment/${id}/allocate`, { teamId: team.id, workspaceId: '' })));
  assert.deepEqual(both.map((r) => r.status).sort(), [204, 409, 409]);
  const space = (await e.member.client.get(`/api/events/${e.id}/teams/${team.id}`)).body;
  assert.deepEqual([space.workspace, space.equipment], ['Lab 1', ['Tablet (T-1)']]);
  assert.equal((await api('DELETE', `/equipment/${id}`)).status, 409);
  assert.equal((await api('POST', `/equipment/${id}/return`)).status, 204);
  assert.equal((await api('GET', '')).body.equipment[0].history.length, 1);
  assert.equal((await api('POST', '/catering', { servedAt: inHours(3), title: 'Pizza', headcount: 30, notes: '' })).status, 204);
  assert.equal((await e.member.client.get(`/api/events/${e.id}/jam`)).body.catering[0].title, 'Pizza');
  assert.ok((await api('POST', '/organizer-tasks', { title: 'Afiş', assigneeId: e.member.id, dueAt: '' })).body.error.fields.assigneeId);
  assert.equal((await api('POST', '/organizer-tasks', { title: 'Afiş', assigneeId: e.org.id, dueAt: inHours(-1) })).status, 204);
  assert.equal((await api('GET', '')).body.tasks[0].overdue, true);
});

test('arşiv oyuna ve temaya göre aranır, kişisel veri içermez, sonradan değişmez', async () => {
  const e = await finished();
  const word = unique('fener');
  await t.db.insertInto('jam_themes').values({ event_id: e.id, title: word, description: '', reveal_at: inHours(-90) }).execute();
  await t.db.updateTable('users').set({ phone: '0500 111 2233' }).where('id', '=', e.member.id).execute();
  await e.org.client.post(`/api/events/${e.id}/sponsors`, { name: 'Örnek AŞ', website: '', tier: '', cash: 98765, inKind: '' });
  assert.equal((await t.client().get(`/api/public/archive?q=${word}`)).body.items.length, 0);
  await t.db.updateTable('events').set({ status: 'archived', archived_at: new Date() }).where('id', '=', e.id).execute();
  const found = (await t.client().get(`/api/public/archive?q=${word}`)).body.items;
  assert.equal(found[0].slug, e.slug);
  assert.deepEqual((await t.client().get('/api/public/archive?q=pusula&year=2027')).body.items.find((x: { slug: string }) => x.slug === e.slug).matches, ['Pusula']);
  assert.equal((await t.client().get('/api/public/archive?q=%25')).body.items.length, 0);
  const page = (await t.client().get(`/api/public/events/${e.slug}`)).body, text = JSON.stringify(page);
  assert.equal(page.record.teams[0].game.name, 'Pusula');
  assert.ok(page.record.stats.length >= 4);
  for (const secret of [e.member.email, '0500 111 2233', '98765', 'student_no', 'gpa', 'percent']) assert.ok(!text.includes(secret), secret);
  assert.equal((await e.org.client.post(`/api/events/${e.id}/sponsors`, { name: 'Sonradan', website: '', tier: '', cash: 0, inKind: '' })).body.error.code, 'archived');
  await assert.rejects(t.db.updateTable('sponsors').set({ name: 'değişti' }).where('event_id', '=', e.id).execute(), /arsivlenmis/);
  // Belge arşivden sonra da düzenlenip iptal edilebilir.
  assert.equal((await e.org.client.post(`/api/events/${e.id}/certificates`, { kind: 'award' })).body.count, 2);
});

test('raporlar üç biçimde çıkar, formül hücresi çalışmaz, yıllar yetkiyle sınırlıdır', async () => {
  const e = await finished();
  await e.org.client.post(`/api/events/${e.id}/budget-entries`, { direction: 'expense', categoryId: '', sponsorId: '', amount: 10, description: '=HYPERLINK("http://kotu")', occurredOn: '2027-01-05' });
  const url = `/api/events/${e.id}/reports`;
  for (const g of ['applications', 'training', 'earnings', 'jam', 'results', 'budget']) {
    const r = await e.org.client.get(`${url}/${g}`);
    assert.equal(r.status, 200, g);
    assert.ok(r.body.every((x: { columns: unknown[]; rows: unknown[][] }) => x.rows.every((row) => row.length === x.columns.length)), g);
    for (const [f, head] of [['pdf', '%PDF-'], ['xlsx', 'PK'], ['csv', '\uFEFF']] as const) {
      const d = await e.org.client.raw(`${url}/${g}/${f}`);
      assert.ok(Buffer.from(await d.arrayBuffer()).toString('utf8').startsWith(head), `${g}.${f}`);
    }
  }
  assert.match(await (await e.org.client.raw(`${url}/budget/csv`)).text(), /"'=HYPERLINK/);
  const x = Buffer.from(await (await e.org.client.raw(`${url}/budget/xlsx`)).arrayBuffer()).toString('utf8');
  assert.ok(x.includes('=HYPERLINK(&quot;') && !x.includes('<f>'));
  assert.equal((await e.member.client.get(`${url}/budget`)).status, 403);
  assert.equal((await e.org.client.get('/api/reports/years')).body[0].rows.length, 1);
  assert.deepEqual((await e.member.client.get('/api/reports/years')).body, []);
  assert.equal((await e.org.client.get(`${url}/applications?classYear=9`)).status, 400);
});
