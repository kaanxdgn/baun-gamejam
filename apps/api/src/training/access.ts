import { type Auth, isAdmin, rolesIn } from '../common/access';
import { conflict, forbidden, notFound } from '../common/errors';
import type { Queryable, Trx } from '../db/database';

export const isOrganizer = (a: Auth, eventId: string) => isAdmin(a) || rolesIn(a, eventId).includes('organizer');

/** Eğitim her zaman etkinliğiyle birlikte aranır. teaches: kişi bu eğitime atanmış mı (etkinlikte eğitmen olmak yetmez). */
export async function findTraining(db: Queryable, auth: Auth, eventId: string, id: string) {
  const t = await db.selectFrom('trainings').selectAll().where('id', '=', id).where('event_id', '=', eventId).executeTakeFirst();
  if (!t) throw notFound('Eğitim bulunamadı.');
  const mine = await db.selectFrom('training_staff').select('role').where('training_id', '=', id).where('user_id', '=', auth.userId).executeTakeFirst();
  // Etkinlikteki eğitmenlik görevi geri alınmış kişi, eski atamasıyla yetki kullanamaz.
  const teaches = !!mine && rolesIn(auth, eventId).includes(mine.role);
  return { training: t, teaches, canTeach: teaches || isOrganizer(auth, eventId) };
}
export async function requireTeacher(db: Queryable, auth: Auth, eventId: string, id: string) {
  const r = await findTraining(db, auth, eventId, id);
  if (!r.canTeach) throw forbidden('Bu işlemi yalnızca eğitimin eğitmenleri ve organizatörler yapabilir.');
  return r.training;
}
/** shared: aynı kilidi alanlar birbirini beklemez, etkinliği değiştiren işlemler (FOR UPDATE) hepsinin bitmesini bekler. */
export async function lockActiveEvent(trx: Trx, eventId: string, shared = false) {
  const q = trx.selectFrom('events').selectAll().where('id', '=', eventId);
  const e = await (shared ? q.forShare() : q.forUpdate()).executeTakeFirst();
  if (!e) throw forbidden();
  if (e.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
  return e;
}
export const formatTr = (d: Date) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' }).format(d);
