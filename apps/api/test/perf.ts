import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import autocannon from 'autocannon';
import { sql } from 'kysely';
import { hmac, newToken, sha256 } from '../src/common/crypto';
import { API_ROOT } from '../src/config';
import { createDatabase, type Database } from '../src/db/database';
import { samplePdf } from '../src/db/sample-pdf';
import { sampleGame } from '../src/db/sample-zip';
import { resetTestDatabase } from './run';

const PORT = 3200, BASE = `http://127.0.0.1:${PORT}`, SECRET = 'performans-olcumu-icin-gecici-anahtar-0123456789';
const SECONDS = Number(process.env.PERF_SECONDS ?? 8), CONNECTIONS = 50;

/** Yaklaşık on yıllık kullanım: 5.000 hesap, 12 etkinlik, 4.800 başvuru, 24.000 paylaşım, 100.000 bildirim, 200.000 denetim kaydı. */
async function fill(db: Database) {
  const run = (q: ReturnType<typeof sql>) => q.execute(db);
  await run(sql`INSERT INTO faculties (name) SELECT 'Fakülte ' || i FROM generate_series(1, 8) i`);
  await run(sql`INSERT INTO departments (faculty_id, name) SELECT id, 'Bölüm ' || i FROM faculties, generate_series(1, 5) i`);
  await run(sql`INSERT INTO users (email, full_name, password_hash, status, email_verified_at) SELECT 'kisi' || i || '@ogr.balikesir.edu.tr', 'Kişi ' || i, 'x', 'active', now() FROM generate_series(1, 5000) i`);
  await run(sql`INSERT INTO events (slug, name, year, description, location, status, published_at, programmer_quota, designer_quota, application_starts_at, application_ends_at, training_starts_at, training_ends_at, jam_starts_at, jam_ends_at, results_at, results_finalized_at)
    SELECT 'etkinlik-' || i, 'Etkinlik ' || i, 2015 + i, repeat('Açıklama ', 60), 'Kampüs', 'published', now(), 400, 400, now() - interval '100 day', CASE WHEN i = 12 THEN now() + interval '5 day' ELSE now() - interval '80 day' END, now() - interval '70 day', now() - interval '60 day', now() - interval '50 day', CASE WHEN i = 12 THEN now() + interval '5 day' ELSE now() - interval '48 day' END, CASE WHEN i = 12 THEN now() + interval '6 day' ELSE now() - interval '40 day' END, CASE WHEN i = 12 THEN NULL ELSE now() END FROM generate_series(1, 12) i`);
  await run(sql`INSERT INTO event_themes (event_id) SELECT id FROM events`);
  await run(sql`INSERT INTO evaluation_criteria (event_id, scope, name, weight, sort_order) SELECT e.id, s.scope, k.name, k.w, k.o FROM events e, (VALUES ('application'::criterion_scope), ('jury')) s(scope), (VALUES ('A', 50, 1), ('B', 30, 2), ('C', 20, 3)) k(name, w, o)`);
  await run(sql`CREATE TEMP TABLE people AS SELECT id, email, full_name, row_number() OVER (ORDER BY email) AS n FROM users`);
  await run(sql`CREATE TEMP TABLE ev AS SELECT id, row_number() OVER (ORDER BY year) AS k FROM events`);
  await run(sql`INSERT INTO files (owner_id, event_id, purpose, visibility, original_name, storage_key, mime_type, size_bytes, sha256) SELECT p.id, ev.id, 'transcript', 'private', 't.pdf', ev.k || '-' || p.n || '.pdf', 'application/pdf', 1000, 'x' FROM ev JOIN people p ON p.n BETWEEN (ev.k - 1) * 350 + 1 AND (ev.k - 1) * 350 + 400`);
  await run(sql`INSERT INTO applications (event_id, user_id, full_name, student_no, phone, email, faculty_id, department_id, class_year, gpa, category, transcript_file_id, status, created_at)
    SELECT f.event_id, p.id, p.full_name, (2100000000 + p.n)::text, '0500', p.email, d.faculty_id, d.id, 1 + p.n % 4, 2 + (p.n % 20) / 10.0, CASE WHEN p.n % 3 = 0 THEN 'designer' ELSE 'programmer' END::participant_category, f.id, CASE WHEN p.n % 2 = 0 THEN 'accepted' WHEN p.n % 5 = 0 THEN 'rejected' ELSE 'submitted' END::application_status, now() - (p.n % 20) * interval '1 day'
    FROM files f JOIN people p ON p.id = f.owner_id JOIN (SELECT id, faculty_id, row_number() OVER () AS r FROM departments) d ON d.r = 1 + p.n % 40`);
  await run(sql`INSERT INTO role_assignments (user_id, role, event_id) SELECT user_id, 'participant', event_id FROM applications WHERE status = 'accepted'`);
  await run(sql`INSERT INTO role_assignments (user_id, role, event_id) SELECT p.id, r.role::role_name, ev.id FROM ev, (VALUES ('organizer', 4990), ('organizer', 4991), ('instructor', 4992), ('jury', 4993), ('jury', 4994)) r(role, n) JOIN people p ON p.n = r.n`);
  await run(sql`INSERT INTO application_reviews (application_id, reviewer_id) SELECT a.id, p.id FROM applications a JOIN people p ON p.n IN (4990, 4991)`);
  await run(sql`INSERT INTO application_scores (review_id, criterion_id, score) SELECT r.id, c.id, (random() * 10)::numeric(4, 2) FROM application_reviews r JOIN applications a ON a.id = r.application_id JOIN evaluation_criteria c ON c.event_id = a.event_id AND c.scope = 'application'`);
  await run(sql`INSERT INTO trainings (event_id, title, starts_at, ends_at) SELECT ev.id, 'Eğitim ' || i, now() - (70 - i) * interval '1 day', now() - (70 - i) * interval '1 day' + interval '2 hour' FROM ev, generate_series(1, 8) i`);
  await run(sql`INSERT INTO attendance_sessions (training_id, label, starts_at, late_after, closes_at, processed_at) SELECT id, 'Giriş', starts_at, starts_at, ends_at, now() FROM trainings`);
  await run(sql`INSERT INTO attendance_records (session_id, user_id, status, source) SELECT s.id, r.user_id, CASE WHEN random() < 0.85 THEN 'present' ELSE 'absent' END::attendance_status, 'qr' FROM attendance_sessions s JOIN trainings t ON t.id = s.training_id JOIN role_assignments r ON r.event_id = t.event_id AND r.role = 'participant'`);
  await run(sql`INSERT INTO teams (event_id, name) SELECT ev.id, 'Takım ' || i FROM ev, generate_series(1, 60) i`);
  await run(sql`INSERT INTO team_members (team_id, event_id, user_id, category) SELECT t.id, t.event_id, m.user_id, 'programmer' FROM (SELECT id, event_id, row_number() OVER (PARTITION BY event_id ORDER BY name) - 1 AS k FROM teams) t JOIN (SELECT user_id, event_id, row_number() OVER (PARTITION BY event_id ORDER BY user_id) - 1 AS k FROM role_assignments WHERE role = 'participant') m ON m.event_id = t.event_id AND m.k / 3 = t.k`);
  await run(sql`INSERT INTO games (event_id, team_id, slug, name, description, published_at) SELECT event_id, id, 'oyun-' || row_number() OVER (PARTITION BY event_id ORDER BY name), 'Oyun ' || name, repeat('Oyun tanıtımı. ', 20), now() FROM teams`);
  await run(sql`ALTER TABLE game_submissions DISABLE TRIGGER game_submissions_window`);
  await run(sql`INSERT INTO game_submissions (game_id, version_no, submitted_by, download_url, submitted_at) SELECT g.id, 1, (SELECT user_id FROM team_members WHERE team_id = g.team_id LIMIT 1), 'https://example.com', now() - interval '49 day' FROM games g JOIN events e ON e.id = g.event_id WHERE e.slug <> 'etkinlik-12'`);
  await run(sql`ALTER TABLE game_submissions ENABLE TRIGGER game_submissions_window`);
  await run(sql`INSERT INTO files (owner_id, event_id, purpose, visibility, original_name, storage_key, mime_type, size_bytes, sha256) SELECT (SELECT id FROM people WHERE n = 1 + i % 4000), ev.id, 'media', 'event', 'f.webp', 'm-' || ev.k || '-' || i, 'image/webp', 200000, 'x' FROM ev, generate_series(1, 2000) i`);
  await run(sql`INSERT INTO media_posts (event_id, author_id, file_id, media_type, caption, is_public, width, height, created_at) SELECT event_id, owner_id, id, 'image', 'Fotoğraf', random() < 0.8, 1600, 1067, now() - random() * interval '60 day' FROM files WHERE purpose = 'media'`);
  await run(sql`INSERT INTO media_likes (post_id, user_id) SELECT m.id, p.id FROM media_posts m JOIN LATERAL (SELECT id FROM people WHERE n BETWEEN 1 + abs(hashtext(m.id::text)) % 4900 AND 5 + abs(hashtext(m.id::text)) % 4900) p ON true`);
  await run(sql`INSERT INTO media_comments (post_id, author_id, body) SELECT id, author_id, 'Yorum' FROM media_posts, generate_series(1, 2)`);
  await run(sql`INSERT INTO notifications (user_id, kind, title, body, created_at, read_at) SELECT p.id, 'announcement', 'Bildirim ' || i, 'Metin', now() - i * interval '1 day', CASE WHEN i > 3 THEN now() END FROM people p, generate_series(1, 20) i`);
  await run(sql`INSERT INTO audit_logs (actor_id, event_id, action, created_at) SELECT (SELECT id FROM people WHERE n = 1 + i % 5000), (SELECT id FROM ev WHERE k = 1 + i % 12), 'auth.login', now() - (i % 1000) * interval '1 hour' FROM generate_series(1, 200000) i`);
  await run(sql`ANALYZE`);
}

