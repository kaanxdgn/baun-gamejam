import { sql } from 'kysely';
import { type Auth, rolesIn } from '../common/access';
import { conflict, forbidden, notFound } from '../common/errors';
import type { Queryable, Trx } from '../db/database';
import { isOrganizer, lockActiveEvent } from '../training/access';

export async function deadlineOf(db: Queryable, teamId: string): Promise<Date | null> {
  const { rows } = await sql<{ d: Date | null }>`SELECT team_deadline(${teamId}) AS d`.execute(db);
  return rows[0]?.d ?? null;
}
/** Üyelik her istekte veritabanından okunur; takımdan çıkarılan kişi bir sonraki isteğinde erişimini kaybeder. */
export async function findTeam(db: Queryable, auth: Auth, eventId: string, teamId: string) {
  const team = await db.selectFrom('teams').selectAll().where('id', '=', teamId).where('event_id', '=', eventId).executeTakeFirst();
  if (!team) throw notFound('Takım bulunamadı.');
  const row = await db.selectFrom('team_members').select('id').where('team_id', '=', teamId).where('user_id', '=', auth.userId).where('left_at', 'is', null).executeTakeFirst();
  const roles = rolesIn(auth, eventId);
  return { team, isMember: !!row && roles.includes('participant'), manages: isOrganizer(auth, eventId), mentors: roles.includes('instructor') || roles.includes('assistant_instructor') };
}
export async function lockTeamAsMember(trx: Trx, auth: Auth, eventId: string, teamId: string, shared = false) {
  const event = await lockActiveEvent(trx, eventId, shared);
  const r = await findTeam(trx, auth, eventId, teamId);
  if (!r.isMember) throw forbidden('Bu işlemi yalnızca takım üyeleri yapabilir.');
  if (event.status !== 'published') throw conflict('not_published', 'Etkinlik yayında değil.');
  return { event, team: r.team };
}
/** Süre denetimi kilitten sonra ve sunucu saatiyle yapılır. */
export async function requireOpenWindow(trx: Trx, event: { jam_starts_at: Date | null }, teamId: string) {
  const deadline = await deadlineOf(trx, teamId);
  const now = Date.now();
  if (!event.jam_starts_at || !deadline || now < event.jam_starts_at.getTime()) throw conflict('jam_not_started', 'Yarışma henüz başlamadı.');
  if (now >= deadline.getTime()) throw conflict('deadline_passed', 'Teslim süresi doldu, oyun ve sürümler artık değiştirilemez.');
}
export const fileUrl = (id: string | null) => (id ? `/api/public/files/${id}` : null);
