import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { ROLE_LABELS, ROLES, type Role } from '@gj/shared';
import { sql } from 'kysely';
import sharp from 'sharp';
import { newToken, sha256 } from '../src/common/crypto';
import { API_ROOT } from '../src/config';
import { seed } from '../src/db/seed';
import { listRoutes, type RouteInfo } from '../src/tools/routes';
import { type Client, type Reply, startApp, type TestApp } from './helpers';

/**
 * Örnek verideki gerçek kayıtlarla IDOR denemesi. Saldırgan kendi etkinliğinde bütün rolleri taşır, adrese başka etkinliğin kimliğini yazar.
 * Yanıt, hiç var olmayan bir kimliğe verilen yanıtla aynı olmalı ve veritabanı değişmemelidir.
 */
let t: TestApp;
let image: Buffer;
const NONE = '00000000-0000-4000-8000-000000000000';
const EVENT_ROLES = ROLES.filter((r) => r !== 'system_admin');
const H = 3600_000;
const when = (h: number) => new Date(Date.now() + h * H).toISOString();
const reason = 'Deneme gerekçesi';

async function wipe() {
  const { rows } = await sql<{ n: string }>`SELECT string_agg(quote_ident(tablename), ', ') AS n FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '%migration%'`.execute(t.db);
  await sql.raw(`TRUNCATE ${rows[0].n} CASCADE`).execute(t.db);
}
before(async () => {
  t = await startApp();
  await wipe();
  await seed(process.env.DATABASE_URL!, 'ornek veri icin uzun sifre');
  image = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#123456' } }).png().toBuffer();
});
after(async () => { await wipe(); await t.close(); });

/** Bütün tabloların özeti. Yetkisiz istekten önce ve sonra aynı kalmalıdır. */
async function snapshot() {
  const { rows } = await sql<{ n: string }>`SELECT tablename AS n FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'sessions' ORDER BY 1`.execute(t.db);
  const out: Record<string, string> = {};
  for (const { n } of rows) out[n] = (await sql<{ h: string }>`SELECT count(*) || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM ${sql.table(n)} x`.execute(t.db)).rows[0].h;
  return out;
}
const eventId = async (slug: string) => (await t.db.selectFrom('events').select('id').where('slug', 'like', `${slug}%`).executeTakeFirstOrThrow()).id;
/** Örnek verideki bir kişinin oturumu. */
async function as(userId: string): Promise<Client> {
  const c = t.client(), token = newToken();
  await t.db.insertInto('sessions').values({ user_id: userId, token_hash: sha256(token), expires_at: new Date(Date.now() + H) }).execute();
  c.cookie = `session=${token}`;
  await c.refreshCsrf();
  return c;
}
const person = async (name: string) => (await t.db.selectFrom('users').select('id').where('email', '=', `${name}@example.com`).executeTakeFirstOrThrow()).id;