async function session(db: Database, userId: string) {
  const token = newToken();
  const { id } = await db.insertInto('sessions').values({ user_id: userId, token_hash: sha256(token), expires_at: new Date(Date.now() + 3600_000) }).returning('id').executeTakeFirstOrThrow();
  return { cookie: `session=${token}`, 'x-csrf-token': hmac(SECRET, `csrf:${id}`), origin: 'http://localhost:5173' };
}
async function serve(url: string, uploads: string, cacheSeconds: number): Promise<ChildProcess> {
  const p = spawn(process.execPath, [join(API_ROOT, 'dist/src/main.js')], { stdio: 'ignore', env: { ...process.env, NODE_ENV: 'development', PORT: String(PORT), DATABASE_URL: url, APP_URL: 'http://localhost:5173', APP_SECRET: SECRET, SMTP_URL: '', UPLOAD_DIR: uploads, RATE_LIMIT_PER_MINUTE: '1000000', PUBLIC_CACHE_SECONDS: String(cacheSeconds) } });
  for (let i = 0; i < 100; i++) { if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return p; await new Promise((ok) => setTimeout(ok, 100)); }
  throw new Error('Sunucu açılmadı');
}
interface Row { name: string; rps: number; p50: number; p95: number; p99: number; errors: number }
async function hit(name: string, path: string, headers: Record<string, string> = {}): Promise<Row> {
  await autocannon({ url: BASE + path, connections: 10, duration: 1, headers });
  // autocannon p95 vermez; p97,5 daha sıkı bir sınır olduğu için onun yerine o yazılır.
  const r = await autocannon({ url: BASE + path, connections: CONNECTIONS, duration: SECONDS, headers });
  return { name, rps: Math.round(r.requests.average), p50: r.latency.p50, p95: r.latency.p97_5, p99: r.latency.p99, errors: r.non2xx + r.errors + r.timeouts };
}
/** Hepsi aynı anda gönderilir; her birinin süresi ayrı ölçülür. */
async function burst(name: string, jobs: (() => Promise<number>)[], ok: number): Promise<Row & { statuses: Record<string, number> }> {
  const times: number[] = [], statuses: Record<string, number> = {};
  const started = performance.now();
  await Promise.all(jobs.map(async (j) => { const t = performance.now(); const s = await j().catch(() => 0); times.push(performance.now() - t); statuses[s] = (statuses[s] ?? 0) + 1; }));
  times.sort((a, b) => a - b);
  const at = (q: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))]);
  return { name, rps: Math.round((jobs.length / (performance.now() - started)) * 1000), p50: at(0.5), p95: at(0.975), p99: at(0.99), errors: jobs.length - (statuses[ok] ?? 0), statuses };
}

