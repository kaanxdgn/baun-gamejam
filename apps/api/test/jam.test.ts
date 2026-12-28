import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { after, before, test } from 'node:test';
import type { Role } from '@gj/shared';
import { samplePdf } from '../src/db/sample-pdf';
import { sampleZip } from '../src/db/sample-zip';
import { FilesService } from '../src/files/files.service';
import { startApp, type TestApp, unique } from './helpers';

let t: TestApp, facultyId: string, departmentId: string;
before(async () => {
  t = await startApp();
  facultyId = (await t.db.insertInto('faculties').values({ name: unique('F') }).returning('id').executeTakeFirstOrThrow()).id;
  departmentId = (await t.db.insertInto('departments').values({ faculty_id: facultyId, name: 'B' }).returning('id').executeTakeFirstOrThrow()).id;
});
after(() => t.close());

const H = 3600_000;
const hours = (h: number) => new Date(Date.now() + h * H);
type User = Awaited<ReturnType<TestApp['user']>>;
let no = 300000000;
/** Yarışması süren etkinlik; saatler şimdiye göredir. */
const jamEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', jam_starts_at: hours(-2), jam_ends_at: hours(2), results_at: hours(48), programmer_quota: 100, designer_quota: 100, ...o });
const member = (e: string, ...roles: Role[]) => t.user({ roles: roles.map((r): [Role, string] => [r, e]) });
async function camper(e: string, category: 'programmer' | 'designer' = 'programmer'): Promise<User> {
  const u = await member(e, 'participant');
  const f = await t.db.insertInto('files').values({ owner_id: u.id, event_id: e, purpose: 'transcript', original_name: 'a.pdf', storage_key: unique('k'), mime_type: 'application/pdf', size_bytes: 1, sha256: Buffer.from('x') }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('applications').values({ event_id: e, user_id: u.id, full_name: 'Aday', student_no: String(++no), phone: '0', email: u.email, faculty_id: facultyId, department_id: departmentId, class_year: 1, gpa: 3, category, transcript_file_id: f.id, status: 'accepted' }).execute();
  return u;
}
async function team(e: string, ...members: User[]) {
  const { id } = await t.db.insertInto('teams').values({ event_id: e, name: unique('Takım') }).returning('id').executeTakeFirstOrThrow();
  if (members.length) await t.db.insertInto('team_members').values(members.map((m) => ({ team_id: id, event_id: e, user_id: m.id, category: 'programmer' as const }))).execute();
  return { id, url: `/api/events/${e}/teams/${id}` };
}
const info = { name: 'Oyun', description: 'Yeterince uzun açıklama', genre: '', engine: '', technologies: [], instructions: '', videoUrl: '' };
const sub = { notes: '', sourceUrl: 'https://github.com/a/b', downloadUrl: '' };
const submit = (u: User, url: string, data: Buffer | null = null, o: object = {}) => u.client.upload('POST', `${url}/submissions`, 'file', data && { data, name: 'oyun.zip', type: 'application/zip' }, { ...sub, ...o });
const page = '<!doctype html><title>x</title>';
const criterion = (e: string, name: string, weight: number) => t.db.insertInto('evaluation_criteria').values({ event_id: e, scope: 'jury', name, weight, min_score: 0, max_score: 10 }).returning('id').executeTakeFirstOrThrow().then((r) => r.id);
/** n takım, her biri bir teslim yapmış; süre bitmiş. */
async function judged(n: number) {
  const e = await jamEvent();
  const org = await member(e, 'organizer');
  const teams = [];
  for (let i = 0; i < n; i++) {
    const u = await camper(e);
    const tm = await team(e, u);
    assert.equal((await u.client.send('PUT', `${tm.url}/game`, { ...info, name: `Oyun ${i}` })).status, 204);
    assert.equal((await submit(u, tm.url)).status, 204);
    const { id } = await t.db.selectFrom('games').select('id').where('team_id', '=', tm.id).executeTakeFirstOrThrow();
    teams.push({ ...tm, user: u, gameId: id });
  }
  await t.db.updateTable('events').set({ jam_ends_at: hours(-1) }).where('id', '=', e).execute();
  return { e, org, teams };
}

test('KT-10 yetersiz tasarımcıda hiçbir takım oluşmaz; yeterliyse tek seferde uygulanır', async () => {
  const e = await jamEvent({ jam_starts_at: hours(5), jam_ends_at: hours(9) });
  const org = await member(e, 'organizer');
  for (let i = 0; i < 4; i++) await camper(e);
  await camper(e, 'designer');
  const { settings } = (await org.client.get(`/api/events/${e}`)).body;
  assert.equal((await org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, teams: { count: 2, programmers: 2, designers: 1 } })).status, 204);
  const no = await org.client.post(`/api/events/${e}/teams-generate`);
  assert.deepEqual([no.status, no.body.error.code], [409, 'cannot_build']);
  assert.match(no.body.error.message, /2 tasarımcı gerekiyor, 1 var/);
  for (const table of ['teams', 'team_generations'] as const) assert.equal((await t.db.selectFrom(table).select('id').where('event_id', '=', e).execute()).length, 0);
  const late = await camper(e, 'designer');
  const g = (await org.client.post(`/api/events/${e}/teams-generate`)).body;
  assert.equal((await t.db.selectFrom('teams').select('id').where('event_id', '=', e).execute()).length, 0, 'öneri tek başına takım kurmaz');
  const rs = await Promise.all([1, 2, 3].map(() => org.client.post(`/api/events/${e}/teams-apply`, { generationId: g.id, reason: '' })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [204, 409, 409]);
  const list = (await late.client.get(`/api/events/${e}/teams`)).body;
  assert.deepEqual(list.map((x: any) => x.members.map((m: any) => m.category).sort().join()), Array(2).fill('designer,programmer,programmer'));
  const g2 = (await org.client.post(`/api/events/${e}/teams-generate`)).body;
  assert.ok((await org.client.post(`/api/events/${e}/teams-apply`, { generationId: g2.id, reason: '' })).body.error.fields.reason, 'yeniden oluşturma gerekçe ister');
  await camper(e);
  assert.equal((await org.client.post(`/api/events/${e}/teams-apply`, { generationId: g2.id, reason: 'Dengesiz oldu' })).body.error.code, 'stale');
});

