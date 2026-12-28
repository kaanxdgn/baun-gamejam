import type { archiveQuery, ArchiveList, EventRecord, EventSettings } from '@gj/shared';
import { type Selectable, sql } from 'kysely';
import type { z } from 'zod';
import { trNumber } from '../common/csv';
import type { Queryable } from '../db/database';
import type { Events } from '../db/types';

export type ArchiveQuery = z.infer<typeof archiveQuery>;
const fileUrl = (id: string | null) => (id ? `/api/public/files/${id}` : null);

/**
 * Etkinlik sayfasının kalıcı kayıt bölümü. Yalnızca herkese açık olması gereken alanlar tek tek seçilir:
 * öğrenci numarası, iletişim, not ortalaması, transkript, ücret ve kişisel devam bilgisi hiçbir sorguda yer almaz.
 */
export async function readRecord(db: Queryable, e: Selectable<Events>): Promise<EventRecord> {
  const { visibility } = e.settings as unknown as EventSettings;
  const finished = e.status === 'archived' || (!!e.results_at && e.results_at.getTime() <= Date.now());
  const [trainings, teams, members, news, media, stats] = await Promise.all([
    visibility.schedule ? sql<{ title: string; description: string; starts_at: Date; ends_at: Date; staff: string[] | null }>`
      SELECT t.title, t.description, t.starts_at, t.ends_at, array_agg(u.full_name ORDER BY s.role, u.full_name) FILTER (WHERE u.id IS NOT NULL) AS staff
      FROM trainings t LEFT JOIN training_staff s ON s.training_id = t.id LEFT JOIN users u ON u.id = s.user_id WHERE t.event_id = ${e.id} AND t.cancelled_at IS NULL GROUP BY t.id ORDER BY t.starts_at`.execute(db).then((r) => r.rows) : [],
    db.selectFrom('teams as t').leftJoin('games as g', (j) => j.onRef('g.team_id', '=', 't.id').on('g.published_at', 'is not', null)).select(['t.id', 't.name', 't.logo_file_id', 'g.name as game', 'g.slug']).where('t.event_id', '=', e.id).orderBy('t.name').execute(),
    db.selectFrom('team_members as m').innerJoin('users as u', 'u.id', 'm.user_id').select(['m.team_id', 'u.full_name']).where('m.event_id', '=', e.id).where('m.left_at', 'is', null).orderBy('u.full_name').execute(),
    db.selectFrom('announcements').select(['id', 'title', 'body', 'publish_at']).where('event_id', '=', e.id).where('is_public', '=', true).where('dispatched_at', 'is not', null).orderBy('publish_at', 'desc').limit(20).execute(),
    db.selectFrom('media_posts').select((eb) => eb.fn.countAll<string>().as('n')).where('event_id', '=', e.id).where('status', '=', 'visible').where('is_public', '=', true).executeTakeFirstOrThrow(),
    finished ? sql<Record<'applications' | 'participants' | 'teams' | 'games' | 'minutes' | 'attendance' | 'votes', string | null>>`
      SELECT (SELECT count(*) FROM applications WHERE event_id = ${e.id}) AS applications, (SELECT count(*) FROM role_assignments WHERE event_id = ${e.id} AND role = 'participant') AS participants,
        (SELECT count(*) FROM teams WHERE event_id = ${e.id}) AS teams, (SELECT count(*) FROM games WHERE event_id = ${e.id} AND published_at IS NOT NULL) AS games,
        (SELECT sum(extract(epoch FROM ends_at - starts_at) / 60) FROM trainings WHERE event_id = ${e.id} AND cancelled_at IS NULL) AS minutes, (SELECT avg(percent) FROM attendance_summary WHERE event_id = ${e.id}) AS attendance,
        (SELECT count(*) FROM public_votes WHERE event_id = ${e.id}) AS votes`.execute(db).then((r) => r.rows[0]) : null,
  ]);
  const show = (label: string, v: string | null | undefined, format = (n: number) => trNumber(n)) => (Number(v ?? 0) > 0 ? [{ label, value: format(Number(v)) }] : []);
  return {
    trainings: trainings.map((t) => ({ title: t.title, description: t.description, startsAt: t.starts_at.toISOString(), endsAt: t.ends_at.toISOString(), staff: visibility.people ? (t.staff ?? []) : [] })),
    teams: teams.map((t) => ({ name: t.name, logoUrl: fileUrl(t.logo_file_id), members: visibility.people ? members.filter((m) => m.team_id === t.id).map((m) => m.full_name) : [], game: t.game && t.slug ? { name: t.game, slug: t.slug } : null })),
    announcements: news.map((n) => ({ id: n.id, title: n.title, body: n.body, publishedAt: n.publish_at.toISOString() })), mediaCount: Number(media.n),
    stats: stats ? [...show('başvuru', stats.applications), ...show('katılımcı', stats.participants), ...show('takım', stats.teams), ...show('oyun', stats.games), ...show('saat eğitim', stats.minutes, (n) => trNumber(n / 60)), ...show('ortalama devam', stats.attendance, (n) => `%${Math.round(n)}`), ...show('halk oyu', stats.votes)] : [],
  };
}