type Ids = Record<string, string>;
/** Etkinlikteki her kayıt türünden bir tane. Kayıt yoksa boş kalır. */
async function idsOf(e: string): Promise<Ids> {
  const one = async (query: ReturnType<typeof sql<{ id: string }>>) => (await query.execute(t.db)).rows[0]?.id ?? '';
  return {
    trainingId: await one(sql`SELECT t.id FROM trainings t JOIN training_materials m ON m.training_id = t.id WHERE t.event_id = ${e} ORDER BY t.starts_at LIMIT 1`) || await one(sql`SELECT id FROM trainings WHERE event_id = ${e} ORDER BY starts_at LIMIT 1`),
    materialId: await one(sql`SELECT m.id FROM training_materials m JOIN trainings t ON t.id = m.training_id WHERE t.event_id = ${e} LIMIT 1`),
    questionId: await one(sql`SELECT q.id FROM training_questions q JOIN trainings t ON t.id = q.training_id WHERE t.event_id = ${e} LIMIT 1`),
    sessionId: await one(sql`SELECT s.id FROM attendance_sessions s JOIN trainings t ON t.id = s.training_id WHERE t.event_id = ${e} LIMIT 1`),
    earningId: await one(sql`SELECT x.id FROM earnings x JOIN trainings t ON t.id = x.training_id WHERE t.event_id = ${e} ORDER BY t.ends_at, x.status LIMIT 1`),
    rateId: await one(sql`SELECT id FROM fee_rates WHERE event_id = ${e} LIMIT 1`),
    applicationId: await one(sql`SELECT id FROM applications WHERE event_id = ${e} ORDER BY created_at LIMIT 1`),
    userId: await one(sql`SELECT a.user_id AS id FROM applications a WHERE a.event_id = ${e} ORDER BY a.created_at LIMIT 1`),
    roleId: await one(sql`SELECT id FROM role_assignments WHERE event_id = ${e} AND role = 'jury' LIMIT 1`),
    emailId: await one(sql`SELECT id FROM email_outbox WHERE event_id = ${e} LIMIT 1`),
    teamId: await one(sql`SELECT team_id AS id FROM equipment_allocations a JOIN teams t ON t.id = a.team_id WHERE t.event_id = ${e} LIMIT 1`),
    generationId: await one(sql`SELECT id FROM team_generations WHERE event_id = ${e} LIMIT 1`),
    memberId: await one(sql`SELECT id FROM team_members WHERE event_id = ${e} LIMIT 1`),
    taskId: await one(sql`SELECT k.id FROM team_tasks k JOIN teams t ON t.id = k.team_id WHERE t.event_id = ${e} LIMIT 1`),
    devlogId: await one(sql`SELECT d.id FROM devlogs d JOIN teams t ON t.id = d.team_id WHERE t.event_id = ${e} LIMIT 1`),
    requestId: await one(sql`SELECT s.id FROM support_requests s JOIN teams t ON t.id = s.team_id WHERE t.event_id = ${e} LIMIT 1`),
    gameId: await one(sql`SELECT g.id FROM games g WHERE event_id = ${e} LIMIT 1`),
    submissionId: await one(sql`SELECT s.id FROM game_submissions s JOIN games g ON g.id = s.game_id WHERE g.event_id = ${e} AND s.build_file_id IS NOT NULL LIMIT 1`),
    fileId: await one(sql`SELECT cover_file_id AS id FROM games WHERE event_id = ${e} LIMIT 1`),
    criterionId: await one(sql`SELECT id FROM evaluation_criteria WHERE event_id = ${e} AND scope = 'jury' LIMIT 1`),
    announcementId: await one(sql`SELECT id FROM announcements WHERE event_id = ${e} LIMIT 1`),
    postId: await one(sql`SELECT id FROM media_posts WHERE event_id = ${e} AND is_public LIMIT 1`),
    commentId: await one(sql`SELECT c.id FROM media_comments c JOIN media_posts p ON p.id = c.post_id WHERE p.event_id = ${e} LIMIT 1`),
    albumId: await one(sql`SELECT id FROM albums WHERE event_id = ${e} LIMIT 1`),
    certificateId: await one(sql`SELECT id FROM certificates WHERE event_id = ${e} LIMIT 1`),
    sponsorId: await one(sql`SELECT s.id FROM sponsors s JOIN budget_entries b ON b.sponsor_id = s.id WHERE s.event_id = ${e} LIMIT 1`),
    categoryId: await one(sql`SELECT c.id FROM budget_categories c JOIN budget_entries b ON b.category_id = c.id WHERE c.event_id = ${e} LIMIT 1`),
    entryId: await one(sql`SELECT id FROM budget_entries WHERE event_id = ${e} LIMIT 1`),
    workspaces: await one(sql`SELECT id FROM workspaces WHERE event_id = ${e} LIMIT 1`),
    equipment: await one(sql`SELECT q.id FROM equipment q JOIN equipment_allocations a ON a.equipment_id = q.id WHERE q.event_id = ${e} AND a.returned_at IS NULL LIMIT 1`),
    catering: await one(sql`SELECT id FROM catering_plans WHERE event_id = ${e} LIMIT 1`),
    'organizer-tasks': await one(sql`SELECT id FROM organizer_tasks WHERE event_id = ${e} LIMIT 1`),
  };
}

