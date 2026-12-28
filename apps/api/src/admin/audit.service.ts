import { Inject, Injectable } from '@nestjs/common';
import { type auditQuery, type AuditRow, COUNT_LIMIT, type Page } from '@gj/shared';
import type { z } from 'zod';
import { DATABASE, type Database } from '../db/database';

export const likePattern = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(q: z.infer<typeof auditQuery>, eventId?: string): Promise<Page<AuditRow>> {
    let base = this.db.selectFrom('audit_logs as a');
    if (eventId) base = base.where('a.event_id', '=', eventId);
    if (q.action) base = base.where('a.action', 'like', likePattern(q.action));
    // Yüz binlerce satırı her açılışta saymak yerine 10.000'den sonrası sayılmaz; arayüz "10.000+" yazar.
    const total = await this.db.selectFrom(base.select('a.id').limit(COUNT_LIMIT + 1).as('x')).select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    const rows = await base.leftJoin('users as u', 'u.id', 'a.actor_id').leftJoin('events as e', 'e.id', 'a.event_id')
      .select(['a.id', 'a.action', 'u.full_name as actorName', 'e.name as eventName', 'a.entity_type as entityType', 'a.entity_id as entityId', 'a.detail', 'a.ip', 'a.created_at'])
      .orderBy('a.id', 'desc').limit(q.pageSize).offset((q.page - 1) * q.pageSize).execute();
    return {
      items: rows.map(({ created_at, ...r }) => ({ ...r, id: String(r.id), detail: r.detail as Record<string, unknown>, ip: eventId ? null : r.ip, createdAt: created_at.toISOString() })),
      total: Number(total.n), page: q.page, pageSize: q.pageSize,
    };
  }
}