/** Etkinlik, oyun, takım ve yarışma teması adlarında arar. Yüzde ve alt çizgi, joker değil düz karakter sayılır. */
export async function searchArchive(db: Queryable, q: ArchiveQuery): Promise<ArchiveList> {
  const like = `%${q.q.replace(/[\\%_]/g, '\\$&')}%`;
  const { rows } = await sql<{ slug: string; name: string; year: number; tagline: string | null; color_primary: string; color_accent: string; cover_file_id: string | null; theme: string | null; winner: string | null; games: string; participants: string; matches: string[] | null }>`
    SELECT e.slug, e.name, e.year, e.tagline, t.color_primary, t.color_accent, t.cover_file_id, j.title AS theme, (SELECT g.name FROM game_results r JOIN games g ON g.id = r.game_id WHERE r.event_id = e.id AND r.rank = 1 ORDER BY g.name LIMIT 1) AS winner,
      (SELECT count(*) FROM games WHERE event_id = e.id AND published_at IS NOT NULL) AS games, (SELECT count(*) FROM role_assignments WHERE event_id = e.id AND role = 'participant') AS participants, m.matches
    FROM events e JOIN event_themes t ON t.event_id = e.id LEFT JOIN jam_themes j ON j.event_id = e.id
    LEFT JOIN LATERAL (SELECT array_agg(x.name ORDER BY x.name) AS matches FROM (SELECT g.name FROM games g WHERE g.event_id = e.id AND g.published_at IS NOT NULL UNION SELECT tm.name FROM teams tm WHERE tm.event_id = e.id) x WHERE ${q.q} <> '' AND x.name ILIKE ${like}) m ON true
    WHERE e.status = 'archived' AND (${q.year ?? null}::int IS NULL OR e.year = ${q.year ?? null}::int) AND (${q.q} = '' OR e.name ILIKE ${like} OR e.tagline ILIKE ${like} OR j.title ILIKE ${like} OR m.matches IS NOT NULL)
    ORDER BY e.year DESC, e.created_at DESC LIMIT 100`.execute(db);
  const years = await db.selectFrom('events').select('year').distinct().where('status', '=', 'archived').orderBy('year', 'desc').execute();
  return { years: years.map((y) => y.year), items: rows.map((r) => ({ slug: r.slug, name: r.name, year: r.year, tagline: r.tagline, colorPrimary: r.color_primary, colorAccent: r.color_accent, coverUrl: fileUrl(r.cover_file_id), theme: r.theme, winner: r.winner, games: Number(r.games), participants: Number(r.participants), matches: r.matches ?? [] })) };
}
