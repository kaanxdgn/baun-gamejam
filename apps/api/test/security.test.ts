import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { listRoutes } from '../src/tools/routes';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
before(async () => { t = await startApp(); });
after(() => t.close());
const h = (n: number) => new Date(Date.now() + n * 3600_000);

/** İçinde her türden kayıt olan etkinlik; dönüş, adres parametresi adı -> o etkinliğe ait gerçek kimlik. */
async function fullEvent() {
  const e = await t.event({ status: 'published', jam_starts_at: h(-5), jam_ends_at: h(5) });
  const [org, kid] = await Promise.all([t.user({ roles: [['organizer', e], ['jury', e], ['instructor', e]] }), t.user({ roles: [['participant', e]] })]);
  const one = async (table: string, v: Record<string, unknown>) => (await t.db.insertInto(table as 'teams').values(v as never).returning('id').executeTakeFirstOrThrow()).id;
  const file = await one('files', { owner_id: kid.id, event_id: e, purpose: 'transcript', original_name: 'a.pdf', storage_key: `${e}.pdf`, mime_type: 'application/pdf', size_bytes: 1, sha256: Buffer.from('x') });
  const f = await one('faculties', { name: `F${e}` }), d = await one('departments', { faculty_id: f, name: 'B' });
  const application = await one('applications', { event_id: e, user_id: kid.id, full_name: 'Aday', student_no: String(Date.now()), phone: '1', email: kid.email, faculty_id: f, department_id: d, class_year: 1, gpa: 3, category: 'programmer', transcript_file_id: file });
  const training = await one('trainings', { event_id: e, title: 'x', starts_at: h(-3), ends_at: h(-1) });
  const material = await one('training_materials', { training_id: training, kind: 'note', title: 'x', body: 'gizli', created_by: org.id });
  const question = await one('training_questions', { training_id: training, author_id: kid.id, body: 'x' });
  const session = await one('attendance_sessions', { training_id: training, label: 'x', starts_at: h(-3), late_after: h(-2), closes_at: h(1) });
  const earning = await one('earnings', { training_id: training, user_id: org.id, role: 'instructor', planned_minutes: 60 });
  const rate = await one('fee_rates', { event_id: e, user_id: org.id, role: 'instructor', hourly_rate_kurus: 100 });
  const team = await one('teams', { event_id: e, name: 'T' });
  const member = await one('team_members', { team_id: team, event_id: e, user_id: kid.id, category: 'programmer' });
  const task = await one('team_tasks', { team_id: team, title: 'x', created_by: kid.id });
  const devlog = await one('devlogs', { team_id: team, author_id: kid.id, title: 'x', body: 'gizli' });
  const support = await one('support_requests', { team_id: team, subject: 'x', body: 'gizli', created_by: kid.id });
  const game = await one('games', { event_id: e, team_id: team, slug: 'x', name: 'x', description: 'x' });
  const submission = await one('game_submissions', { game_id: game, version_no: 1, submitted_by: kid.id, download_url: 'https://example.com' });
  const post = await one('media_posts', { event_id: e, author_id: kid.id, file_id: file, media_type: 'image' });
  const comment = await one('media_comments', { post_id: post, author_id: kid.id, body: 'gizli' });
  const album = await one('albums', { event_id: e, name: 'x' });
  const certificate = await one('certificates', { event_id: e, user_id: kid.id, kind: 'participant', serial_no: `S-${e}`, holder_name: 'x', title: 'x', body: 'x' });
  const announcement = await one('announcements', { event_id: e, title: 'x', body: 'gizli', publish_at: h(5) });
  const sponsor = await one('sponsors', { event_id: e, name: 'x' }), category = await one('budget_categories', { event_id: e, name: 'x' });
  const entry = await one('budget_entries', { event_id: e, direction: 'expense', amount_kurus: 1, description: 'x', occurred_on: '2027-01-01', created_by: org.id });
  const equipment = await one('equipment', { event_id: e, name: 'x' });
  const role = (await t.db.selectFrom('role_assignments').select('id').where('event_id', '=', e).where('role', '=', 'jury').executeTakeFirstOrThrow()).id;
  const email = await one('email_outbox', { event_id: e, to_email: 'a@example.com', template_key: 'announcement', status: 'failed' });
  return { e, org, kid, ids: { applicationId: application, trainingId: training, materialId: material, questionId: question, sessionId: session, earningId: earning, rateId: rate, fileId: file, teamId: team, memberId: member, taskId: task, devlogId: devlog, requestId: support, supportId: support, gameId: game, submissionId: submission, postId: post, commentId: comment, albumId: album, certificateId: certificate, announcementId: announcement, sponsorId: sponsor, categoryId: category, entryId: entry, id: equipment, roleId: role, emailId: email, userId: kid.id } as Record<string, string> };
}