async function main() {
  const url = await resetTestDatabase();
  const db = createDatabase(url);
  const uploads = mkdtempSync(join(tmpdir(), 'gj-perf-'));
  console.log('Veri hazırlanıyor');
  // Geçici tablolar tek bağlantıda yaşar.
  await db.connection().execute(async (c) => { await sql`SET statement_timeout = 0`.execute(c); await fill(c as Database); });
  const event = await db.selectFrom('events').select('id').where('slug', '=', 'etkinlik-12').executeTakeFirstOrThrow();
  const id = async (n: number) => (await db.selectFrom('users').select('id').where('email', '=', `kisi${n}@ogr.balikesir.edu.tr`).executeTakeFirstOrThrow()).id;
  const organizer = await session(db, (await db.selectFrom('role_assignments').select('user_id').where('event_id', '=', event.id).where('role', '=', 'organizer').executeTakeFirstOrThrow()).user_id);
  const participant = await session(db, (await db.selectFrom('team_members').select('user_id').where('event_id', '=', event.id).executeTakeFirstOrThrow()).user_id);
  // Etkinlik 3'te teslim süresi bitmiştir, jüri bütün oyunları görür.
  const judged = await db.selectFrom('events').select('id').where('slug', '=', 'etkinlik-3').executeTakeFirstOrThrow();
  const jury = await session(db, (await db.selectFrom('role_assignments').select('user_id').where('event_id', '=', judged.id).where('role', '=', 'jury').executeTakeFirstOrThrow()).user_id);
  const admin = await id(17);
  await db.insertInto('role_assignments').values({ user_id: admin, role: 'system_admin' }).execute();
  const adminHeaders = await session(db, admin);
  const only = process.env.PERF_ONLY;
  const plans: [string, string, Record<string, string>?][] = [
    ['Ana sayfa verisi', '/api/public/events'], ['Etkinlik sayfası', '/api/public/events/etkinlik-3'], ['Oyun listesi (60 oyun)', '/api/public/events/etkinlik-3/games'], ['Galeri (2.000 paylaşım)', '/api/public/events/etkinlik-3/media'], ['Arşiv ve oyun araması', '/api/public/archive?q=oyun'],
    ['Oturum bilgisi', '/api/auth/me', participant], ['Bildirimler (100.000 kayıt)', '/api/notifications', participant], ['Üye galerisi', '/api/public/events/etkinlik-12/media', participant], ['Yarışma sayfası', `/api/events/${event.id}/jam`, participant],
    ['Başvuru listesi (puanlı, sıralı)', `/api/events/${event.id}/applications?sort=gpa&dir=desc`, organizer], ['Başvuru araması', `/api/events/${event.id}/applications?search=${encodeURIComponent('Kişi 39')}`, organizer], ['Başvuru raporu', `/api/events/${event.id}/reports/applications`, organizer], ['Devam raporu', `/api/events/${event.id}/reports/training`, organizer], ['Yıl karşılaştırması', '/api/reports/years', organizer], ['Seçim ön izlemesi (400 aday)', `/api/events/${event.id}/selection`, organizer], ['Jüri oyun listesi (60 oyun)', `/api/events/${judged.id}/jury/games`, jury],
    ['Hesap araması (5.000 hesap)', '/api/admin/users?search=ki%C5%9Fi', adminHeaders], ['Denetim kaydı (200.000 kayıt)', '/api/admin/audit', adminHeaders],
  ];
  const out: { cached: Row[]; plain: Row[]; bursts: Awaited<ReturnType<typeof burst>>[] } = { cached: [], plain: [], bursts: [] };
  let server = await serve(url, uploads, 0);
  for (const [name, path, headers] of plans) if (!only || name.includes(only)) { const r = await hit(name, path, headers); out.plain.push(r); console.log(JSON.stringify(r)); }
  if (!only) {
    // Eş zamanlı başvuru: 300 farklı kişi aynı anda transkriptle başvurur.
    const d = await db.selectFrom('departments').select(['id', 'faculty_id']).executeTakeFirstOrThrow();
    const free = await db.selectFrom('users as u').select(['u.id', 'u.email']).where((eb) => eb.not(eb.exists(eb.selectFrom('role_assignments as r').select('r.id').whereRef('r.user_id', '=', 'u.id')))).where((eb) => eb.not(eb.exists(eb.selectFrom('applications as a').select('a.id').whereRef('a.user_id', '=', 'u.id').where('a.event_id', '=', event.id)))).limit(300).execute();
    const pdf = samplePdf(Array.from({ length: 200 }, (_, i) => `Satir ${i}`));
    const people = await Promise.all(free.map(async (u) => ({ ...u, headers: await session(db, u.id) })));
    const apply = (u: (typeof people)[number], i: number) => async () => { const f = new FormData(); f.append('data', JSON.stringify({ fullName: 'Yük Testi', phone: '0500 000 0000', studentNo: String(3000000000 + i), facultyId: d.faculty_id, departmentId: d.id, classYear: 2, gpa: '3', category: 'programmer', answers: {} })); f.append('transcript', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 't.pdf'); return (await fetch(`${BASE}/api/events/${event.id}/my-application`, { method: 'POST', headers: u.headers, body: f })).status; };
    out.bursts.push(await burst('300 kişi aynı anda başvurur', people.map(apply), 204));
    out.bursts.push(await burst('Aynı 300 kişi yeniden başvurur (hepsi reddedilmeli)', people.map(apply), 409));
    const saved = Number((await db.selectFrom('applications').select((eb) => eb.fn.countAll<string>().as('n')).where('event_id', '=', event.id).where('full_name', '=', 'Yük Testi').executeTakeFirstOrThrow()).n);
    if (saved !== people.length) throw new Error(`Başvuru sayısı tutarsız: ${saved}`);
    // Son dakika teslimi: 60 takım aynı anda ZIP yükler.
    const zip = sampleGame('Yük', '#335577');
    const teams = await db.selectFrom('team_members as m').select(['m.team_id', (eb) => eb.fn.min<string>(sql`m.user_id::text`).as('user_id')]).where('m.event_id', '=', event.id).groupBy('m.team_id').execute();
    const captains = await Promise.all(teams.map(async (m) => ({ team: m.team_id, headers: await session(db, m.user_id) })));
    out.bursts.push(await burst(`${captains.length} takım aynı anda oyun teslim eder`, captains.map((c) => async () => { const f = new FormData(); f.append('data', JSON.stringify({ notes: '', sourceUrl: '', downloadUrl: '', html5: true })); f.append('file', new Blob([new Uint8Array(zip)], { type: 'application/zip' }), 'oyun.zip'); return (await fetch(`${BASE}/api/events/${event.id}/teams/${c.team}/submissions`, { method: 'POST', headers: c.headers, body: f })).status; }), 204));
    for (const b of out.bursts) console.log(JSON.stringify(b));
    server.kill(); await new Promise((ok) => server.once('exit', ok));
    server = await serve(url, uploads, 10);
    for (const [name, path] of plans.filter((p) => !p[2])) { const r = await hit(name, path); out.cached.push(r); console.log(JSON.stringify(r)); }
  }
  server.kill();
  const counts = await sql<{ table: string; n: string }>`SELECT relname AS table, n_live_tup::text AS n FROM pg_stat_user_tables WHERE n_live_tup > 2000 ORDER BY n_live_tup DESC`.execute(db);
  await db.destroy();
  if (only) return;
  const machine = `${cpus().length} çekirdek (${cpus()[0].model.trim()}), ${Math.round(totalmem() / 2 ** 30)} GB bellek, Node.js ${process.version}`;
  writeFileSync(resolve(API_ROOT, '../../reports/performans.json'), JSON.stringify({ date: new Date().toISOString(), machine, seconds: SECONDS, connections: CONNECTIONS, tables: counts.rows, ...out }, null, 2));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