test('yaratıcı girdi: denetlenir, başkalarından gizlidir, takım kurulunca yalnızca takım görür', async () => {
  const e = await jamEvent();
  const [a, b, out] = [await camper(e), await camper(e), await camper(e)], org = await member(e, 'organizer');
  const put = (u: User, values: object) => u.client.send('PUT', `/api/events/${e}/my-creative`, { values });
  const good = { kavram: ['gizlikavram', 'ada'], renk: ['#ff0000', '#00ff00'], cumle: ['Bir yolculuk hikâyesi'], uydurma: ['x'] };
  assert.ok((await put(a, { ...good, renk: ['kırmızı'] })).body.error.fields['values.renk.0']);
  assert.equal((await put(a, good)).status, 204);
  const progress = await org.client.get(`/api/events/${e}/creative-progress`);
  assert.deepEqual([progress.body.required, progress.body.people.find((p: any) => p.userId === a.id).filled], [5, 5]);
  assert.doesNotMatch(JSON.stringify(progress.body), /gizlikavram/, 'organizatör içerik değil ilerleme görür');
  const tm = await team(e, a, b);
  assert.match(JSON.stringify((await b.client.get(tm.url)).body.creative), /gizlikavram/);
  assert.equal((await out.client.get(tm.url)).status, 403);
  assert.doesNotMatch(JSON.stringify((await org.client.get(tm.url)).body), /gizlikavram/);
  assert.equal((await put(a, good)).body.error.code, 'closed');
  const { settings } = (await org.client.get(`/api/events/${e}`)).body;
  await org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, creative: { ...settings.creative, deadline: hours(-1).toISOString() } });
  assert.equal((await put(out, good)).body.error.message, 'Son tarih geçti.');
});