const answers = { name: 'Deneme adı', title: 'Deneme başlığı', body: 'Deneme metni yeterince uzun', description: 'Deneme açıklaması yeterince uzun' };
const training = (staff: unknown[] = []) => ({ title: 'Deneme eğitimi', description: '', location: 'Laboratuvar', startsAt: when(48), endsAt: when(50), staff, version: 1 });
type Payload = { json?: unknown; form?: { field: string; data?: unknown; file: 'image' | null } };
/** Adresinde kayıt kimliği olan yazma uçlarının geçerli gövdeleri: yanıt, gövde hatasından değil yetkiden gelmelidir. */
const BODIES: Record<string, () => Payload> = {
  'POST emails/:emailId/retry': () => ({}), 'DELETE roles/:roleId': () => ({}),
  'PUT applications/:applicationId/review': () => ({ json: { scores: {}, privateNote: '' } }), 'PUT applications/:applicationId/verification': () => ({ json: { verified: false } }), 'POST applications/:applicationId/decision': () => ({ json: { status: 'rejected', reason } }),
  'PATCH trainings/:trainingId': () => ({ json: training() }), 'POST trainings/:trainingId/cancel': () => ({}), 'POST trainings/:trainingId/materials': () => ({ form: { field: 'file', file: null, data: { kind: 'note', title: 'Not', body: 'Not metni', url: '' } } }), 'DELETE trainings/:trainingId/materials/:materialId': () => ({}),
  'POST trainings/:trainingId/questions': () => ({ json: answers }), 'POST trainings/:trainingId/questions/:questionId/answers': () => ({ json: answers }), 'DELETE trainings/:trainingId/questions/:questionId': () => ({}), 'PUT trainings/:trainingId/rating': () => ({ json: { rating: 1, comment: '' } }),
  'POST trainings/:trainingId/sessions': () => ({ json: { label: 'Deneme', startsAt: when(-1), lateAfter: when(1), closesAt: when(2) } }), 'POST sessions/:sessionId/qr': () => ({}), 'PUT sessions/:sessionId/records/:userId': () => ({ json: { status: 'excused', reason } }),
  'DELETE fee-rates/:rateId': () => ({}), 'PUT earnings/:earningId/actual': () => ({ json: { minutes: 5 } }), 'POST earnings/:earningId/approve': () => ({ json: { minutes: 5 } }), 'POST earnings/:earningId/payment': () => ({ json: { status: 'approved' } }), 'POST earnings/:earningId/adjust': () => ({ json: { minutes: 5, hourlyRate: 1, reason } }),
  'POST participants/:userId/remove': () => ({ json: { reason } }), 'DELETE teams/:teamId': () => ({}), 'PATCH support/:requestId': () => ({ json: { status: 'resolved', resolution: 'Çözüldü' } }),
  'PATCH teams/:teamId': () => ({ json: { name: 'Ele geçirildi', profile: '', repoUrl: '' } }), 'POST teams/:teamId/logo': () => ({ form: { field: 'image', file: 'image' } }), 'PUT teams/:teamId/members/:memberId': () => ({ json: { duty: 'Ele geçirildi' } }),
  'POST teams/:teamId/tasks': () => ({ json: { title: 'Deneme', assigneeId: '' } }), 'PUT teams/:teamId/tasks/:taskId': () => ({ json: { title: 'Deneme', assigneeId: '' } }), 'DELETE teams/:teamId/tasks/:taskId': () => ({}), 'POST teams/:teamId/devlogs': () => ({ json: answers }), 'DELETE teams/:teamId/devlogs/:devlogId': () => ({}),
  'POST teams/:teamId/support': () => ({ json: { subject: 'Deneme', body: 'Deneme metni' } }), 'PUT teams/:teamId/game': () => ({ json: { ...answers, genre: '', engine: '', technologies: [], instructions: '', videoUrl: '' } }), 'POST teams/:teamId/game/cover': () => ({ form: { field: 'image', file: 'image' } }),
  'POST teams/:teamId/game/screenshots': () => ({ form: { field: 'image', file: 'image' } }), 'DELETE teams/:teamId/game/screenshots/:fileId': () => ({}), 'POST teams/:teamId/submissions': () => ({ form: { field: 'file', file: null, data: { notes: '', sourceUrl: 'https://example.com', downloadUrl: '', html5: false } } }), 'POST teams/:teamId/submissions/:submissionId/final': () => ({}),
  'PUT games/:gameId/published': () => ({ json: { published: false } }), 'PUT jury/games/:gameId': () => ({ json: { scores: {}, feedback: '', submit: false } }),
  'PUT announcements/:announcementId': () => ({ json: { ...answers, audience: ['participant'], isPublic: false, sendEmail: false, publishAt: '' } }), 'DELETE announcements/:announcementId': () => ({}),
  'PUT media/:postId': () => ({ json: { caption: 'Ele geçirildi', albumId: '', isPublic: false, users: [], teams: [] } }), 'DELETE media/:postId': () => ({}), 'PUT media/:postId/like': () => ({}), 'DELETE media/:postId/like': () => ({}), 'DELETE media/:postId/my-tag': () => ({}), 'POST media/:postId/comments': () => ({ json: answers }),
  'DELETE media-comments/:commentId': () => ({}), 'POST media/:postId/moderate': () => ({ json: { action: 'hide', reason } }), 'DELETE albums/:albumId': () => ({}), 'POST certificates/:certificateId/revoke': () => ({ json: { reason } }),
  'PUT sponsors/:sponsorId': () => ({ json: { name: 'Ele geçirildi', website: '', tier: '', cash: 0, inKind: '' } }), 'DELETE sponsors/:sponsorId': () => ({}), 'POST sponsors/:sponsorId/logo': () => ({ form: { field: 'image', file: 'image' } }),
  'PUT budget-categories/:categoryId': () => ({ json: { name: 'Ele geçirildi', planned: 1 } }), 'DELETE budget-categories/:categoryId': () => ({}), 'PUT budget-entries/:entryId': () => ({ json: { direction: 'expense', categoryId: '', sponsorId: '', amount: 1, description: 'Ele geçirildi', occurredOn: '2027-01-01' } }), 'DELETE budget-entries/:entryId': () => ({}),
  'PUT resources/workspaces/:id': () => ({ json: { name: 'Ele geçirildi', capacity: 1, teamId: '' } }), 'PUT resources/equipment/:id': () => ({ json: { name: 'Ele geçirildi', serialNo: '', notes: '' } }), 'POST resources/equipment/:id/allocate': () => ({ json: { teamId: NONE, workspaceId: '' } }), 'POST resources/equipment/:id/return': () => ({}),
  'PUT resources/catering/:id': () => ({ json: { servedAt: when(5), title: 'Ele geçirildi', headcount: 1, notes: '' } }), 'PUT resources/organizer-tasks/:id': () => ({ json: { title: 'Ele geçirildi', assigneeId: '', dueAt: '' } }), 'DELETE resources/:kind/:id': () => ({}),
};
const PREFIX = '/api/events/:eventId/';
/** Adreste etkinlikten başka bir kayıt kimliği taşıyan bütün etkinlik uçları. */
const nested = () => listRoutes().filter((r) => r.path.startsWith(PREFIX) && /:(?!scope|slot|key|group|format)\w+/.test(r.path.slice(PREFIX.length)) && !/certificate-templates/.test(r.path));
const keyOf = (r: RouteInfo) => `${r.method} ${r.path.slice(PREFIX.length)}`;
const KINDS = ['workspaces', 'equipment', 'catering', 'organizer-tasks'];
/** ":id" ve ":kind" hangi kaynağın kimliği olduğunu adresten alır. */
function build(r: RouteInfo, e: string, ids: (param: string) => string, kind = 'equipment') {
  const resource = KINDS.find((k) => r.path.includes(`resources/${k}/`)) ?? kind;
  return r.path.replace(':eventId', e).replace(':kind', kind).replace(/:(\w+)/g, (_, p) => ids(p === 'id' ? resource : p));
}
function call(c: Client, r: RouteInfo, path: string): Promise<Reply> {
  if (r.method === 'GET') return c.get(path);
  const p = BODIES[keyOf(r)]();
  return p.form ? c.upload(r.method, path, p.form.field, p.form.file ? { data: image, name: 'a.png', type: 'image/png' } : null, p.form.data) : c.send(r.method, path, p.json);
}
const shape = (r: Reply) => `${r.status} ${r.body?.error?.code} ${r.body?.error?.message}`;

