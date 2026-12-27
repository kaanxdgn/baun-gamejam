import type { Queryable } from '../db/database';

export interface AuditEntry { actorId: string | null; action: string; eventId?: string | null; entityType?: string; entityId?: string; detail?: Record<string, unknown>; ip?: string }

/** İşin kendi transaction'ı içinde çağrılır: iş geri alınırsa kayıt da oluşmaz, iş kalırsa kayıt da kalır. */
export async function audit(db: Queryable, e: AuditEntry) {
  await db.insertInto('audit_logs').values({
    actor_id: e.actorId, action: e.action, event_id: e.eventId ?? null, entity_type: e.entityType ?? null,
    entity_id: e.entityId ?? null, detail: JSON.stringify(e.detail ?? {}), ip: e.ip ?? null,
  }).execute();
}