test('KT-11 yarışma teması erken okunamaz', async () => {
  const e = await jamEvent({ jam_starts_at: hours(1), jam_ends_at: hours(5) });
  const org = await member(e, 'organizer');
  assert.equal((await org.client.send('PUT', `/api/events/${e}/jam-theme`, { title: 'COKGIZLITEMA', description: 'COKGIZLIACIKLAMA', revealAt: hours(1).toISOString() })).status, 204);
  assert.match(JSON.stringify((await org.client.get(`/api/events/${e}/jam`)).body), /COKGIZLITEMA/);
  const { slug } = await t.db.selectFrom('events').select('slug').where('id', '=', e).executeTakeFirstOrThrow();
  for (const role of ['participant', 'jury', 'instructor', 'assistant_instructor'] as const) {
    const u = await member(e, role);
    for (const path of ['jam', 'teams', 'trainings', 'audit', '']) assert.doesNotMatch(JSON.stringify((await u.client.get(`/api/events/${e}/${path}`)).body), /COKGIZLI/, `${role} ${path}`);
  }
  const pub = async () => JSON.stringify((await t.client().get(`/api/public/events/${slug}`)).body);
  assert.doesNotMatch(await pub(), /COKGIZLI/);
  assert.doesNotMatch(JSON.stringify((await org.client.get(`/api/events/${e}/audit`)).body), /COKGIZLI/);
  await t.db.updateTable('jam_themes').set({ reveal_at: hours(-0.001) }).where('event_id', '=', e).execute();
  assert.match(JSON.stringify((await (await member(e, 'participant')).client.get(`/api/events/${e}/jam`)).body), /COKGIZLITEMA/);
  assert.match(await pub(), /COKGIZLITEMA/);
  assert.equal((await org.client.send('PUT', `/api/events/${e}/jam-theme`, { title: 'Başka', description: '', revealAt: hours(3).toISOString() })).body.error.code, 'revealed');
});

test('KT-12 ayrılan veya taşınan üyenin yetkisi hemen düşer', async () => {
  const e = await jamEvent();
  const [a, b, c] = [await camper(e), await camper(e), await camper(e)], org = await member(e, 'organizer');
  const one = await team(e, a, b), two = await team(e, c);
  await b.client.post(`${one.url}/tasks`, { title: 'Ses', assigneeId: a.id });
  assert.equal((await a.client.get(one.url)).status, 200);
  assert.equal((await org.client.post(`/api/events/${e}/teams-move`, { userId: a.id, teamId: two.id, reason: '' })).status, 400);
  assert.equal((await org.client.post(`/api/events/${e}/teams-move`, { userId: a.id, teamId: two.id, reason: 'Denge için' })).status, 204);
  assert.equal((await a.client.get(one.url)).status, 403);
  assert.equal((await a.client.post(`${one.url}/devlogs`, { title: 'Sızdım', body: 'Eski takım' })).status, 403);
  assert.equal((await a.client.get(two.url)).status, 200);
  assert.equal((await b.client.get(one.url)).body.tasks[0].assigneeId, null);
  assert.equal((await a.client.post(`/api/events/${e}/leave`, { reason: 'Sağlık nedeniyle' })).status, 204);
  for (const path of [two.url, `/api/events/${e}/jam`, `/api/events/${e}/my-creative`]) assert.equal((await a.client.get(path)).status, 403, path);
  const admin = (await org.client.get(`/api/events/${e}/teams-admin`)).body;
  assert.deepEqual(admin.changes.map((x: any) => x.reason).sort(), ['Denge için', 'Sağlık nedeniyle']);
  // Rol başka bir yoldan silinse de üyelik veritabanında kapanır.
  await t.db.deleteFrom('role_assignments').where('user_id', '=', b.id).execute();
  assert.ok((await t.db.selectFrom('team_members').select('left_at').where('user_id', '=', b.id).executeTakeFirstOrThrow()).left_at);
  await assert.rejects(t.db.insertInto('team_members').values([one.id, two.id].map((id) => ({ team_id: id, event_id: e, user_id: c.id, category: 'programmer' as const }))).execute(), /team_members_active_idx/);
});