/** Saldırganın kendi etkinliği: bütün roller onda, eğitimi, takımı ve oyunu var, yarışma sürüyor. */
async function attacker() {
  const own = await t.event({ status: 'published', jam_starts_at: when(-2), jam_ends_at: when(20), results_at: when(40), training_starts_at: when(-100), training_ends_at: when(100) });
  const u = await t.user({ roles: EVENT_ROLES.map((r): [Role, string] => [r, own]) });
  const id = async (q: { executeTakeFirstOrThrow(): Promise<{ id: string }> }) => (await q.executeTakeFirstOrThrow()).id;
  const trainingId = await id(t.db.insertInto('trainings').values({ event_id: own, title: 'Kendi eğitimim', starts_at: when(-4), ends_at: when(-3) }).returning('id'));
  await t.db.insertInto('training_staff').values({ training_id: trainingId, user_id: u.id, role: 'instructor' }).execute();
  const sessionId = await id(t.db.insertInto('attendance_sessions').values({ training_id: trainingId, label: 'Oturum', starts_at: when(-1), late_after: when(1), closes_at: when(2), created_by: u.id }).returning('id'));
  const teamId = await id(t.db.insertInto('teams').values({ event_id: own, name: 'Kendi takımım' }).returning('id'));
  await t.db.insertInto('team_members').values({ team_id: teamId, event_id: own, user_id: u.id, category: 'programmer' }).execute();
  await t.db.insertInto('games').values({ event_id: own, team_id: teamId, slug: 'kendi', name: 'Kendi oyunum' }).execute();
  const equipment = await id(t.db.insertInto('equipment').values({ event_id: own, name: 'Boş ekipman' }).returning('id'));
  const postFile = await id(t.db.insertInto('files').values({ owner_id: u.id, event_id: own, purpose: 'media', visibility: 'event', original_name: 'a.webp', storage_key: `${newToken()}.webp`, mime_type: 'image/webp', size_bytes: 1, sha256: Buffer.alloc(32) }).returning('id'));
  const postId = await id(t.db.insertInto('media_posts').values({ event_id: own, author_id: u.id, file_id: postFile, media_type: 'image', caption: 'Kendi paylaşımım' }).returning('id'));
  return { ...u, own, ids: { trainingId, sessionId, teamId, equipment, postId } as Ids };
}
async function victims() {
  const [camp, mini, open, old] = await Promise.all(['guz-oyun-kampi', 'mini-jam', 'kis-game-jam', 'ilk-adim'].map(eventId));
  const [c, m, o, d] = [await idsOf(camp), await idsOf(mini), await idsOf(open), await idsOf(old)];
  // Örnek veride destek talebi yok; jüri ve takım kayıtları Mini Jam'den, eğitim kayıtları Güz Kampı'ndan alınır.
  const member = await t.db.selectFrom('team_members').select(['user_id', 'team_id']).where('team_id', '=', m.teamId).executeTakeFirstOrThrow();
  await t.db.insertInto('support_requests').values({ team_id: member.team_id, created_by: member.user_id, subject: 'Gizli konu', body: 'Gizli metin' }).execute();
  await t.db.insertInto('email_outbox').values({ event_id: open, to_email: 'aday@example.com', template_key: 'application_received', status: 'failed' }).execute();
  const later = { ...o, ...(await idsOf(open)) }, mm = await idsOf(mini);
  const pick = (k: string) => (k === 'certificateId' ? d[k] : k === 'emailId' || k === 'applicationId' ? later[k] : /^(training|material|question|session|earning|rate|user|role)Id$/.test(k) ? c[k] : mm[k]) || later[k];
  return { camp, mini, open, old, pick };
}

