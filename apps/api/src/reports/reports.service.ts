import { Inject, Injectable } from '@nestjs/common';
import { type CellType, EARNING_STATUS, type EventSettings, REPORT_GROUPS, type ReportGroup, type ReportQuery, type ReportTable, STAFF_ROLES } from '@gj/shared';
import { type RawBuilder, sql } from 'kysely';
import { type Auth, isAdmin } from '../common/access';
import { cellText, reportPdf } from '../common/pdf';
import { toCsv, trNumber } from '../common/csv';
import { notFound } from '../common/errors';
import { toXlsx } from '../common/xlsx';
import { DATABASE, type Database } from '../db/database';
import { FinanceService } from '../finance/finance.service';
import { formatTr } from '../training/access';

type Cell = string | number | null;
const cols = (...c: [string, CellType?][]) => c.map(([label, type]) => ({ label, type: type ?? ('text' as const) }));
const n = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 100) / 100);
const CATEGORY: Record<string, string> = { programmer: 'Programcı', designer: 'Tasarımcı' };
const STATUS: Record<string, string> = { submitted: 'Değerlendiriliyor', accepted: 'Kabul', waitlisted: 'Yedek', rejected: 'Ret', withdrawn: 'Geri çekildi' };
const CLASS = (y: number) => (y === 0 ? 'Hazırlık' : `${y}. sınıf`);