test('takım alanı: başka takım okuyamaz ve yazamaz, görev yalnızca üyeye verilir', async () => {
  const e = await jamEvent();
  const [a, b] = [await camper(e), await camper(e)], ins = await member(e, 'instructor');
  const one = await team(e, a), two = await team(e, b);
  assert.equal((await b.client.get(one.url)).status, 403);
  for (const [m, p, d] of [['PATCH', '', { name: 'Ele geçirildi', profile: '', repoUrl: '' }], ['POST', '/tasks', { title: 'x1', assigneeId: '' }], ['PUT', '/game', info], ['POST', '/support', { subject: 'abc', body: 'abcde' }]] as const) assert.equal((await b.client.send(m, one.url + p, d)).status, 403, p);
  assert.equal((await a.client.post(`${one.url}/tasks`, { title: 'Görev', assigneeId: b.id })).status, 400);
  await a.client.post(`${one.url}/tasks`, { title: 'Görev', assigneeId: a.id });
  const task = (await a.client.get(one.url)).body.tasks[0].id;
  assert.equal((await b.client.send('PUT', `${two.url}/tasks/${task}`, { title: 'Çalındı', assigneeId: '', status: 'done' })).status, 404, 'kendi takımı üzerinden başka takımın görevine ulaşamaz');
  await a.client.post(`${one.url}/support`, { subject: 'Derleme', body: 'Hata alıyoruz' });
  const s = (await ins.client.get(`/api/events/${e}/support`)).body[0];
  assert.equal((await ins.client.send('PATCH', `/api/events/${e}/support/${s.id}`, { status: 'resolved', resolution: '' })).status, 400);
  assert.equal((await ins.client.send('PATCH', `/api/events/${e}/support/${s.id}`, { status: 'resolved', resolution: 'Paketi güncelleyin' })).status, 204);
  assert.equal((await a.client.get(one.url)).body.support[0].resolution, 'Paketi güncelleyin');
});

test('KT-13 süre sonrası teslim engellenir; takıma özel uzatma yalnızca o takımı açar', async () => {
  const e = await jamEvent({ jam_ends_at: hours(0.5) });
  const [a, b] = [await camper(e), await camper(e)], org = await member(e, 'organizer');
  const one = await team(e, a), two = await team(e, b);
  for (const [u, x] of [[a, one], [b, two]] as const) { await u.client.send('PUT', `${x.url}/game`, info); assert.equal((await submit(u, x.url)).status, 204); }
  const first = (await a.client.get(one.url)).body.submissions[0].id;
  await t.db.updateTable('events').set({ jam_ends_at: hours(-0.001) }).where('id', '=', e).execute();
  assert.equal((await submit(a, one.url)).body.error.code, 'deadline_passed');
  assert.equal((await a.client.send('PUT', `${one.url}/game`, { ...info, name: 'Geç değişiklik' })).body.error.code, 'deadline_passed');
  assert.equal((await a.client.post(`${one.url}/submissions/${first}/final`)).body.error.code, 'deadline_passed');
  const { id: gameId } = await t.db.selectFrom('games').select('id').where('team_id', '=', one.id).executeTakeFirstOrThrow();
  await assert.rejects(t.db.insertInto('game_submissions').values({ game_id: gameId, version_no: 9, source_url: 'https://x', submitted_by: a.id }).execute(), /suresi disinda/);
  assert.equal((await org.client.post(`/api/events/${e}/extensions`, { teamId: one.id, newDeadline: hours(-1).toISOString(), reason: 'Elektrik kesintisi' })).status, 400);
  assert.equal((await org.client.post(`/api/events/${e}/extensions`, { teamId: one.id, newDeadline: hours(1).toISOString(), reason: 'Elektrik kesintisi' })).status, 204);
  assert.equal((await submit(a, one.url)).status, 204);
  assert.equal((await submit(b, two.url)).body.error.code, 'deadline_passed');
  await t.sendMail();
  assert.equal(t.mails.filter((m) => m.to === a.email && /Elektrik kesintisi/.test(m.text)).length, 1);
  assert.equal(t.mails.filter((m) => m.to === b.email).length, 0);
  const early = await jamEvent({ jam_starts_at: hours(1) });
  const u = await camper(early);
  assert.equal((await u.client.send('PUT', `${(await team(early, u)).url}/game`, info)).body.error.code, 'jam_not_started');
});