test('BOLA taraması: B etkinliğinin bütün rolleri, A etkinliğinin gerçek kayıtlarına B adresinden ulaşamaz', async () => {
  const [a, b] = await Promise.all([fullEvent(), fullEvent()]);
  const everything = await t.user({ roles: (['organizer', 'instructor', 'assistant_instructor', 'jury', 'participant'] as const).map((r) => [r, b.e]) });
  const snapshot = async () => {
    const out: Record<string, unknown> = {};
    for (const table of ['applications', 'trainings', 'training_materials', 'training_questions', 'attendance_sessions', 'earnings', 'fee_rates', 'teams', 'team_members', 'team_tasks', 'devlogs', 'support_requests', 'games', 'game_submissions', 'media_posts', 'media_comments', 'media_likes', 'media_reports', 'albums', 'certificates', 'announcements', 'sponsors', 'budget_categories', 'budget_entries', 'equipment', 'role_assignments', 'email_outbox'] as const) {
      const rows = await t.db.selectFrom(table as 'teams').selectAll().execute();
      out[table] = rows.filter((r) => JSON.stringify(r).match(new RegExp([a.e, ...Object.values(a.ids)].join('|')))).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
    }
    return JSON.stringify(out);
  };
  const before = await snapshot();
  const unknown = new Set<string>(), leaked: string[] = [];
  let checked = 0;
  for (const r of listRoutes().filter((x) => x.rule?.kind === 'event')) {
    const params = [...r.path.matchAll(/:(\w+)/g)].map((m) => m[1]).filter((p) => p !== 'eventId');
    const ids = params.filter((p) => !['slot', 'scope', 'group', 'format', 'kind', 'key'].includes(p));
    if (!ids.length) continue;
    for (const p of ids) if (!a.ids[p]) unknown.add(p);
    const path = r.path.replace(':eventId', b.e).replace(':kind', 'equipment').replace(/:(\w+)/g, (_, p: string) => a.ids[p] ?? 'x');
    const body = { reason: 'yeterince uzun', title: 'ele geçti', name: 'ele geçti', body: 'ele geçti', caption: 'x', isPublic: true, status: 'done', action: 'hide', published: true, duty: 'x', text: 'ele geçti', rating: 5, notes: '', headcount: 1, servedAt: h(1), scores: {}, feedback: '', submit: false, audience: ['participant'], sendEmail: false, publishAt: '', amount: 1, direction: 'expense', description: 'ele geçti', occurredOn: '2027-01-01', categoryId: '', sponsorId: '', planned: 1, cash: 0, website: '', tier: '', inKind: '', serialNo: '', capacity: '', teamId: '', assigneeId: '', dueAt: '' };
    const res = await everything.client.send(r.method, path, r.method === 'GET' ? undefined : body);
    checked++;
    if (res.status < 400) leaked.push(`${r.method} ${r.path} -> ${res.status}`);
    assert.ok(res.status < 500, `${r.method} ${r.path} -> ${res.status}`);
    assert.ok(!JSON.stringify(res.body ?? '').includes('gizli'), r.path);
  }
  assert.deepEqual([...unknown], []);
  assert.deepEqual(leaked, []);
  assert.ok(checked >= 50, String(checked));
  assert.equal(await snapshot(), before);
});

test('SQL enjeksiyonu ve bozuk girdi: sorgu parametreleri ve adresler 500 üretmez, veri sızdırmaz', async () => {
  const x = await fullEvent();
  const admin = await t.user({ roles: [['system_admin', null]] });
  const slug = (await t.db.selectFrom('events').select('slug').where('id', '=', x.e).executeTakeFirstOrThrow()).slug;
  const payloads = [`' OR 1=1--`, `'; DROP TABLE users;--`, `1) UNION SELECT password_hash FROM users--`, `%00`, `\\`, `"><img src=x onerror=alert(1)>`, '../../etc/passwd', '{"$gt":""}', '９９９', 'a'.repeat(3000)];
  const urls = (p: string) => [`/api/public/archive?q=${p}`, `/api/public/archive?year=${p}`, `/api/public/events/${p || 'x'}`, `/api/public/events/${slug}/media?album=${p}`, `/api/public/events/${slug}/media?from=${p}`, `/api/public/certificates/${p}`, `/api/admin/users?search=${p}&sort=${p}`, `/api/admin/users?search=${p}`, `/api/admin/audit?action=${p}`, `/api/events/${x.e}/applications?search=${p}`, `/api/events/${x.e}/reports/applications?facultyId=${p}`, `/api/events/${p}/teams`, `/api/notifications?page=${p}`];
  for (const p of payloads) for (const u of urls(encodeURIComponent(p))) {
    const r = await admin.client.get(u);
    assert.ok(r.status < 500, `${u.slice(0, 100)} -> ${r.status}`);
    assert.ok(!/password_hash|argon2|syntax error|SELECT /i.test(JSON.stringify(r.body)), u.slice(0, 100));
  }
  assert.ok((await t.db.selectFrom('users').select('id').limit(1).execute()).length);
});

