import { Inject, Injectable } from '@nestjs/common';
import type { appSettingsSchema, createUserSchema, EmailRow, emailListQuery, Page, userListQuery, UserRow, userStatusSchema } from '@gj/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { readFaculties } from '../applications/applicant.service';
import { SessionService } from '../auth/session.service';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { readSettings } from '../common/settings';
import { DATABASE, type Database, type Trx } from '../db/database';
import { enqueueEmail } from '../mail/outbox';
import { likePattern } from './audit.service';

@Injectable()
export class AdminService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly sessions: SessionService) {}

  async listUsers(q: z.infer<typeof userListQuery>): Promise<Page<UserRow>> {
    let base = this.db.selectFrom('users as u');
    if (q.status) base = base.where('u.status', '=', q.status);
    if (q.search) base = base.where((eb) => eb.or([eb('u.full_name', 'ilike', likePattern(q.search)), eb(sql<string>`u.email::text`, 'ilike', likePattern(q.search))]));
    const total = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    const rows = await base.select(['u.id', 'u.email', 'u.full_name', 'u.status', 'u.created_at'])
      .select((eb) => [
        eb.exists(eb.selectFrom('role_assignments as r').select('r.id').whereRef('r.user_id', '=', 'u.id').where('r.role', '=', 'system_admin')).as('is_admin'),
        eb.selectFrom('role_assignments as r').whereRef('r.user_id', '=', 'u.id').where('r.event_id', 'is not', null).select((b) => b.fn.countAll<string>().as('n')).as('role_count'),
      ]).orderBy(`u.${q.sort}`, q.dir).orderBy('u.id').limit(q.pageSize).offset((q.page - 1) * q.pageSize).execute();
    return {
      items: rows.map((r) => ({ id: r.id, email: r.email, fullName: r.full_name, status: r.status, isSystemAdmin: Boolean(r.is_admin), roleCount: Number(r.role_count), createdAt: r.created_at.toISOString() })),
      total: Number(total.n), page: q.page, pageSize: q.pageSize,
    };
  }

  /** Şifre belirlenmez ve gösterilmez; kişi etkinleştirme bağlantısıyla kendisi belirler. */
  async createUser(auth: Auth, input: z.infer<typeof createUserSchema>, ip?: string) {
    return this.db.transaction().execute(async (trx) => {
      const u = await trx.insertInto('users').values({ email: input.email, full_name: input.fullName }).onConflict((oc) => oc.column('email').doNothing()).returning('id').executeTakeFirst();
      if (!u) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { email: 'Bu e-postayla bir hesap zaten var' });
      await enqueueEmail(trx, { to: input.email, userId: u.id, template: 'account_activation' });
      await audit(trx, { actorId: auth.userId, action: 'user.created', entityType: 'user', entityId: u.id, ip });
      return u;
    });
  }

  async setStatus(auth: Auth, userId: string, input: z.infer<typeof userStatusSchema>, ip?: string) {
    if (userId === auth.userId) throw conflict('self', 'Kendi hesabının durumunu değiştiremezsin.');
    await this.db.transaction().execute(async (trx) => {
      await lockAdmins(trx, auth);
      const u = await trx.selectFrom('users').select(['status', 'password_hash', 'email', 'erased_at']).where('id', '=', userId).forUpdate().executeTakeFirst();
      if (!u) throw notFound('Kullanıcı bulunamadı.');
      if (u.erased_at) throw conflict('erased', 'Bu hesap silinmiş, yeniden açılamaz.');
      // Şifresini hiç belirlememiş hesap "active" olamaz; etkinleştirme bekleyen duruma döner.
      const next = input.status === 'active' && !u.password_hash ? 'pending' : input.status;
      if (next === u.status) throw conflict('no_change', 'Hesap zaten bu durumda.');
      await trx.updateTable('users').set({ status: next }).where('id', '=', userId).execute();
      if (next === 'disabled') {
        await this.sessions.revokeAll(trx, userId);
        await trx.updateTable('account_tokens').set({ used_at: new Date() }).where('user_id', '=', userId).where('used_at', 'is', null).execute();
      }
      if (next === 'pending') await enqueueEmail(trx, { to: u.email, userId, template: 'account_activation' });
      await audit(trx, { actorId: auth.userId, action: 'user.status_changed', entityType: 'user', entityId: userId, detail: { from: u.status, to: next, reason: input.reason }, ip });
    });
  }

  async revokeSessions(auth: Auth, userId: string, ip?: string) {
    await this.db.transaction().execute(async (trx) => {
      if (!(await trx.selectFrom('users').select('id').where('id', '=', userId).executeTakeFirst())) throw notFound('Kullanıcı bulunamadı.');
      await this.sessions.revokeAll(trx, userId);
      await audit(trx, { actorId: auth.userId, action: 'user.sessions_revoked', entityType: 'user', entityId: userId, ip });
    });
  }

  async setAdmin(auth: Auth, userId: string, grant: boolean, ip?: string) {
    if (userId === auth.userId) throw conflict('self', 'Kendi yöneticilik yetkini değiştiremezsin.');
    await this.db.transaction().execute(async (trx) => {
      await lockAdmins(trx, auth);
      const u = await trx.selectFrom('users').select('status').where('id', '=', userId).executeTakeFirst();
      if (!u) throw notFound('Kullanıcı bulunamadı.');
      if (grant) {
        if (u.status !== 'active') throw conflict('not_active', 'Yalnızca etkin hesap yönetici olabilir.');
        const added = await trx.insertInto('role_assignments').values({ user_id: userId, role: 'system_admin', granted_by: auth.userId }).onConflict((oc) => oc.columns(['user_id', 'role', 'event_id']).doNothing()).returning('id').executeTakeFirst();
        if (!added) throw conflict('no_change', 'Bu kişi zaten sistem yöneticisi.');
      } else if (!(await trx.deleteFrom('role_assignments').where('user_id', '=', userId).where('role', '=', 'system_admin').returning('id').executeTakeFirst())) throw conflict('no_change', 'Bu kişi sistem yöneticisi değil.');
      await audit(trx, { actorId: auth.userId, action: grant ? 'role.granted' : 'role.revoked', entityType: 'user', entityId: userId, detail: { role: 'system_admin' }, ip });
    });
  }

  faculties() { return readFaculties(this.db, false); }
  async addFaculty(auth: Auth, name: string, ip?: string) {
    await this.db.insertInto('faculties').values({ name }).execute();
    await audit(this.db, { actorId: auth.userId, action: 'faculty.created', detail: { name }, ip });
  }
  async addDepartment(auth: Auth, d: { facultyId: string; name: string }, ip?: string) {
    await this.db.insertInto('departments').values({ faculty_id: d.facultyId, name: d.name }).execute();
    await audit(this.db, { actorId: auth.userId, action: 'department.created', detail: { name: d.name }, ip });
  }
  /** Silinmez, listeden kaldırılır; eski başvurular fakülte ve bölüm adını korur. */
  async setUnitActive(auth: Auth, table: 'faculties' | 'departments', id: string, isActive: boolean, ip?: string) {
    const r = await this.db.updateTable(table).set({ is_active: isActive }).where('id', '=', id).executeTakeFirst();
    if (!r.numUpdatedRows) throw notFound();
    await audit(this.db, { actorId: auth.userId, action: 'faculty.visibility_changed', entityType: table, entityId: id, detail: { isActive }, ip });
  }

  getSettings() { return readSettings(this.db); }
  async saveSettings(auth: Auth, value: z.infer<typeof appSettingsSchema>, ip?: string) {
    await this.db.transaction().execute(async (trx) => {
      const json = JSON.stringify(value);
      await trx.insertInto('app_settings').values({ key: 'general', value: json, updated_by: auth.userId })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: json, updated_by: auth.userId, updated_at: new Date() })).execute();
      await audit(trx, { actorId: auth.userId, action: 'settings.updated', detail: value, ip });
    });
  }

  async listEmails(q: z.infer<typeof emailListQuery>, eventId?: string): Promise<Page<EmailRow>> {
    let base = this.db.selectFrom('email_outbox');
    if (eventId) base = base.where('event_id', '=', eventId);
    if (q.filter === 'problem') base = base.where((eb) => eb.or([eb('status', '=', 'failed'), eb.and([eb('status', 'in', ['queued', 'sending']), eb('last_error', 'is not', null)])]));
    const total = await base.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    const rows = await base.selectAll().orderBy('created_at', 'desc').limit(q.pageSize).offset((q.page - 1) * q.pageSize).execute();
    return {
      items: rows.map((r) => ({ id: r.id, toEmail: r.to_email, templateKey: r.template_key, status: r.status, attempts: r.attempts, lastError: r.last_error, nextAttemptAt: r.status === 'queued' && r.last_error ? r.next_attempt_at.toISOString() : null, createdAt: r.created_at.toISOString(), sentAt: r.sent_at?.toISOString() ?? null })),
      total: Number(total.n), page: q.page, pageSize: q.pageSize,
    };
  }
  async retryEmail(auth: Auth, id: string, ip?: string, eventId?: string) {
    await this.db.transaction().execute(async (trx) => {
      let q = trx.updateTable('email_outbox').set({ status: 'queued', attempts: 0, next_attempt_at: new Date() }).where('id', '=', id).where('status', 'in', ['failed', 'queued']);
      if (eventId) q = q.where('event_id', '=', eventId);
      const r = await q.executeTakeFirst();
      if (!r.numUpdatedRows) throw conflict('not_retryable', 'Bu e-posta gönderilmiş veya şu anda gönderiliyor.');
      await audit(trx, { actorId: auth.userId, action: 'email.retried', eventId, entityType: 'email', entityId: id, ip });
    });
  }
}

/**
 * Yönetici sayısını etkileyen işlemler sıraya girer. Kimse kendini kapatamadığı için işlemi yapan yönetici her zaman kalır.
 * Yetki, sıra gelince yeniden okunur: beklerken yetkisi alınan yönetici kendisini kapatanı kapatamaz, sistem yöneticisiz kalmaz.
 */
async function lockAdmins(trx: Trx, auth: Auth) {
  await sql`SELECT pg_advisory_xact_lock(727002)`.execute(trx);
  const still = await trx.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select('r.id').where('r.user_id', '=', auth.userId).where('r.role', '=', 'system_admin').where('u.status', '=', 'active').executeTakeFirst();
  if (!still) throw forbidden();
}