test('eş zamanlı teslimler ayrı sürüm numarası alır; kesinleştirilen sürüm jüriye gider', async () => {
  const e = await jamEvent();
  const [a, b] = [await camper(e), await camper(e)], jury = await member(e, 'jury');
  const x = await team(e, a, b);
  await a.client.send('PUT', `${x.url}/game`, info);
  const rs = await Promise.all([a, b, a, b].map((u) => submit(u, x.url)));
  assert.deepEqual(rs.map((r) => r.status), [204, 204, 204, 204]);
  const subs = (await a.client.get(x.url)).body.submissions;
  assert.deepEqual(subs.map((s: any) => s.versionNo), [4, 3, 2, 1]);
  assert.equal((await a.client.post(`${x.url}/submissions/${subs[2].id}/final`)).status, 204);
  assert.deepEqual((await jury.client.get(`/api/events/${e}/jury/games`)).body, { started: false, games: [] }, 'süre bitmeden jüri göremez');
  await t.db.updateTable('events').set({ jam_ends_at: hours(-0.001) }).where('id', '=', e).execute();
  assert.equal((await jury.client.get(`/api/events/${e}/jury/games`)).body.games[0].submission.versionNo, 2);
  assert.equal((await submit(a, x.url, null, { sourceUrl: '' })).status, 400);
});

test('KT-14 başka jürinin puanı değiştirilemez, onaylanan değerlendirme kilitlenir', async () => {
  const { e, teams } = await judged(1);
  const c = await criterion(e, 'Oynanış', 100);
  const [x, y] = [await member(e, 'jury'), await member(e, 'jury')];
  const url = `/api/events/${e}/jury/games/${teams[0].gameId}`;
  assert.equal((await x.client.send('PUT', url, { scores: { [c]: 11 }, feedback: '', submit: false })).status, 400);
  assert.equal((await x.client.send('PUT', url, { scores: { [c]: 9 }, feedback: 'x jürisinin gizli notu', submit: false })).status, 204);
  // İstekte başka jüri kimliği verilse de kayıt oturum sahibine yazılır.
  assert.equal((await y.client.send('PUT', url, { scores: { [c]: 1 }, feedback: 'y jürisinin yorumu', submit: true, juryId: x.id, jury_id: x.id })).status, 204);
  const mine = (await x.client.get(url)).body;
  assert.deepEqual([mine.scores[c], mine.feedback], [9, 'x jürisinin gizli notu']);
  assert.doesNotMatch(JSON.stringify((await y.client.get(url)).body), /gizli notu/);
  assert.equal((await y.client.send('PUT', url, { scores: { [c]: 10 }, feedback: 'Fikrimi değiştirdim', submit: true })).body.error.code, 'evaluation_locked');
  const row = await t.db.selectFrom('jury_evaluations').select('id').where('jury_id', '=', y.id).executeTakeFirstOrThrow();
  await assert.rejects(t.db.updateTable('jury_scores').set({ score: 10 }).where('evaluation_id', '=', row.id).execute(), /onaylanmis/);
  await assert.rejects(t.db.updateTable('jury_evaluations').set({ feedback: 'z' }).where('id', '=', row.id).execute(), /onaylanmis/);
  for (const role of ['organizer', 'participant', 'instructor'] as const) assert.equal((await (await member(e, role)).client.send('PUT', url, { scores: { [c]: 5 }, feedback: 'yetkisiz deneme', submit: true })).status, 403, role);
  const insider = await member(e, 'jury', 'participant');
  await t.db.insertInto('team_members').values({ team_id: teams[0].id, event_id: e, user_id: insider.id, category: 'programmer' }).execute();
  assert.equal((await insider.client.send('PUT', url, { scores: { [c]: 10 }, feedback: 'Kendi oyunum harika', submit: true })).status, 403);
});