@Injectable()
export class ReportsService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly finance: FinanceService) {}
  private async rows<T>(q: RawBuilder<T>) { return (await q.execute(this.db)).rows; }

  /** Süzgeçte yalnızca bu etkinliğe başvuru gelmiş fakülteler listelenir. */
  faculties(eventId: string) { return this.db.selectFrom('faculties as f').select(['f.id', 'f.name']).where((eb) => eb.exists(eb.selectFrom('applications as a').select('a.id').whereRef('a.faculty_id', '=', 'f.id').where('a.event_id', '=', eventId))).orderBy('f.name').execute(); }

  async group(eventId: string, group: ReportGroup, q: ReportQuery): Promise<ReportTable[]> {
    return { applications: () => this.applications(eventId, q), training: () => this.training(eventId), earnings: () => this.earnings(eventId), jam: () => this.jam(eventId), results: () => this.results(eventId), budget: () => this.budget(eventId) }[group]();
  }

  /** Yalnızca toplam sayılar; ad, numara ve iletişim bilgisi bu raporda yer almaz. */
  private async applications(eventId: string, q: ReportQuery): Promise<ReportTable[]> {
    const where = sql.join([sql`a.event_id = ${eventId}`, ...(q.category ? [sql`a.category = ${q.category}`] : []), ...(q.facultyId ? [sql`a.faculty_id = ${q.facultyId}`] : []), ...(q.classYear !== undefined ? [sql`a.class_year = ${q.classYear}`] : [])], sql` AND `);
    type R = { key: string; total: string; accepted: string; waitlisted: string; rejected: string };
    const by = (key: RawBuilder<unknown>, order = sql`total DESC, key`, join = sql``) => this.rows(sql<R>`SELECT ${key} AS key, count(*) AS total, count(*) FILTER (WHERE a.status = 'accepted') AS accepted, count(*) FILTER (WHERE a.status = 'waitlisted') AS waitlisted, count(*) FILTER (WHERE a.status = 'rejected') AS rejected FROM applications a ${join} WHERE ${where} GROUP BY 1 ORDER BY ${order}`);
    const [status, category, faculty, department, year, repeat, daily] = await Promise.all([
      by(sql`a.status::text`), by(sql`a.category::text`), by(sql`f.name`, undefined, sql`JOIN faculties f ON f.id = a.faculty_id`), by(sql`d.name`, undefined, sql`JOIN departments d ON d.id = a.department_id`), by(sql`a.class_year::text`, sql`key`),
      by(sql`CASE WHEN a.previously_rejected THEN 'Daha önce reddedilmiş' WHEN EXISTS (SELECT 1 FROM applications o WHERE o.user_id = a.user_id AND o.event_id <> a.event_id AND o.created_at < a.created_at) THEN 'Daha önce başvurmuş' ELSE 'İlk başvuru' END`),
      this.rows(sql<{ day: string; total: string }>`SELECT to_char(a.created_at AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day, count(*) AS total FROM applications a WHERE ${where} GROUP BY 1 ORDER BY 1`),
    ]);
    const table = (title: string, first: string, rows: R[], label = (k: string) => k): ReportTable => ({ title, columns: cols([first], ['Başvuru', 'number'], ['Kabul', 'number'], ['Yedek', 'number'], ['Ret', 'number']), rows: rows.map((r) => [label(r.key), Number(r.total), Number(r.accepted), Number(r.waitlisted), Number(r.rejected)]), chart: { label: 0, value: 1 } });
    return [
      { title: 'Başvuru durumu', columns: cols(['Durum'], ['Başvuru', 'number']), rows: status.map((r) => [STATUS[r.key] ?? r.key, Number(r.total)]), chart: { label: 0, value: 1 } },
      table('Kategori', 'Kategori', category, (k) => CATEGORY[k] ?? k), table('Fakülte', 'Fakülte', faculty), table('Bölüm', 'Bölüm', department), table('Sınıf', 'Sınıf', year, (k) => CLASS(Number(k))), table('Tekrar başvuru', 'Geçmiş', repeat),
      { title: 'Günlere göre başvuru', columns: cols(['Gün'], ['Başvuru', 'number']), rows: daily.map((d) => [d.day.split('-').reverse().join('.'), Number(d.total)]), chart: { label: 0, value: 1 } },
    ];
  }

  private async training(eventId: string): Promise<ReportTable[]> {
    const [e, trainings, people] = await Promise.all([
      this.db.selectFrom('events').select('settings').where('id', '=', eventId).executeTakeFirstOrThrow(),
      this.rows(sql<{ title: string; starts_at: Date; minutes: string; cancelled: boolean; joined: string | null; total: string | null; rating: string | null; ratings: string }>`
        SELECT t.title, t.starts_at, extract(epoch FROM t.ends_at - t.starts_at) / 60 AS minutes, t.cancelled_at IS NOT NULL AS cancelled, a.joined, a.total, r.rating, coalesce(r.n, 0) AS ratings FROM trainings t
        LEFT JOIN LATERAL (SELECT count(DISTINCT c.user_id) FILTER (WHERE c.status IN ('present', 'late')) AS joined, count(DISTINCT c.user_id) AS total FROM attendance_sessions s JOIN attendance_records c ON c.session_id = s.id WHERE s.training_id = t.id) a ON true
        LEFT JOIN LATERAL (SELECT avg(rating) AS rating, count(*) AS n FROM training_ratings WHERE training_id = t.id) r ON true WHERE t.event_id = ${eventId} ORDER BY t.starts_at`),
      this.rows(sql<{ full_name: string; category: string | null; percent: string | null; present: number | null; late: number | null; excused: number | null; absent: number | null; minutes: string | null }>`
        SELECT u.full_name, a.category, s.percent, s.present, s.late, s.excused, s.absent, m.minutes FROM role_assignments r JOIN users u ON u.id = r.user_id LEFT JOIN applications a ON a.event_id = r.event_id AND a.user_id = u.id
        LEFT JOIN attendance_summary s ON s.event_id = r.event_id AND s.user_id = u.id
        LEFT JOIN LATERAL (SELECT sum(extract(epoch FROM t.ends_at - t.starts_at) / 60) AS minutes FROM trainings t WHERE t.event_id = r.event_id AND t.cancelled_at IS NULL AND EXISTS (SELECT 1 FROM attendance_sessions x JOIN attendance_records c ON c.session_id = x.id WHERE x.training_id = t.id AND c.user_id = u.id AND c.status IN ('present', 'late'))) m ON true
        WHERE r.event_id = ${eventId} AND r.role = 'participant' ORDER BY u.full_name`),
    ]);
    const { minPercent } = (e.settings as unknown as EventSettings).attendance;
    const held = trainings.filter((t) => !t.cancelled), hours = held.reduce((x, t) => x + Number(t.minutes), 0) / 60;
    return [
      { title: 'Eğitimler', note: `Toplam ${trNumber(hours)} saat eğitim`, columns: cols(['Eğitim'], ['Tarih'], ['Saat', 'number'], ['Katılan', 'number'], ['Katılım', 'percent'], ['Puan (5)', 'number'], ['Oy veren', 'number']), rows: trainings.map((t) => [t.title + (t.cancelled ? ' (iptal)' : ''), formatTr(t.starts_at), n(Number(t.minutes) / 60), Number(t.total) ? Number(t.joined) : null, Number(t.total) ? n((Number(t.joined) / Number(t.total)) * 100) : null, n(t.rating), Number(t.ratings)]), chart: { label: 0, value: 4 } },
      { title: 'Katılımcıların devamı', note: `Devam sınırı %${minPercent}`, columns: cols(['Katılımcı'], ['Kategori'], ['Devam', 'percent'], ['Var', 'number'], ['Geç', 'number'], ['Mazeretli', 'number'], ['Yok', 'number'], ['Eğitim saati', 'number'], ['Durum']), rows: people.map((p) => [p.full_name, p.category ? CATEGORY[p.category] : '', n(p.percent), p.present ?? 0, p.late ?? 0, p.excused ?? 0, p.absent ?? 0, n(Number(p.minutes ?? 0) / 60), p.percent === null ? 'Kayıt yok' : Number(p.percent) >= minPercent ? 'Yeterli' : 'Sınırın altında']) },
    ];
  }

  private async earnings(eventId: string): Promise<ReportTable[]> {
    const rows = await this.rows(sql<{ user_id: string; full_name: string; role: 'instructor' | 'assistant_instructor'; title: string; planned_minutes: number; actual_minutes: number | null; approved_minutes: number | null; rate: string | null; amount: string | null; status: keyof typeof EARNING_STATUS }>`
      SELECT u.id AS user_id, u.full_name, ea.role, t.title, ea.planned_minutes, ea.actual_minutes, ea.approved_minutes, ea.rate_kurus_snapshot AS rate, ea.amount_kurus AS amount, ea.status FROM earnings ea JOIN trainings t ON t.id = ea.training_id JOIN users u ON u.id = ea.user_id WHERE t.event_id = ${eventId} ORDER BY u.full_name, u.id, t.starts_at`);
    // Aynı adlı iki kişi olabilir; toplam ada göre değil hesaba göre alınır.
    const people = [...new Set(rows.map((r) => r.user_id))].map((id) => { const own = rows.filter((r) => r.user_id === id), sum = (f: (r: (typeof rows)[number]) => number) => own.reduce((x, r) => x + f(r), 0); return [own[0].full_name, n(sum((r) => r.approved_minutes ?? 0) / 60), sum((r) => Number(r.amount ?? 0)) / 100, sum((r) => (r.status === 'paid' ? Number(r.amount) : 0)) / 100] as Cell[]; });
    return [
      { title: 'Kişi toplamları', columns: cols(['Kişi'], ['Onaylı saat', 'number'], ['Tutar', 'money'], ['Ödenen', 'money']), rows: people, chart: { label: 0, value: 2 } },
      { title: 'Hakediş dökümü', columns: cols(['Kişi'], ['Görev'], ['Eğitim'], ['Planlanan dk', 'number'], ['Gerçekleşen dk', 'number'], ['Onaylanan dk', 'number'], ['Saat ücreti', 'money'], ['Tutar', 'money'], ['Durum']), rows: rows.map((r) => [r.full_name, STAFF_ROLES[r.role], r.title, r.planned_minutes, r.actual_minutes, r.approved_minutes, r.rate === null ? null : Number(r.rate) / 100, r.amount === null ? null : Number(r.amount) / 100, EARNING_STATUS[r.status]]) },
    ];
  }

  private async jam(eventId: string): Promise<ReportTable[]> {
    const rows = await this.rows(sql<{ name: string; members: string; done: string; tasks: string; devlogs: string; game: string | null; versions: string; last: Date | null; deadline: Date | null; published: boolean | null }>`
      SELECT t.name, (SELECT count(*) FROM team_members m WHERE m.team_id = t.id AND m.left_at IS NULL) AS members, (SELECT count(*) FROM team_tasks k WHERE k.team_id = t.id AND k.status = 'done') AS done, (SELECT count(*) FROM team_tasks k WHERE k.team_id = t.id) AS tasks,
        (SELECT count(*) FROM devlogs d WHERE d.team_id = t.id) AS devlogs, g.name AS game, (SELECT count(*) FROM game_submissions s WHERE s.game_id = g.id) AS versions, (SELECT max(submitted_at) FROM game_submissions s WHERE s.game_id = g.id) AS last, team_deadline(t.id) AS deadline, g.published_at IS NOT NULL AS published
      FROM teams t LEFT JOIN games g ON g.team_id = t.id WHERE t.event_id = ${eventId} ORDER BY t.name`);
    const submitted = rows.filter((r) => Number(r.versions)).length;
    return [
      { title: 'Teslim durumu', columns: cols(['Durum'], ['Takım', 'number']), rows: rows.length ? [['Teslim etti', submitted], ['Teslim etmedi', rows.length - submitted]] : [], chart: { label: 0, value: 1 } },
      { title: 'Takımlar', columns: cols(['Takım'], ['Üye', 'number'], ['Biten görev', 'number'], ['Toplam görev', 'number'], ['Devlog', 'number'], ['Oyun'], ['Sürüm', 'number'], ['Son teslim'], ['Son tarih'], ['Yayında']), rows: rows.map((r) => [r.name, Number(r.members), Number(r.done), Number(r.tasks), Number(r.devlogs), r.game ?? '', Number(r.versions), r.last ? formatTr(r.last) : '', r.deadline ? formatTr(r.deadline) : '', r.published ? 'Evet' : 'Hayır']) },
    ];
  }

  private async results(eventId: string): Promise<ReportTable[]> {
    const [jury, results, awards, criteria] = await Promise.all([
      this.rows(sql<{ full_name: string; done: string; draft: string; total: string }>`SELECT u.full_name, (SELECT count(*) FROM jury_evaluations v WHERE v.event_id = r.event_id AND v.jury_id = u.id AND v.status = 'submitted') AS done, (SELECT count(*) FROM jury_evaluations v WHERE v.event_id = r.event_id AND v.jury_id = u.id AND v.status = 'draft') AS draft,
        (SELECT count(*) FROM games g WHERE g.event_id = r.event_id AND EXISTS (SELECT 1 FROM game_submissions s WHERE s.game_id = g.id) AND NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = g.team_id AND m.user_id = u.id)) AS total FROM role_assignments r JOIN users u ON u.id = r.user_id WHERE r.event_id = ${eventId} AND r.role = 'jury' ORDER BY u.full_name`),
      this.rows(sql<{ rank: number; game: string; team: string; score: string; votes: string }>`SELECT r.rank, g.name AS game, t.name AS team, r.final_score AS score, (SELECT count(*) FROM public_votes v WHERE v.game_id = g.id) AS votes FROM game_results r JOIN games g ON g.id = r.game_id JOIN teams t ON t.id = g.team_id WHERE r.event_id = ${eventId} ORDER BY r.rank, g.name`),
      this.rows(sql<{ name: string; game: string | null; team: string | null }>`SELECT a.name, g.name AS game, t.name AS team FROM awards a LEFT JOIN games g ON g.id = a.winner_game_id LEFT JOIN teams t ON t.id = g.team_id WHERE a.event_id = ${eventId} ORDER BY a.sort_order`),
      this.rows(sql<{ name: string; average: string; min_score: string; max_score: string }>`SELECT c.name, avg(s.score) AS average, c.min_score, c.max_score FROM evaluation_criteria c JOIN jury_scores s ON s.criterion_id = c.id JOIN jury_evaluations v ON v.id = s.evaluation_id AND v.status = 'submitted' WHERE c.event_id = ${eventId} GROUP BY c.id ORDER BY c.sort_order`),
    ]);
    return [
      { title: 'Jüri ilerlemesi', columns: cols(['Jüri üyesi'], ['Onaylanan', 'number'], ['Taslak', 'number'], ['Oyun sayısı', 'number'], ['Tamamlanan', 'percent']), rows: jury.map((j) => [j.full_name, Number(j.done), Number(j.draft), Number(j.total), Number(j.total) ? n((Number(j.done) / Number(j.total)) * 100) : null]), chart: { label: 0, value: 4 } },
      { title: 'Sonuçlar', columns: cols(['Oyun'], ['Sıra', 'number'], ['Takım'], ['Puan', 'number'], ['Halk oyu', 'number']), rows: results.map((r) => [r.game, r.rank, r.team, n(r.score), Number(r.votes)]), chart: { label: 0, value: 3 } },
      { title: 'Ödüller', columns: cols(['Ödül'], ['Oyun'], ['Takım']), rows: awards.map((a) => [a.name, a.game ?? 'Belli değil', a.team ?? '']) },
      { title: 'Kriter ortalamaları', columns: cols(['Kriter'], ['Ortalama', 'number'], ['En düşük', 'number'], ['En yüksek', 'number']), rows: criteria.map((c) => [c.name, n(c.average), n(c.min_score), n(c.max_score)]), chart: { label: 0, value: 1 } },
    ];
  }

  private async budget(eventId: string): Promise<ReportTable[]> {
    const b = await this.finance.budget(eventId);
    const other = b.entries.filter((e) => e.direction === 'expense' && !e.categoryId).reduce((x, e) => x + e.amount, 0);
    return [
      { title: 'Maliyet özeti', columns: cols(['Kalem'], ['Tutar', 'money']), rows: [['Toplam gelir', b.income], ['Toplam gider', b.expense], ['Bunun eğitmen maliyeti', b.instructors.approved], ['Kalan', b.balance], ['Onay bekleyen eğitmen maliyeti (tahmin)', b.instructors.estimated], ['Sponsorların söz verdiği nakit', b.pledged]] },
      { title: 'Giderler', columns: cols(['Kategori'], ['Harcanan', 'money'], ['Planlanan', 'money'], ['Kalan', 'money']), rows: [...b.categories.map((c): Cell[] => [c.name, c.spent, c.planned, n(c.planned - c.spent)]), ...(other ? [['Kategorisiz', n(other), null, null] as Cell[]] : []), ['Eğitmen hakedişleri', b.instructors.approved, null, null]], chart: { label: 0, value: 1 } },
      { title: 'Gelir ve gider kayıtları', columns: cols(['Tarih'], ['Tür'], ['Açıklama'], ['Kategori veya sponsor'], ['Tutar', 'money'], ['Kaydeden']), rows: b.entries.map((e) => [e.occurredOn.split('-').reverse().join('.'), e.direction === 'income' ? 'Gelir' : 'Gider', e.description, e.sponsor ?? e.category ?? '', e.amount, e.createdBy]) },
    ];
  }

  /** Yıllar arası karşılaştırma: kişi yalnızca organizatörü olduğu etkinlikleri, sistem yöneticisi hepsini görür. */
  async years(auth: Auth): Promise<ReportTable[]> {
    const ids = auth.roles.filter((r) => r.role === 'organizer' && r.eventId).map((r) => r.eventId!);
    if (!isAdmin(auth) && !ids.length) return [];
    const rows = await this.rows(sql<{ label: string; applications: string; accepted: string; participants: string; attendance: string | null; minutes: string | null; teams: string; submitted: string; votes: string; earned: string | null; spent: string | null; income: string | null }>`
      SELECT e.name || ' ' || e.year AS label, (SELECT count(*) FROM applications a WHERE a.event_id = e.id) AS applications, (SELECT count(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'accepted') AS accepted, (SELECT count(*) FROM role_assignments r WHERE r.event_id = e.id AND r.role = 'participant') AS participants,
        (SELECT avg(percent) FROM attendance_summary s WHERE s.event_id = e.id) AS attendance, (SELECT sum(extract(epoch FROM t.ends_at - t.starts_at) / 60) FROM trainings t WHERE t.event_id = e.id AND t.cancelled_at IS NULL) AS minutes, (SELECT count(*) FROM teams t WHERE t.event_id = e.id) AS teams,
        (SELECT count(DISTINCT s.game_id) FROM game_submissions s JOIN games g ON g.id = s.game_id WHERE g.event_id = e.id) AS submitted, (SELECT count(*) FROM public_votes v WHERE v.event_id = e.id) AS votes,
        (SELECT sum(ea.amount_kurus) FROM earnings ea JOIN trainings t ON t.id = ea.training_id WHERE t.event_id = e.id) AS earned, (SELECT sum(amount_kurus) FROM budget_entries b WHERE b.event_id = e.id AND b.direction = 'expense') AS spent, (SELECT sum(amount_kurus) FROM budget_entries b WHERE b.event_id = e.id AND b.direction = 'income') AS income
      FROM events e WHERE e.status <> 'draft' AND ${isAdmin(auth) ? sql`true` : sql`e.id = ANY(${ids}::uuid[])`} ORDER BY e.year, e.jam_starts_at LIMIT 60`);
    const num = (v: string | null) => Number(v ?? 0);
    return [
      { title: 'Başvuru ve katılım', columns: cols(['Etkinlik'], ['Başvuru', 'number'], ['Kabul', 'number'], ['Kabul oranı', 'percent'], ['Katılımcı', 'number'], ['Ortalama devam', 'percent'], ['Eğitim saati', 'number']), rows: rows.map((r) => [r.label, num(r.applications), num(r.accepted), num(r.applications) ? n((num(r.accepted) / num(r.applications)) * 100) : null, num(r.participants), n(r.attendance), n(num(r.minutes) / 60)]), chart: { label: 0, value: 1 } },
      { title: 'Yarışma', columns: cols(['Etkinlik'], ['Takım', 'number'], ['Teslim edilen oyun', 'number'], ['Halk oyu', 'number']), rows: rows.map((r) => [r.label, num(r.teams), num(r.submitted), num(r.votes)]), chart: { label: 0, value: 2 } },
      { title: 'Bütçe', columns: cols(['Etkinlik'], ['Gider', 'money'], ['Bunun eğitmen maliyeti', 'money'], ['Gelir', 'money'], ['Katılımcı başına gider', 'money']), rows: rows.map((r) => { const cost = (num(r.earned) + num(r.spent)) / 100; return [r.label, cost, num(r.earned) / 100, num(r.income) / 100, num(r.participants) ? n(cost / num(r.participants)) : null]; }), chart: { label: 0, value: 1 } },
    ];
  }

  async export(tables: ReportTable[], title: string, format: 'csv' | 'xlsx' | 'pdf'): Promise<{ data: Buffer | string; type: string }> {
    if (format === 'xlsx') return { data: toXlsx(tables), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    if (format === 'pdf') return { data: await reportPdf(title, `${formatTr(new Date())} tarihinde oluşturuldu.`, tables), type: 'application/pdf' };
    return { data: toCsv(tables.flatMap((t, i) => [...(i ? [['']] : []), [t.title], t.columns.map((c) => c.label), ...t.rows.map((r) => r.map((v, k) => (t.columns[k].type === 'money' && typeof v === 'number' ? trNumber(v) : cellText(v, t.columns[k].type))))])), type: 'text/csv; charset=utf-8' };
  }
  async title(eventId: string, group: ReportGroup) {
    const e = await this.db.selectFrom('events').select(['name', 'year', 'slug']).where('id', '=', eventId).executeTakeFirst();
    if (!e) throw notFound('Etkinlik bulunamadı.');
    return { title: `${e.name} ${e.year}: ${REPORT_GROUPS[group]}`, file: `${e.slug}-${group}` };
  }
}