test('kimlik taşıyan her yazma ucunun deneme gövdesi vardır', () => {
  assert.deepEqual(nested().filter((r) => r.method !== 'GET' && !BODIES[keyOf(r)]).map(keyOf), []);
  assert.ok(nested().length > 75, String(nested().length));
});

test('başka etkinliğin kaydına kendi etkinliğinin adresinden ulaşılamaz', async () => {
  const [a, v] = [await attacker(), await victims()];
  const before = await snapshot();
  const problems: string[] = [];
  let tried = 0;
  for (const r of nested()) for (const kind of r.path.includes(':kind') ? KINDS : ['']) {
    const params = [...r.path.slice(PREFIX.length).matchAll(/:(\w+)/g)].map((m) => m[1]).filter((p) => p !== 'kind');
    // İki düzen: bütün kimlikler yabancı; ya da yalnızca sondaki yabancı, öncekiler saldırganın kendi kayıtları.
    const last = params.at(-1)!;
    for (const mixed of params.length > 1 ? [false, true] : [false]) {
      const path = (foreign: boolean) => build(r, a.own, (p) => {
        const parent = p !== last && p !== 'equipment';
        if (mixed && parent) return a.ids[p] ?? assert.fail(`kendi ${p} yok`);
        const id = v.pick(p);
        if (!id) assert.fail(`örnek veride ${p} yok (${r.path})`);
        return foreign ? id : NONE;
      }, kind);
      const [real, none] = [await call(a.client, r, path(true)), await call(a.client, r, path(false))];
      tried++;
      if (real.status < 400 || real.status >= 500 || shape(real) !== shape(none)) problems.push(`${r.method} ${r.path} ${kind}${mixed ? ' (üst kayıt kendisinin)' : ''}: gerçek=${shape(real)} | yok=${shape(none)}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(await snapshot(), before);
  assert.ok(tried > 90, String(tried));
});

test('gövdeye yazılan başka etkinlik kimliği kabul edilmez ve varlığı anlaşılmaz', async () => {
  const [a, v] = [await attacker(), await victims()];
  const juror = await t.db.selectFrom('role_assignments').select('user_id').where('event_id', '=', v.camp).where('role', '=', 'instructor').executeTakeFirstOrThrow();
  const url = (p: string) => `/api/events/${a.own}/${p}`;
  type Try = [string, string, (id: (k: string) => string) => unknown];
  const list: Try[] = [
    ['POST', url('trainings'), (id) => training([{ userId: id('staff'), role: 'instructor' }])],
    ['PATCH', url(`trainings/${a.ids.trainingId}`), (id) => training([{ userId: id('staff'), role: 'instructor' }])],
    ['PUT', url('fee-rates'), (id) => ({ userId: id('staff'), role: 'instructor', trainingId: '', hourlyRate: 1 })],
    ['PUT', url('fee-rates'), (id) => ({ userId: a.id, role: 'instructor', trainingId: id('trainingId'), hourlyRate: 1 })],
    ['POST', url('teams-apply'), (id) => ({ generationId: id('generationId'), reason })],
    ['POST', url('teams-move'), (id) => ({ userId: id('userId'), teamId: a.ids.teamId, reason })],
    ['POST', url('teams-move'), (id) => ({ userId: a.id, teamId: id('teamId'), reason })],
    ['POST', url('extensions'), (id) => ({ teamId: id('teamId'), newDeadline: when(30), reason })],
    ['POST', url(`teams/${a.ids.teamId}/tasks`), (id) => ({ title: 'Deneme', assigneeId: id('userId') })],
    ['PUT', url('awards'), (id) => ({ awards: [{ name: 'Ödül', description: '', kind: 'criterion', criterionId: id('criterionId') }] })],
    ['PUT', url('awards'), (id) => ({ awards: [{ name: 'Ödül', description: '', kind: 'special', winnerGameId: id('gameId') }] })],
    ['POST', url('vote'), (id) => ({ gameId: id('gameId') })],
    ['PUT', url(`media/${a.ids.postId}`), (id) => ({ caption: '', albumId: id('albumId'), isPublic: false, users: [], teams: [] })],
    ['PUT', url(`media/${a.ids.postId}`), (id) => ({ caption: '', albumId: '', isPublic: false, users: [id('userId')], teams: [] })],
    ['PUT', url(`media/${a.ids.postId}`), (id) => ({ caption: '', albumId: '', isPublic: false, users: [], teams: [id('teamId')] })],
    ['POST', url('budget-entries'), (id) => ({ direction: 'expense', categoryId: id('categoryId'), sponsorId: '', amount: 1, description: 'Deneme', occurredOn: '2027-01-01' })],
    ['POST', url('budget-entries'), (id) => ({ direction: 'income', categoryId: '', sponsorId: id('sponsorId'), amount: 1, description: 'Deneme', occurredOn: '2027-01-01' })],
    ['POST', url('resources/workspaces'), (id) => ({ name: 'Alan', capacity: '', teamId: id('teamId') })],
    ['POST', url(`resources/equipment/${a.ids.equipment}/allocate`), (id) => ({ teamId: id('teamId'), workspaceId: '' })],
    ['POST', url(`resources/equipment/${a.ids.equipment}/allocate`), (id) => ({ teamId: '', workspaceId: id('workspaces') })],
    ['POST', url('resources/organizer-tasks'), (id) => ({ title: 'Görev', assigneeId: id('userId'), dueAt: '' })],
    ['POST', url('certificates/one'), (id) => ({ kind: 'participant', userId: id('userId'), awardId: '', reason })],
  ];
  const before = await snapshot(), problems: string[] = [];
  for (const [method, path, body] of list) {
    const real = await a.client.send(method, path, body((k) => (k === 'staff' ? juror.user_id : v.pick(k))));
    const none = await a.client.send(method, path, body(() => NONE));
    if (real.status < 400 || real.status >= 500 || shape(real) !== shape(none)) problems.push(`${method} ${path} ${JSON.stringify(body((k) => k))}: gerçek=${shape(real)} | yok=${shape(none)}`);
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(await snapshot(), before);
});

test('rolsüz, yanlış roldeki ve başka etkinliğin sorumlusu, gerçek kayıtlarla da reddedilir', async () => {
  const v = await victims();
  // Uçların kaydı farklı etkinliklerde; rol, kaydın bulunduğu etkinlikte verilir.
  const at = (r: RouteInfo) => (/certificateId/.test(r.path) ? v.old : /emailId|applicationId/.test(r.path) ? v.open : /(training|session|earning|rate|role|user)Id/.test(r.path) ? v.camp : v.mini);
  const everywhere = [v.camp, v.mini, v.open, v.old];
  const other = await t.event({ status: 'published' });
  const people = [
    { name: 'rolsüz', role: null, c: (await t.user()).client }, { name: 'başka etkinliğin organizatörü', role: null, c: (await t.user({ roles: [['organizer', other]] })).client },
    ...(await Promise.all(EVENT_ROLES.map(async (role) => ({ name: role as string, role: role as Role | null, c: (await t.user({ roles: everywhere.map((e): [Role, string] => [role, e]) })).client })))),
  ];
  const before = await snapshot(), problems: string[] = [];
  let tried = 0;
  for (const p of people) for (const r of nested()) {
    const allowed = r.rule!.kind === 'event' && !!p.role && (r.rule!.roles as Role[]).includes(p.role);
    if (allowed) continue;
    const res = await call(p.c, r, build(r, at(r), (k) => v.pick(k)));
    tried++;
    if (res.status !== 403) problems.push(`${p.name} ${r.method} ${r.path}: ${shape(res)}`);
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(await snapshot(), before);
  assert.ok(tried > 400, String(tried));
});

test('aynı etkinlikte başkasının kaydı: katılımcı, eğitmen ve jüri yalnızca kendininkine dokunur', async () => {
  const v = await victims();
  const people = {
    // Hiçbir takımda, eğitimde ve değerlendirmede kaydı olmayan yeni kişiler.
    participant: (await t.user({ roles: [['participant', v.camp], ['participant', v.mini]] })).client,
    instructor: (await t.user({ roles: [['instructor', v.camp], ['instructor', v.mini]] })).client,
    assistant: (await t.user({ roles: [['assistant_instructor', v.camp], ['assistant_instructor', v.mini]] })).client,
    jury: (await t.user({ roles: [['jury', v.camp], ['jury', v.mini]] })).client,
  };
  const before = await snapshot(), problems: string[] = [];
  const denied = async (who: keyof typeof people, key: string) => {
    const r = nested().find((x) => keyOf(x) === key) ?? assert.fail(key);
    const e = /(training|session|earning)Id/.test(key) ? v.camp : v.mini;
    const res = await call(people[who], r, build(r, e, (k) => v.pick(k)));
    if (![403, 404].includes(res.status)) problems.push(`${who} ${key}: ${shape(res)}`);
  };
  for (const r of nested()) if (/^(GET|PATCH|PUT|POST|DELETE) teams\/:teamId/.test(keyOf(r)) && (r.rule as { roles: Role[] }).roles.includes('participant')) await denied('participant', keyOf(r));
  for (const k of ['GET submissions/:submissionId/file', 'GET submissions/:submissionId/play', 'DELETE trainings/:trainingId/questions/:questionId', 'PUT media/:postId', 'DELETE media/:postId', 'DELETE media-comments/:commentId']) await denied('participant', k);
  for (const who of ['instructor', 'assistant'] as const) for (const k of ['POST trainings/:trainingId/materials', 'DELETE trainings/:trainingId/materials/:materialId', 'POST trainings/:trainingId/questions/:questionId/answers', 'DELETE trainings/:trainingId/questions/:questionId', 'POST trainings/:trainingId/sessions', 'GET sessions/:sessionId', 'POST sessions/:sessionId/qr', 'PUT sessions/:sessionId/records/:userId', 'PUT earnings/:earningId/actual', 'PUT media/:postId', 'DELETE media/:postId']) await denied(who, k);
  for (const k of ['PUT media/:postId', 'DELETE media/:postId', 'DELETE media-comments/:commentId', 'DELETE trainings/:trainingId/questions/:questionId']) await denied('jury', k);
  assert.deepEqual(problems, []);
  assert.deepEqual(await snapshot(), before);
  // Yeni jüri üyesi, diğer jürinin puanını ve yorumunu göremez; yeni eğitmen başkasının hakedişini göremez.
  const g = (await people.jury.get(`/api/events/${v.mini}/jury/games/${v.pick('gameId')}`)).body;
  assert.deepEqual([g.scores, g.feedback], [{}, '']);
  assert.deepEqual((await people.instructor.get(`/api/events/${v.camp}/my-earnings`)).body, []);
});

test('etkinlik dışındaki kişisel uçlar yalnızca oturum sahibinin kaydını döndürür', async () => {
  const v = await victims(), u = await t.user(), owner = await person('katilimci');
  assert.equal((await u.client.get(`/api/my-certificates/${(await t.db.selectFrom('certificates').select('id').where('user_id', '=', owner).executeTakeFirstOrThrow()).id}/pdf`)).status, 404);
  const note = await t.db.selectFrom('notifications').select('id').where('user_id', '=', owner).where('read_at', 'is', null).executeTakeFirstOrThrow();
  assert.equal((await u.client.post('/api/notifications/read', { ids: [note.id] })).status, 204);
  assert.equal((await t.db.selectFrom('notifications').select('read_at').where('id', '=', note.id).executeTakeFirstOrThrow()).read_at, null);
  for (const p of ['my-applications', 'my-certificates', 'events', 'reports/years']) assert.deepEqual((await u.client.get(`/api/${p}`)).body, [], p);
  for (const e of [v.camp, v.mini, v.old]) assert.equal((await u.client.get(`/api/events/${e}/my-application/transcript`)).status, 404);
  // Özel dosyalar herkese açık adresten verilmez.
  const secret = await t.db.selectFrom('files').select('id').where('visibility', '<>', 'public').execute();
  assert.ok(secret.length > 50);
  for (const f of secret.slice(0, 60)) assert.equal((await t.client().get(`/api/public/files/${f.id}`)).status, 404);
  const hidden = await t.db.selectFrom('media_posts').select('id').where('is_public', '=', false).executeTakeFirstOrThrow();
  for (const p of ['', '/file', '/thumb']) for (const c of [u.client, t.client()]) assert.equal((await c.get(`/api/public/media/${hidden.id}${p}`)).status, 404);
  const mine = JSON.stringify((await (await as(owner)).get('/api/my-data')).body);
  const others = await t.db.selectFrom('applications').select('student_no').where('user_id', '<>', owner).execute();
  const own = new Set((await t.db.selectFrom('applications').select('student_no').where('user_id', '=', owner).execute()).map((x) => x.student_no));
  for (const o of others) if (!own.has(o.student_no)) assert.ok(!mine.includes(o.student_no));
});

test('docs/yetki-matrisi.md, çalışan uygulamanın verdiği yanıtlarla aynıdır', async () => {
  const lines = readFileSync(resolve(API_ROOT, '../../docs/yetki-matrisi.md'), 'utf8').split('\n').filter((l) => l.startsWith('| '));
  const cells = (l: string) => l.split('|').slice(1, -1).map((c) => c.trim());
  const [head, ...rows] = lines.map(cells);
  assert.deepEqual(rows.map(([m, p]) => `${m} ${p.replaceAll('`', '')}`).sort(), listRoutes().map((r) => `${r.method} ${r.path}`).sort());
  const e = await t.event();
  const clients: Client[] = [t.client(), (await t.user()).client];
  for (const label of head.slice(4)) { const role = ROLES.find((r) => ROLE_LABELS[r] === label) ?? assert.fail(label); clients.push((await t.user({ roles: [[role, role === 'system_admin' ? null : e]] })).client); }
  const problems: string[] = [];
  for (const [method, path, ...marks] of rows) {
    const p = path.replaceAll('`', '').replace(':eventId', e).replace(/:\w+/g, NONE);
    // Bu üç uç oturumu kapatır; ayrı testleri vardır.
    if (/logout|login|change-password/.test(p)) continue;
    for (const [i, mark] of marks.entries()) {
      const { status } = await clients[i].send(method, p, method === 'GET' ? undefined : {});
      if ((mark === '✓') !== ![401, 403].includes(status)) problems.push(`${head[i + 2]} ${method} ${path}: belge="${mark}" yanıt=${status}`);
    }
  }
  assert.deepEqual(problems, []);
});