test('KT-15 hatalı jüri ağırlıkları reddedilir, puanlama başlayınca kriterler kilitlenir', async () => {
  const { e, org, teams } = await judged(1);
  const save = (...w: number[]) => org.client.send('PUT', `/api/events/${e}/criteria/jury`, { criteria: w.map((weight, i) => ({ name: `Kriter ${i}`, minScore: 0, maxScore: 10, weight })) });
  for (const bad of [[50, 49], [60, 60], [100, 0], [150, -50]]) assert.equal((await save(...bad)).status, 400, bad.join());
  assert.equal((await save(70, 30)).status, 204);
  const jury = await member(e, 'jury');
  await jury.client.send('PUT', `/api/events/${e}/jury/games/${teams[0].gameId}`, { scores: {}, feedback: 'taslak', submit: false });
  assert.equal((await save(50, 50)).body.error.code, 'criteria_in_use');
});

test('sonuçlar: eksik değerlendirme uyarısı, hesaplama, ödüller ve planlanan zamanda açıklama', async () => {
  const { e, org, teams } = await judged(3);
  const [a, b] = [await criterion(e, 'Oynanış', 60), await criterion(e, 'Görsel', 40)];
  const [x, y] = [await member(e, 'jury'), await member(e, 'jury')];
  const rate = (u: User, i: number, p: number, q: number) => u.client.send('PUT', `/api/events/${e}/jury/games/${teams[i].gameId}`, { scores: { [a]: p, [b]: q }, feedback: 'Yeterince uzun geri bildirim', submit: true });
  await rate(x, 0, 5, 10); await rate(x, 1, 9, 4); await rate(x, 2, 2, 2); await rate(y, 0, 5, 10); await rate(y, 1, 9, 4);
  assert.equal((await org.client.get(`/api/events/${e}/jury-progress`)).body.missing, 1);
  assert.equal((await org.client.post(`/api/events/${e}/results`, {})).body.error.code, 'missing_evaluations');
  assert.equal((await org.client.send('PUT', `/api/events/${e}/awards`, { awards: [{ name: 'Birinci', kind: 'overall', place: 1 }, { name: 'En iyi görsel', kind: 'criterion', criterionId: b }, { name: 'Jüri özel', kind: 'special', winnerGameId: teams[2].gameId }] })).status, 204);
  assert.equal((await org.client.post(`/api/events/${e}/results`, { allowMissing: true })).status, 204);
  await rate(y, 2, 1, 1);
  assert.equal((await org.client.post(`/api/events/${e}/results/finalize`)).body.error.code, 'stale');
  await org.client.post(`/api/events/${e}/results`, {});
  const r = (await org.client.get(`/api/events/${e}/results`)).body;
  assert.deepEqual(r.results.map((g: any) => [g.name, g.rank, g.score]), [['Oyun 0', 2, 70], ['Oyun 1', 1, 70], ['Oyun 2', 3, 15]].sort((m, n) => (m[1] as number) - (n[1] as number)));
  assert.deepEqual(r.awards.map((w: any) => w.winner), ['Oyun 1', 'Oyun 0', 'Oyun 2']);
  assert.equal((await org.client.post(`/api/events/${e}/results/finalize`)).status, 204);
  const { slug } = await t.db.selectFrom('events').select('slug').where('id', '=', e).executeTakeFirstOrThrow();
  assert.equal((await t.client().get(`/api/public/events/${slug}/results`)).status, 404, 'sonuç tarihi gelmeden açıklanmaz');
  assert.deepEqual((await teams[0].user.client.get(teams[0].url)).body.feedback, []);
  await t.db.updateTable('events').set({ results_at: hours(-0.001) }).where('id', '=', e).execute();
  assert.equal((await t.client().get(`/api/public/events/${slug}/results`)).body.results[0].name, 'Oyun 1');
  const fb = (await teams[0].user.client.get(teams[0].url)).body.feedback;
  assert.deepEqual([fb.length, fb[0].score, Object.keys(fb[0])], [2, 70, ['text', 'score']], 'geri bildirimde jüri adı yer almaz');
  assert.equal((await org.client.post(`/api/events/${e}/results`, {})).body.error.code, 'finalized');
});

