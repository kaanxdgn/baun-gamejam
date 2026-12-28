import type { Queryable } from '../db/database';
import { noticeForMail } from './notices';

export interface OutgoingEmail { to: string; template: string; userId?: string; eventId?: string; params?: Record<string, string>; dedupeKey?: string }

/** E-postayı göndermez, kuyruğa yazar. İş kaydıyla aynı transaction'da çağrılır; SMTP bozuk olsa da iş kaydı korunur. */
export async function enqueueEmail(db: Queryable, m: OutgoingEmail) {
  await db.insertInto('email_outbox').values({
    to_email: m.to, template_key: m.template, user_id: m.userId ?? null, event_id: m.eventId ?? null,
    params: JSON.stringify(m.params ?? {}), dedupe_key: m.dedupeKey ?? null,
  }).onConflict((oc) => oc.column('dedupe_key').doNothing()).execute();
  await noticeForMail(db, m);
}
