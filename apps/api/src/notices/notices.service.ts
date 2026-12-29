import { Inject, Injectable } from '@nestjs/common';
import { type Announcement, type announcementSchema, type EventRole, type MailTemplate, type mailTemplateSchema, type Notice, type noticeQuery, type Page } from '@gj/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable } from '../db/database';
import { COMMON_FIELDS, DEFAULT_TEMPLATES, TEMPLATE_INFO } from '../mail/templates';
import { isOrganizer, lockActiveEvent } from '../training/access';

type AnnouncementInput = z.infer<typeof announcementSchema>;
const PAGE = 20;

/** Duyurunun hedefindeki etkin hesaplar. Rol, gönderim anında okunur; o ana kadar ayrılan kişi bildirim almaz. */
export const audienceOf = (db: Queryable, eventId: string, roles: EventRole[]) => db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select(['u.id', 'u.email']).distinct()
  .where('r.event_id', '=', eventId).where('r.role', 'in', roles).where('u.status', '=', 'active').execute();

@Injectable()
export class NoticesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // ---- Kişinin bildirimleri ----
  async list(auth: Auth, q: z.infer<typeof noticeQuery>): Promise<Page<Notice> & { unread: number }> {
    const mine = this.db.selectFrom('notifications as n').where('n.user_id', '=', auth.userId);
    const shown = q.unread === '1' ? mine.where('n.read_at', 'is', null) : mine;
    const [items, total, unread] = await Promise.all([
      shown.leftJoin('events as e', 'e.id', 'n.event_id').select(['n.id', 'n.kind', 'n.title', 'n.body', 'n.link', 'n.read_at', 'n.created_at', 'e.name']).orderBy('n.created_at', 'desc').orderBy('n.id').limit(PAGE).offset((q.page - 1) * PAGE).execute(),
      shown.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow(), this.unread(auth),
    ]);
    return { items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, event: n.name, read: !!n.read_at, createdAt: n.created_at.toISOString() })), total: Number(total.n), page: q.page, pageSize: PAGE, unread: unread.count };
  }
  async unread(auth: Auth) {
    const r = await this.db.selectFrom('notifications').select((eb) => eb.fn.countAll<string>().as('n')).where('user_id', '=', auth.userId).where('read_at', 'is', null).executeTakeFirstOrThrow();
    return { count: Number(r.n) };
  }
  async read(auth: Auth, ids?: string[]) {
    let q = this.db.updateTable('notifications').set({ read_at: new Date() }).where('user_id', '=', auth.userId).where('read_at', 'is', null);
    if (ids) { if (!ids.length) return; q = q.where('id', 'in', ids); }
    await q.execute();
  }

  // ---- Duyurular ----
  async announcements(auth: Auth, eventId: string): Promise<Announcement[]> {
    let q = this.db.selectFrom('announcements as a').leftJoin('users as u', 'u.id', 'a.created_by').selectAll('a').select('u.full_name').where('a.event_id', '=', eventId).orderBy('a.publish_at', 'desc').limit(200);
    if (!isOrganizer(auth, eventId)) {
      const roles = rolesIn(auth, eventId);
      q = q.where('a.dispatched_at', 'is not', null).where((eb) => eb.or([eb('a.is_public', '=', true), sql<boolean>`a.audience && ${sql.val(roles)}::role_name[]`]));
    }
    return (await q.execute()).map((a) => ({ id: a.id, title: a.title, body: a.body, audience: parseRoles(a.audience), isPublic: a.is_public, sendEmail: a.send_email, publishAt: a.publish_at.toISOString(), published: !!a.dispatched_at, author: a.full_name }));
  }
  async saveAnnouncement(auth: Auth, eventId: string, id: string | null, a: AnnouncementInput, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const publishAt = a.publishAt ? new Date(a.publishAt) : new Date();
      const row = { title: a.title, body: a.body, audience: sql<EventRole[]>`${sql.val(a.audience)}::role_name[]`, is_public: a.isPublic, send_email: a.sendEmail, publish_at: publishAt };
      if (id) {
        const old = await trx.selectFrom('announcements').selectAll().where('id', '=', id).where('event_id', '=', eventId).forUpdate().executeTakeFirst();
        if (!old) throw notFound('Duyuru bulunamadı.');
        // Yayınlanan duyuru bildirim olarak dağıtılmıştır; sessizce değiştirmek alıcıların gördüğüyle çelişir.
        if (old.dispatched_at) throw conflict('published', 'Yayınlanmış duyuru değiştirilemez. Silip yenisini yazabilirsin.');
        await trx.updateTable('announcements').set(row as never).where('id', '=', id).execute();
      } else id = (await trx.insertInto('announcements').values({ event_id: eventId, created_by: auth.userId, ...row } as never).returning('id').executeTakeFirstOrThrow()).id;
      await audit(trx, { actorId: auth.userId, action: 'announcement.saved', eventId, entityType: 'announcement', entityId: id!, detail: { title: a.title, publishAt: publishAt.toISOString() }, ip });
    });
  }
  async removeAnnouncement(auth: Auth, eventId: string, id: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const a = await trx.deleteFrom('announcements').where('id', '=', id).where('event_id', '=', eventId).returning('title').executeTakeFirst();
      if (!a) throw notFound('Duyuru bulunamadı.');
      await trx.deleteFrom('notifications').where('dedupe_key', '=', `announcement:${id}`).execute();
      // Gönderilmemiş e-postalar da iptal olur; gönderilenlerin kaydı kalır.
      await trx.deleteFrom('email_outbox').where('dedupe_key', 'like', `announcement:${id}:%`).where('status', 'in', ['queued', 'failed']).execute();
      await audit(trx, { actorId: auth.userId, action: 'announcement.removed', eventId, entityType: 'announcement', entityId: id, detail: { title: a.title }, ip });
    });
  }

  // ---- E-posta şablonları (eventId boşsa bütün etkinliklerin varsayılanı) ----
  async templates(eventId: string | null): Promise<MailTemplate[]> {
    const rows = await this.db.selectFrom('email_templates').select(['event_id', 'key', 'subject', 'body']).where((eb) => eb.or([eb('event_id', 'is', null), ...(eventId ? [eb('event_id', '=', eventId)] : [])])).execute();
    return Object.entries(TEMPLATE_INFO).filter(([k]) => !eventId || !DEFAULT_TEMPLATES[k].token).map(([key, info]) => {
      const own = rows.find((r) => r.key === key && r.event_id === eventId), used = own ?? rows.find((r) => r.key === key) ?? DEFAULT_TEMPLATES[key];
      return { key, label: info.label, subject: used.subject, body: used.body, isCustom: !!own, placeholders: [...COMMON_FIELDS, ...info.fields].filter((f) => eventId || !DEFAULT_TEMPLATES[key].token || !f.startsWith('etkinlik')) };
    });
  }
  async saveTemplate(auth: Auth, eventId: string | null, key: string, t: z.infer<typeof mailTemplateSchema> | null, ip: string) {
    const info = Object.hasOwn(TEMPLATE_INFO, key) ? TEMPLATE_INFO[key] : undefined;
    if (!info || (eventId && DEFAULT_TEMPLATES[key].token)) throw notFound('Şablon bulunamadı.');
    if (t) {
      const known = [...COMMON_FIELDS, ...info.fields];
      for (const f of ['subject', 'body'] as const) {
        const wrong = [...t[f].matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).find((k) => !known.includes(k));
        if (wrong !== undefined) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { [f]: `{{${wrong}}} bu e-postada kullanılamaz` });
      }
      if (DEFAULT_TEMPLATES[key].token && !/\{\{\s*baglanti\s*\}\}/.test(t.body)) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { body: 'Metinde {{baglanti}} bulunmalı' });
    }
    await this.db.transaction().execute(async (trx) => {
      if (eventId) await lockActiveEvent(trx, eventId);
      if (t) await trx.insertInto('email_templates').values({ event_id: eventId, key, ...t, updated_by: auth.userId }).onConflict((oc) => oc.columns(['event_id', 'key']).doUpdateSet({ ...t, updated_by: auth.userId, updated_at: new Date() })).execute();
      else await trx.deleteFrom('email_templates').where('key', '=', key).where('event_id', eventId ? '=' : 'is', eventId).execute();
      await audit(trx, { actorId: auth.userId, action: t ? 'email_template.saved' : 'email_template.reset', eventId, detail: { key }, ip });
    });
  }
}
/** Enum dizisi sürücüden "{a,b}" metni olarak gelir. */
const parseRoles = (v: unknown): EventRole[] => (Array.isArray(v) ? v : String(v).replace(/[{}]/g, '').split(',').filter(Boolean)) as EventRole[];