test('KT-23 HTML5 oyunu yalıtılmıştır: imzalı adres, kum havuzu ve kısıtlı kaynaklar', async () => {
  const e = await jamEvent();
  const u = await camper(e), org = await member(e, 'organizer'), out = await camper(e);
  const x = await team(e, u);
  await u.client.send('PUT', `${x.url}/game`, info);
  const zip = sampleZip([{ name: 'oyun/index.html', data: page }, { name: 'oyun/veri.wasm.br', data: 'x' }, { name: '__MACOSX/._a', data: 'x' }]);
  assert.equal((await submit(u, x.url, zip, { html5: true })).status, 204);
  const s = () => u.client.get(x.url).then((r) => r.body.submissions[0]);
  assert.equal((await s()).html5, 'pending');
  await t.extractGames();
  assert.equal((await s()).html5, 'ready', (await s()).html5Error);
  const { id } = await s();
  const { url } = (await u.client.get(`/api/events/${e}/submissions/${id}/play`)).body;
  assert.equal((await out.client.get(`/api/events/${e}/submissions/${id}/play`)).status, 403);
  const path = new URL(url).pathname;
  const get = (p: string, h = {}) => fetch(t.base + p, { headers: h });
  const res = await get(path);
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy')!;
  assert.match(csp, /^sandbox allow-scripts allow-pointer-lock;/);
  assert.doesNotMatch(csp, /allow-same-origin|allow-top-navigation|allow-popups|allow-forms/);
  assert.match(csp, new RegExp(`connect-src http://localhost:5173/oyna/${id}/ data: blob:;`), 'API adresine istek izni yok');
  assert.match(csp, /frame-ancestors http:\/\/localhost:5173$/);
  assert.equal((await get(path.replace('index.html', 'veri.wasm.br'))).headers.get('content-encoding'), 'br');
  for (const bad of [path.replace(/\.[\w-]{43}/, `.${'A'.repeat(43)}`), path.replace(/\/\d{10}\./, '/9999999999.'), path.replace('index.html', '..%2f..%2f..%2f..%2fpackage.json'), path.replace('index.html', '%2e%2e/%2e%2e/index.html'), `/oyna/${id}/index.html`]) assert.equal((await get(bad)).status, 404, bad);
  // Kum havuzundaki sayfanın kökeni "null" olur; çerez çalınsa bile yazma isteği reddedilir.
  assert.equal((await u.client.send('POST', `/api/events/${e}/leave`, { reason: 'Oyundan gelen istek' }, { origin: 'null' })).status, 403);
  await t.db.updateTable('events').set({ jam_ends_at: hours(-0.001) }).where('id', '=', e).execute();
  const { id: gameId } = await t.db.selectFrom('games').select('id').where('team_id', '=', x.id).executeTakeFirstOrThrow();
  assert.equal((await t.client().get(`/api/public/games/${gameId}/play`)).status, 404, 'onaysız oyun herkese açık değildir');
  assert.equal((await org.client.send('PUT', `/api/events/${e}/games/${gameId}/published`, { published: true })).status, 204);
  assert.equal((await t.client().get(`/api/public/games/${gameId}/play`)).status, 200);
});

