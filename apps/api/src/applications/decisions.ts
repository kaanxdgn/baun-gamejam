import type { Category, EventSettings } from '@gj/shared';
import type { Selectable } from 'kysely';
import { audit } from '../common/audit';
import { conflict } from '../common/errors';
import type { Trx } from '../db/database';
import type { Applications } from '../db/types';
import { enqueueEmail } from '../mail/outbox';

/**
 * Bu dosyadaki işlevler çağrılmadan önce etkinlik satırı kilitlenmiş olmalıdır (SELECT ... FOR UPDATE).
 * Kabul, ret ve yedekten çağırma böylece sıraya girer; kontenjan sayımı eskimiş veriyle yapılmaz.
 */
export type App = Selectable<Applications>;
type Target = 'accepted' | 'waitlisted' | 'rejected';

export async function seatsLeft(trx: Trx, eventId: string, category: Category) {
  const e = await trx.selectFrom('events').select(['programmer_quota', 'designer_quota']).where('id', '=', eventId).executeTakeFirstOrThrow();
  const { n } = await trx.selectFrom('applications').select((eb) => eb.fn.countAll<string>().as('n')).where('event_id', '=', eventId).where('category', '=', category).where('status', '=', 'accepted').executeTakeFirstOrThrow();
  return (category === 'programmer' ? e.programmer_quota : e.designer_quota) - Number(n);
}

export async function decide(trx: Trx, a: App, to: Target, o: { actorId: string | null; manual: boolean; reason: string; rank?: number }) {
  if (a.status === to && !o.rank) throw conflict('no_change', 'Başvuru zaten bu durumda.');
  if (a.status === 'withdrawn') throw conflict('withdrawn', 'Geri çekilmiş başvuru hakkında karar verilemez.');
  if (to === 'accepted') {
    if (!a.student_verified_at) throw conflict('not_verified', `${a.full_name}: önce transkripti inceleyip öğrenci durumunu onayla.`);
    if ((await seatsLeft(trx, a.event_id, a.category)) <= 0) throw conflict('quota_full', 'Bu kategoride boş kontenjan kalmadı.');
  }
  if (a.status === 'accepted') {
    await trx.updateTable('invitations').set({ status: 'cancelled' }).where('application_id', '=', a.id).where('status', 'in', ['pending', 'confirmed']).execute();
    await trx.deleteFrom('role_assignments').where('user_id', '=', a.user_id).where('event_id', '=', a.event_id).where('role', '=', 'participant').execute();
  }
  await trx.updateTable('applications').set({ status: to, waitlist_rank: to === 'waitlisted' ? (o.rank ?? null) : null, version: a.version + 1 }).where('id', '=', a.id).execute();
  const { id } = await trx.insertInto('selection_decisions').values({ application_id: a.id, from_status: a.status, to_status: to, is_manual: o.manual, reason: o.reason, decided_by: o.actorId }).returning('id').executeTakeFirstOrThrow();
  let deadline: Date | undefined;
  if (to === 'accepted') {
    deadline = await responseDeadline(trx, a.event_id);
    await trx.insertInto('invitations').values({ application_id: a.id, respond_by: deadline }).execute();
  }
  await enqueueEmail(trx, { to: a.email, userId: a.user_id, eventId: a.event_id, template: `application_${to}`, params: deadline ? { son_tarih: formatTr(deadline) } : {}, dedupeKey: `decision:${id}` });
}

/** Etkinliğin onay son tarihi yakınsa veya geçtiyse adaya ayarlardaki kadar süre verilir. */
async function responseDeadline(trx: Trx, eventId: string) {
  const e = await trx.selectFrom('events').select(['confirmation_deadline', 'settings']).where('id', '=', eventId).executeTakeFirstOrThrow();
  const minimum = Date.now() + (e.settings as unknown as EventSettings).selection.responseHours * 3600_000;
  return new Date(Math.max(minimum, e.confirmation_deadline?.getTime() ?? 0));
}
const formatTr = (d: Date) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' }).format(d);

/** Davet reddedildi veya süresi doldu: yer boşalır ve ayar açıksa sıradaki yedek çağrılır. */
export async function closeInvitation(trx: Trx, eventId: string, applicationId: string, status: 'declined' | 'expired') {
  const a = await trx.selectFrom('applications').selectAll().where('id', '=', applicationId).forUpdate().executeTakeFirstOrThrow();
  await trx.updateTable('invitations').set({ status, responded_at: status === 'declined' ? new Date() : null }).where('application_id', '=', applicationId).where('status', '=', 'pending').execute();
  await trx.updateTable('applications').set({ status: 'withdrawn' }).where('id', '=', applicationId).execute();
  await trx.insertInto('selection_decisions').values({ application_id: applicationId, from_status: a.status, to_status: 'withdrawn', is_manual: false, reason: status === 'declined' ? 'Aday daveti reddetti' : 'Davetin yanıt süresi doldu', decided_by: null }).execute();
  if (status === 'expired') await enqueueEmail(trx, { to: a.email, userId: a.user_id, eventId, template: 'invitation_expired', dedupeKey: `expired:${applicationId}` });
  await inviteNext(trx, eventId, a.category);
}

/** except: yeri az önce geri alınan aday; boşalttığı yere kendisi çağrılmaz. */
export async function inviteNext(trx: Trx, eventId: string, category: Category, except?: string) {
  const e = await trx.selectFrom('events').select(['settings', 'status', 'training_starts_at']).where('id', '=', eventId).executeTakeFirstOrThrow();
  if (!(e.settings as unknown as EventSettings).selection.autoInviteWaitlist || e.status !== 'published' || (e.training_starts_at && e.training_starts_at.getTime() <= Date.now())) return;
  if ((await seatsLeft(trx, eventId, category)) <= 0) return;
  let waiting = trx.selectFrom('applications').selectAll().where('event_id', '=', eventId).where('category', '=', category).where('status', '=', 'waitlisted').where('student_verified_at', 'is not', null);
  if (except) waiting = waiting.where('id', '<>', except);
  const next = await waiting.orderBy('waitlist_rank', (ob) => ob.asc().nullsLast()).orderBy('created_at').limit(1).forUpdate().executeTakeFirst();
  if (!next) return;
  await decide(trx, next, 'accepted', { actorId: null, manual: false, reason: 'Boşalan yere yedek listeden çağrıldı' });
  await audit(trx, { actorId: null, action: 'invitation.waitlist_promoted', eventId, entityType: 'application', entityId: next.id });
}