test('fazladan gönderilen alanlar yetki kazandırmaz (toplu atama)', async () => {
  const u = await t.user();
  const r = await u.client.send('PATCH', '/api/auth/profile', { fullName: 'Yeni Ad', phone: '', bio: '', githubUrl: '', portfolioUrl: '', status: 'disabled', email: 'baska@example.com', isSystemAdmin: true, roles: [{ role: 'system_admin' }], password_hash: 'x', __proto__: { admin: true }, constructor: { prototype: { admin: true } } });
  assert.equal(r.status, 204);
  const me = (await u.client.get('/api/auth/me')).body.user;
  assert.deepEqual([me.email, me.isSystemAdmin, me.roles.length], [u.email, false, 0]);
  assert.equal(({} as { admin?: boolean }).admin, undefined);
});

test('betik içeren metin JSON olarak ve değişmeden döner; tarayıcı onu sayfa sanamaz', async () => {
  const x = await fullEvent();
  const text = '<script>alert(document.cookie)</script>';
  await x.org.client.post(`/api/events/${x.e}/announcements`, { title: text, body: text, audience: [], isPublic: true, sendEmail: false, publishAt: '' });
  await t.publish();
  const slug = (await t.db.selectFrom('events').select('slug').where('id', '=', x.e).executeTakeFirstOrThrow()).slug;
  const r = await t.client().raw(`/api/public/events/${slug}`);
  assert.match(r.headers.get('content-type')!, /^application\/json/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(((await r.json()) as any).record.announcements[0].title, text);
});

test('üretimde çerez __Host- önekli, Secure, HttpOnly ve SameSite; HSTS ve CSP açık', async () => {
  const app = await createApp(readConfig({ ...process.env, NODE_ENV: 'production', APP_URL: 'https://oyun.example.com', APP_SECRET: 'p'.repeat(40), SMTP_URL: 'smtp://localhost:1', TRUST_PROXY: '1', CLIENT_IP_HEADER: 'cf-connecting-ip' }), { send: async () => {} });
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  try {
    const u = await t.user();
    const base = await app.getUrl();
    const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://oyun.example.com', 'cf-connecting-ip': '203.0.113.9' }, body: JSON.stringify({ email: u.email, password: 'mavi kapı uzun yol' }) });
    assert.equal(r.status, 204);
    assert.equal((await t.db.selectFrom('sessions').select('ip').where('user_id', '=', u.id).orderBy('created_at', 'desc').executeTakeFirstOrThrow()).ip, '203.0.113.9');
    const cookie = r.headers.getSetCookie()[0];
    assert.match(cookie, /^__Host-session=/);
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(cookie.includes(flag), flag);
    assert.ok(!/Domain=/i.test(cookie));
    assert.match(r.headers.get('strict-transport-security')!, /max-age=31536000/);
    const csp = r.headers.get('content-security-policy')!;
    assert.ok(csp.includes("script-src 'self'") && csp.includes("frame-ancestors 'none'") && !csp.includes('unsafe-eval') && !csp.split(';').find((d) => d.startsWith('script-src'))!.includes('unsafe-inline'));
    assert.equal(r.headers.get('x-powered-by'), null);
    // Başka siteden gelen giriş denemesi ve CSRF belirteçsiz yazma reddedilir.
    assert.equal((await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://kotu.example' }, body: '{}' })).status, 403);
    assert.equal((await fetch(`${base}/api/my-data/delete-account`, { method: 'POST', headers: { cookie: cookie.split(';')[0], 'content-type': 'application/json' }, body: '{}' })).status, 403);
  } finally { await app.close(); }
});