test('zararlı oyun paketleri reddedilir ve dışarıya dosya yazamaz', async () => {
  const e = await jamEvent();
  const u = await camper(e), x = await team(e, u);
  await u.client.send('PUT', `${x.url}/game`, info);
  const index = { name: 'index.html', data: page };
  for (const [name, data] of [['ZIP değil', samplePdf(['x'])], ['yol kaçışı', sampleZip([index, { name: '../../kacis.html', data: 'x' }])], ['mutlak yol', sampleZip([index, { name: '/etc/kacis.html', data: 'x' }])], ['betik', sampleZip([index, { name: 'kur.bat', data: 'x' }])], ['index.html yok', sampleZip([{ name: 'a.js', data: 'x' }])], ['bozuk', Buffer.from('PK\x03\x04bozuk')]] as const)
    assert.equal((await submit(u, x.url, data, { html5: true })).body?.error.code, 'file_rejected', name);
  // Yüklemede geçen ama açarken yakalananlar: hata gösterilir, hiçbir dosya sunulmaz.
  for (const [data, message] of [[sampleZip([index, { name: 'baglanti.txt', data: '/etc/passwd', mode: 0o120777 }]), /sembolik/], [sampleZip([index, { name: 'sunucu.php', data: '<?php' }]), /izin yok/]] as const) {
    assert.equal((await submit(u, x.url, data, { html5: true })).status, 204);
    await t.extractGames();
    const s = (await u.client.get(x.url)).body.submissions[0];
    assert.equal(s.html5, 'failed');
    assert.match(s.html5Error, message);
    assert.equal(existsSync(`${t.app.get(FilesService, { strict: false }).root}/games/${s.id}`), false);
    assert.equal((await u.client.get(`/api/events/${e}/submissions/${s.id}/play`)).body.error.code, 'not_ready');
  }
  assert.equal((await submit(u, x.url, sampleZip([{ name: 'Oyun.exe', data: 'MZ' }]))).status, 204, 'masaüstü oyunu indirme olarak kabul edilir');
});

test('KT-24 eş zamanlı oylar tutarlı kalır; mükerrer ve kural dışı oy sayılmaz', async () => {
  const { e, org, teams } = await judged(2);
  const { settings } = (await org.client.get(`/api/events/${e}`)).body;
  const voting = (o: object) => org.client.send('PUT', `/api/events/${e}/settings`, { ...settings, voting: { enabled: true, startsAt: hours(-1).toISOString(), endsAt: hours(1).toISOString(), audience: 'all', ...o } });
  const voter = async () => { const u = await t.user(); await t.db.updateTable('users').set({ email_verified_at: new Date() }).where('id', '=', u.id).execute(); return u; };
  const [a, b] = teams.map((x) => x.gameId);
  const vote = (u: User, gameId: string) => u.client.post(`/api/events/${e}/vote`, { gameId });
  const one = await voter();
  assert.equal((await vote(one, a)).body.error.code, 'voting_closed');
  await voting({});
  assert.equal((await vote(one, a)).status, 404, 'yayınlanmamış oyuna oy verilemez');
  for (const g of [a, b]) await org.client.send('PUT', `/api/events/${e}/games/${g}/published`, { published: true });
  const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => vote(one, i % 2 ? a : b)));
  assert.ok(rs.every((r) => r.status === 204));
  const many = await Promise.all(Array.from({ length: 10 }, voter));
  await Promise.all(many.flatMap((u) => [vote(u, a), vote(u, a)]));
  const count = async () => { const { votes } = (await org.client.get(`/api/events/${e}/results`)).body; return votes.reduce((s: number, v: any) => s + v.votes, 0); };
  assert.equal(await count(), 11, '11 kişi, 32 istek, 11 oy');
  assert.equal((await vote(await t.user(), a)).body.error.code, 'email_unverified');
  await t.db.updateTable('users').set({ email_verified_at: new Date() }).where('id', '=', teams[0].user.id).execute();
  assert.equal((await vote(teams[0].user, a)).status, 403, 'kendi oyununa oy');
  assert.equal((await t.client().post(`/api/events/${e}/vote`, { gameId: a })).status, 401);
  assert.doesNotMatch(JSON.stringify((await t.client().get(`/api/public/events/${(await t.db.selectFrom('events').select('slug').where('id', '=', e).executeTakeFirstOrThrow()).slug}/vote`)).body), /votes/, 'ara sonuç gösterilmez');
  await voting({ audience: 'members' });
  assert.equal((await vote(await voter(), a)).status, 403);
  await voting({ endsAt: hours(-0.001).toISOString() });
  assert.equal((await vote(one, a)).body.error.code, 'voting_closed');
  assert.equal(await count(), 11);
});
