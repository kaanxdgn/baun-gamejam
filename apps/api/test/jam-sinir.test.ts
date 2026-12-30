import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Criterion, Role } from '@gj/shared';
import { sampleZip } from '../src/db/sample-zip';
import { rankGames } from '../src/jam/ranking';
import { startApp, type TestApp, unique } from './helpers';

/** Takım, teslim ve jüri kurallarının sınır durumları. */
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
let no = 400000000;
const jamEvent = (o: Record<string, unknown> = {}) => t.event({ status: 'published', description: 'Açıklama', location: 'Salon', contact_email: 'a@example.com', rules: 'Kurallar', application_starts_at: hours(-90), application_ends_at: hours(-80), training_starts_at: hours(-70), training_ends_at: hours(-60), jam_starts_at: hours(-2), jam_ends_at: hours(2), results_at: hours(48), programmer_quota: 100, designer_quota: 100, ...o });
const member = (e: string, ...roles: Role[]) => t.user({ roles: roles.map((r): [Role, string] => [r, e]) });
async function camper(e: string, category: 'programmer' | 'designer' = 'programmer'): Promise<User> {
  const u = await member(e, 'participant');
  const f = await t.db.insertInto('files').values({ owner_id: u.id, event_id: e, purpose: 'transcript', original_name: 'a.pdf', storage_key: unique('k'), mime_type: 'application/pdf', size_bytes: 1, sha256: Buffer.from('x') }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('applications').values({ event_id: e, user_id: u.id, full_name: 'Aday', student_no: String(++no), phone: '0', email: u.email, faculty_id: facultyId, department_id: departmentId, class_year: 1, gpa: 3, category, transcript_file_id: f.id, status: 'accepted' }).execute();
  return u;
}
async function team(e: string, ...members: User[]) {
  const { id } = await t.db.insertInto('teams').values({ event_id: e, name: unique('Takım') }).returning('id').executeTakeFirstOrThrow();
  await t.db.insertInto('team_members').values(members.map((m) => ({ team_id: id, event_id: e, user_id: m.id, category: 'programmer' as const }))).execute();
  return { id, url: `/api/events/${e}/teams/${id}` };
}
const info = { name: 'Oyun', description: 'Yeterince uzun açıklama', genre: '', engine: '', technologies: [], instructions: '', videoUrl: '' };
const sub = { notes: '', sourceUrl: 'https://github.com/a/b', downloadUrl: '' };
const submit = (u: User, url: string, data: Buffer | null = null, o: object = {}) => u.client.upload('POST', `${url}/submissions`, 'file', data && { data, name: 'oyun.zip', type: 'application/zip' }, { ...sub, ...o });
const criterion = (e: string, name: string, weight: number, max = 10, min = 0) => t.db.insertInto('evaluation_criteria').values({ event_id: e, scope: 'jury', name, weight, min_score: min, max_score: max }).returning('id').executeTakeFirstOrThrow().then((r) => r.id);
const endJam = (e: string) => t.db.updateTable('events').set({ jam_ends_at: hours(-1) }).where('id', '=', e).execute();
/** n takım, her biri bir teslim yapmış; süre bitmiş. */
async function judged(n: number) {
  const e = await jamEvent(), org = await member(e, 'organizer');
  const teams: { id: string; url: string; user: User; gameId: string }[] = [];
  for (let i = 0; i < n; i++) {
    const user = await camper(e), tm = await team(e, user);
    assert.equal((await user.client.send('PUT', `${tm.url}/game`, { ...info, name: `Oyun ${i}` })).status, 204);
    assert.equal((await submit(user, tm.url)).status, 204);
    teams.push({ ...tm, user, gameId: (await t.db.selectFrom('games').select('id').where('team_id', '=', tm.id).executeTakeFirstOrThrow()).id });
  }
  await endJam(e);
  return { e, org, teams };
}
const rate = (u: User, e: string, gameId: string, scores: Record<string, number>, submitted = true) => u.client.send('PUT', `/api/events/${e}/jury/games/${gameId}`, { scores, feedback: 'Yeterince uzun geri bildirim', submit: submitted });
const settings = async (org: User, e: string, part: object) => { const { settings: s } = (await org.client.get(`/api/events/${e}`)).body; assert.equal((await org.client.send('PUT', `/api/events/${e}/settings`, { ...s, ...part })).status, 204); };

test('yaratıcı girdi: adet azaltılınca eski fazla satırlar eksik girdiyi gizlemez', async () => {
  const e = await jamEvent(), org = await member(e, 'organizer'), a = await camper(e);
  assert.equal((await a.client.send('PUT', `/api/events/${e}/my-creative`, { values: { kavram: ['ada', 'deniz'], renk: ['#ff0000', '#00ff00'] } })).status, 204);
  const { creative } = (await org.client.get(`/api/events/${e}`)).body.settings;
  await settings(org, e, { creative: { ...creative, inputs: creative.inputs.map((i: any) => (i.key === 'kavram' ? { ...i, count: 1 } : i)) } });
  const p = (await org.client.get(`/api/events/${e}/creative-progress`)).body;
  assert.deepEqual([p.required, p.people[0].filled], [4, 3], 'cümle boş, 3 / 4 görünmeli');
});

test('kopyalanan etkinlikte geçen yılın girdi ve oylama tarihleri kalmaz', async () => {
  const src = await jamEvent(), org = await member(src, 'organizer'), admin = await t.user({ roles: [['system_admin', null]] });
  const { creative } = (await org.client.get(`/api/events/${src}`)).body.settings;
  await settings(org, src, { creative: { deadline: hours(-9).toISOString(), inputs: [{ ...creative.inputs[0], count: 3 }] }, voting: { enabled: true, startsAt: hours(-8).toISOString(), endsAt: hours(-7).toISOString(), audience: 'members' } });
  const { id } = (await admin.client.post('/api/events', { name: 'Yeni yıl kampı', year: 2030, copyFromId: src })).body;
  const next = (await admin.client.get(`/api/events/${id}`)).body.settings;
  assert.deepEqual([next.creative.deadline, next.creative.inputs[0].count, next.voting], [null, 3, { enabled: false, startsAt: null, endsAt: null, audience: 'members' }]);
});

test('takım önerisi: kural değiştiyse eski öneri uygulanamaz', async () => {
  const e = await jamEvent({ jam_starts_at: hours(5), jam_ends_at: hours(9) }), org = await member(e, 'organizer');
  for (let i = 0; i < 4; i++) await camper(e);
  await settings(org, e, { teams: { count: 2, programmers: 2, designers: 0 } });
  const g = (await org.client.post(`/api/events/${e}/teams-generate`)).body;
  await settings(org, e, { teams: { count: 1, programmers: 4, designers: 0 } });
  assert.equal((await org.client.post(`/api/events/${e}/teams-apply`, { generationId: g.id, reason: '' })).body?.error.code, 'stale');
});

test('takıma süre, çalışma alanı veya ekipman verilmişse yeniden kurma anlaşılır biçimde durur', async () => {
  const e = await jamEvent({ jam_starts_at: hours(5), jam_ends_at: hours(9) }), org = await member(e, 'organizer');
  for (let i = 0; i < 4; i++) await camper(e);
  await settings(org, e, { teams: { count: 2, programmers: 2, designers: 0 } });
  const make = async () => (await org.client.post(`/api/events/${e}/teams-generate`)).body;
  assert.equal((await org.client.post(`/api/events/${e}/teams-apply`, { generationId: (await make()).id, reason: '' })).status, 204);
  const g = await make();
  const [one] = (await org.client.get(`/api/events/${e}/teams`)).body;
  assert.equal((await org.client.post(`/api/events/${e}/extensions`, { teamId: one.id, newDeadline: hours(10).toISOString(), reason: 'Geç başlayacaklar' })).status, 204);
  const r = await org.client.post(`/api/events/${e}/teams-apply`, { generationId: g.id, reason: 'Yeniden karıştır' });
  assert.equal(r.body.error.code, 'teams_in_use');
  assert.match(r.body.error.message, /özel süre/);
  assert.equal((await org.client.post(`/api/events/${e}/teams`, { name: 'Boş takım' })).status, 204);
  const empty = (await org.client.get(`/api/events/${e}/teams`)).body.find((x: any) => x.name === 'Boş takım');
  await t.db.insertInto('workspaces').values({ event_id: e, name: 'Masa 1', team_id: empty.id }).execute();
  const del = await org.client.send('DELETE', `/api/events/${e}/teams/${empty.id}`);
  assert.deepEqual([del.body.error.code, /çalışma alanı/.test(del.body.error.message)], ['teams_in_use', true]);
});

test('ödül bir kritere bağlıyken kriterleri düzenleme anlaşılır sonuç verir', async () => {
  const e = await jamEvent(), org = await member(e, 'organizer');
  const save = (w: number[]) => org.client.send('PUT', `/api/events/${e}/criteria/jury`, { criteria: w.map((weight, i) => ({ name: `Kriter ${i}`, minScore: 0, maxScore: 10, weight })) });
  assert.equal((await save([70, 30])).status, 204);
  const [c] = (await org.client.get(`/api/events/${e}/criteria/jury`)).body;
  assert.equal((await org.client.send('PUT', `/api/events/${e}/awards`, { awards: [{ name: 'En iyi', kind: 'criterion', criterionId: c.id }] })).status, 204);
  assert.equal((await save([60, 40])).status, 204);
  const [again] = (await org.client.get(`/api/events/${e}/criteria/jury`)).body;
  assert.notEqual(again.id, c.id);
  assert.equal((await org.client.get(`/api/events/${e}/results`)).body.awards[0].criterionId, again.id, 'ödül yeni satıra bağlanır');
  const gone = await org.client.send('PUT', `/api/events/${e}/criteria/jury`, { criteria: [{ name: 'Bambaşka', minScore: 0, maxScore: 10, weight: 100 }] });
  assert.equal(gone.body.error.code, 'criterion_in_award');
  assert.match(gone.body.error.message, /“En iyi” ödülü “Kriter 0”/);
});

test('jüri başlayınca yarışma bitişi etkinlik formundan da ileri alınamaz', async () => {
  const { e, org, teams } = await judged(1), c = await criterion(e, 'Oynanış', 100), j = await member(e, 'jury');
  assert.equal((await rate(j, e, teams[0].gameId, { [c]: 5 })).status, 204);
  const ev = (await org.client.get(`/api/events/${e}`)).body;
  const patch = (o: object) => org.client.send('PATCH', `/api/events/${e}`, { ...ev, ...o });
  assert.equal((await patch({ jamEndsAt: hours(3).toISOString() })).body?.error.code, 'jury_started');
  assert.equal((await submit(teams[0].user, teams[0].url)).body?.error.code, 'deadline_passed');
  assert.equal((await patch({ tagline: 'Yeni slogan' })).status, 204, 'diğer bilgiler düzenlenebilir');
});

test('yayındaki oyunun süresi, onay geri çekilmeden uzatılamaz', async () => {
  const { e, org, teams } = await judged(1);
  assert.equal((await org.client.send('PUT', `/api/events/${e}/games/${teams[0].gameId}/published`, { published: true })).status, 204);
  const extend = () => org.client.post(`/api/events/${e}/extensions`, { teamId: teams[0].id, newDeadline: hours(1).toISOString(), reason: 'Elektrik kesintisi' });
  assert.equal((await extend()).body?.error.code, 'game_published');
  assert.equal((await org.client.send('PUT', `/api/events/${e}/games/${teams[0].gameId}/published`, { published: false })).status, 204);
  assert.equal((await extend()).status, 204);
});

test('son tarihten sonra takım deposu değiştirilemez', async () => {
  const { teams: [a] } = await judged(1);
  const patch = (o: object) => a.user.client.send('PATCH', a.url, { name: 'Yeni ad', profile: '', repoUrl: '', ...o });
  assert.equal((await patch({})).status, 204);
  assert.equal((await patch({ repoUrl: 'https://github.com/baska/depo' })).body?.error.code, 'deadline_passed');
});

test('kilit beklerken süre dolarsa teslim kabul edilmez', async () => {
  const e = await jamEvent(), a = await camper(e), x = await team(e, a);
  await a.client.send('PUT', `${x.url}/game`, info);
  const end = new Date(Date.now() + 700);
  await t.db.updateTable('events').set({ jam_ends_at: end }).where('id', '=', e).execute();
  let late: Promise<{ status: number; body: any }>;
  await t.db.transaction().execute(async (trx) => {
    await trx.selectFrom('events').select('id').where('id', '=', e).forUpdate().execute();
    late = submit(a, x.url);
    await new Promise((ok) => setTimeout(ok, 1100));
  });
  assert.equal((await late!).body?.error.code, 'deadline_passed');
});

test('çıkar çatışması: jüri kendi takımının oyununu değerlendirmez, eksik de sayılmaz', async () => {
  const { e, org, teams } = await judged(2), c = await criterion(e, 'Oynanış', 100);
  const j = await member(e, 'jury', 'participant');
  await t.db.insertInto('team_members').values({ team_id: teams[0].id, event_id: e, user_id: j.id, category: 'programmer', left_at: new Date() }).execute();
  const other = await member(e, 'jury');
  assert.equal((await rate(j, e, teams[0].gameId, { [c]: 10 })).status, 403);
  const own = (await j.client.get(`/api/events/${e}/jury/games/${teams[0].gameId}`)).body;
  assert.equal(own.canEdit, false);
  assert.equal(own.conflict, true);
  for (const x of teams) assert.equal((await rate(other, e, x.gameId, { [c]: 5 })).status, 204);
  assert.equal((await rate(j, e, teams[1].gameId, { [c]: 5 })).status, 204);
  assert.equal((await org.client.get(`/api/events/${e}/jury-progress`)).body.missing, 0);
  assert.equal((await org.client.post(`/api/events/${e}/results`, {})).status, 204);
});

test('hesaplamadan sonra eşitlik kuralı değişirse sonuç yeniden hesaplanmadan kesinleşmez', async () => {
  const { e, org, teams } = await judged(2);
  const [a, b] = [await criterion(e, 'Oynanış', 60), await criterion(e, 'Görsel', 40)], j = await member(e, 'jury');
  await rate(j, e, teams[0].gameId, { [a]: 5, [b]: 10 }); await rate(j, e, teams[1].gameId, { [a]: 9, [b]: 4 });
  assert.equal((await org.client.post(`/api/events/${e}/results`, {})).status, 204);
  await settings(org, e, { jury: { tieBreak: 'shared' } });
  assert.equal((await org.client.post(`/api/events/${e}/results/finalize`)).body?.error.code, 'stale');
  await org.client.post(`/api/events/${e}/results`, {});
  assert.equal((await org.client.post(`/api/events/${e}/results/finalize`)).status, 204);
  assert.deepEqual((await org.client.get(`/api/events/${e}/results`)).body.results.map((r: any) => r.rank), [1, 1]);
});

test('kriter ödülünde eşitlik kayan nokta gürültüsüyle değil genel sırayla çözülür', async () => {
  // Görsel ortalamaları eşit (2, 3, 1 ile 1, 2, 3); Oyun 0 genelde önde.
  for (const [p, q] of [[[2, 3, 1], [1, 2, 3]], [[1, 2, 3], [2, 3, 1]], [[3, 6, 1], [1, 3, 6]], [[1, 3, 6], [3, 6, 1]], [[7, 1, 2], [1, 2, 7]], [[1, 2, 7], [7, 1, 2]]]) {
    const { e, org, teams } = await judged(2);
    const [a, b] = [await criterion(e, 'Oynanış', 60), await criterion(e, 'Görsel', 40)];
    for (let i = 0; i < 3; i++) { const j = await member(e, 'jury'); await rate(j, e, teams[0].gameId, { [a]: 9, [b]: p[i] }); await rate(j, e, teams[1].gameId, { [a]: 3, [b]: q[i] }); }
    await org.client.send('PUT', `/api/events/${e}/awards`, { awards: [{ name: 'En iyi görsel', kind: 'criterion', criterionId: b }] });
    await org.client.post(`/api/events/${e}/results`, {});
    assert.equal((await org.client.get(`/api/events/${e}/results`)).body.awards[0].winner, 'Oyun 0', `${p} / ${q}`);
  }
});

test('HTML5: büyük harfli Index.html ve tek harfli alt klasör doğru açılır', async () => {
  const e = await jamEvent(), u = await camper(e), x = await team(e, u);
  await u.client.send('PUT', `${x.url}/game`, info);
  const open = async (files: { name: string; data: string }[]) => {
    assert.equal((await submit(u, x.url, sampleZip(files), { html5: true })).status, 204);
    await t.extractGames();
    const [s] = (await u.client.get(x.url)).body.submissions;
    assert.equal(s.html5, 'ready', s.html5Error);
    const { url } = (await u.client.get(`/api/events/${e}/submissions/${s.id}/play`)).body;
    const r = await fetch(t.base + new URL(url).pathname);
    return [r.status, await r.text()];
  };
  assert.deepEqual(await open([{ name: 'Oyun/Index.html', data: 'BÜYÜK' }]), [200, 'BÜYÜK']);
  assert.deepEqual(await open([{ name: 'a/index.html', data: 'ALT' }, { name: 'index.html', data: 'KÖK' }]), [200, 'KÖK']);
});

/** Koddan bağımsız hesap: kesirli sayı yerine tam sayılarla (BigInt) ve ikili karşılaştırmayla sıra bulur. */
function byHand(scores: number[][][], criteria: { name: string; weight: number; min: number; max: number }[], tieBreak: string) {
  const cents = (n: number) => BigInt(Math.round(n * 100));
  const span = criteria.reduce((p, c) => p * cents(c.max - c.min), 1n);
  const share = (game: number[][], k: number) => game.reduce((s, juror) => s + cents(juror[k] - criteria[k].min) * (span / cents(criteria[k].max - criteria[k].min)), 0n);
  const total = (game: number[][]) => criteria.reduce((s, c, k) => s + share(game, k) * cents(c.weight), 0n);
  const order = criteria.map((_, k) => k).sort((a, b) => criteria[b].weight - criteria[a].weight || (criteria[a].name < criteria[b].name ? -1 : 1));
  const beats = (a: number[][], b: number[][]) => {
    if (total(a) !== total(b)) return total(a) > total(b);
    if (tieBreak === 'shared') return false;
    const k = order.find((i) => share(a, i) !== share(b, i));
    return k !== undefined && share(a, k) > share(b, k);
  };
  return scores.map((g) => 1 + scores.filter((o) => beats(o, g)).length);
}
test('sıralama, tam sayılarla yapılan bağımsız hesapla 3000 rastgele yarışmada aynıdır', () => {
  const pick = <T,>(l: T[]) => l[Math.floor(Math.random() * l.length)];
  let ties = 0;
  for (let n = 0; n < 3000; n++) {
    const weights = pick([[60, 40], [50, 50], [40, 30, 30], [33.33, 33.33, 33.34], [25, 25, 25, 25], [100]]);
    const criteria = weights.map((weight, i) => ({ id: `k${i}`, name: `K${i}`, weight, ...pick([{ min: 0, max: 10 }, { min: 1, max: 5 }, { min: 0, max: 100 }]) }));
    const step = pick([1, 1, 0.5]), jurors = 1 + Math.floor(Math.random() * 5);
    const scores = Array.from({ length: 6 }, () => Array.from({ length: jurors }, () => criteria.map((c) => Math.min(c.max, c.min + Math.floor(Math.random() * 5) * step))));
    for (const tieBreak of ['criteria', 'shared'] as const) {
      const entries = scores.map((g, i) => ({ id: String(i), name: `Oyun ${i}`, evaluations: g.map((j) => { const parts = Object.fromEntries(criteria.map((c, k) => [c.id, (j[k] - c.min) / (c.max - c.min)])); return { parts, total: criteria.reduce((s, c) => s + parts[c.id] * c.weight, 0) }; }) }));
      const mine = rankGames(entries, criteria as unknown as Criterion[], tieBreak);
      const expected = byHand(scores, criteria, tieBreak);
      ties += expected.length - new Set(expected).size;
      assert.deepEqual(scores.map((_, i) => mine.find((r) => r.id === String(i))!.rank), expected, JSON.stringify({ tieBreak, criteria, scores }));
    }
  }
  assert.ok(ties > 100, `eşitlik yeterince denenmedi: ${ties}`);
});
test('uçtan uca sıralama elle hesapla aynıdır: farklı aralık, küsuratlı puan ve ağırlık', async () => {
  const { e, org, teams } = await judged(5);
  const criteria = [{ name: 'Oynanış', weight: 37.5, min: 0, max: 10 }, { name: 'Görsel', weight: 37.5, min: 1, max: 5 }, { name: 'Teknik', weight: 25, min: 0, max: 100 }];
  const ids: string[] = [];
  for (const c of criteria) ids.push(await criterion(e, c.name, c.weight, c.max, c.min));
  // Oyun 0 ile 1 toplamda eşit, Görsel ayırır; 2 ile 3 her kriterde eşit.
  const scores = [[[8, 3, 50], [6, 4, 70]], [[5.5, 4, 50], [3.5, 5, 70]], [[7.25, 4, 33.3], [5, 2, 61]], [[5, 2, 61], [7.25, 4, 33.3]], [[0, 1, 0], [10, 5, 100]]];
  const jurors = [await member(e, 'jury'), await member(e, 'jury')];
  for (const [g, rows] of scores.entries()) for (const [j, row] of rows.entries()) assert.equal((await rate(jurors[j], e, teams[g].gameId, Object.fromEntries(row.map((v, k) => [ids[k], v])))).status, 204);
  assert.equal((await org.client.post(`/api/events/${e}/results`, {})).status, 204);
  const { results } = (await org.client.get(`/api/events/${e}/results`)).body;
  // 0: 0,7*37,5 + 0,625*37,5 + 0,6*25 = 64,6875. 1: 0,45*37,5 + 0,875*37,5 + 15 = 64,6875. 2 ve 3: 22,96875 + 18,75 + 11,7875 = 53,50625. 4: 50.
  assert.deepEqual(results.map((r: any) => [r.name, r.rank, r.score]), [['Oyun 1', 1, 64.69], ['Oyun 0', 2, 64.69], ['Oyun 2', 3, 53.51], ['Oyun 3', 3, 53.51], ['Oyun 4', 5, 50]]);
  assert.deepEqual(teams.map((x) => results.find((r: any) => r.gameId === x.gameId).rank), byHand(scores, criteria, 'criteria'));
  assert.match(results[0].note, /Görsel/);
  assert.equal(results[2].note, 'Sırayı paylaşıyor');
});
