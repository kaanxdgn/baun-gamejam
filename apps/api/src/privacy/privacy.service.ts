import { Inject, Injectable } from '@nestjs/common';
import { type SqlBool, sql } from 'kysely';
import { type Auth, isAdmin } from '../common/access';
import { clearPasswordAttempts, requirePasswordAttempt } from '../auth/login-throttle';
import { audit } from '../common/audit';
import { verifyPassword } from '../common/crypto';
import { badRequest, conflict, notFound } from '../common/errors';
import { IntervalWorker } from '../common/interval.worker';
import { readSettings } from '../common/settings';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Trx } from '../db/database';
import { FilesService } from '../files/files.service';

/**
 * Başvurunun kişisel alanlarını geri dönüşsüz siler. Kategori, fakülte, sınıf ve sonuç kalır;
 * böylece geçmiş yılların istatistikleri değişmez ama kişiye bağlanamaz.
 */
async function anonymize(trx: Trx, ids: string[]) {
  if (!ids.length) return;
  await trx.updateTable('applications').set({
    full_name: 'Silinmiş kayıt', phone: '', gpa: 0, email: sql`'silindi-' || id || '@example.invalid'`, github_url: null, portfolio_url: null, experience: null, tools: null, motivation: null, extra: '{}', anonymized_at: new Date(),
    // Numara alanı rakam ister ve etkinlikte tekildir; gerçek numarayla ilgisi olmayan rastgele değer yazılır.
    student_no: sql`'99' || lpad((floor(random() * 1e13))::bigint::text, 13, '0')`,
  }).where('id', 'in', ids).where('anonymized_at', 'is', null).execute();
  await trx.updateTable('application_reviews').set({ private_note: '' }).where('application_id', 'in', ids).execute();
}

@Injectable()
export class PrivacyService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  async periods() { return (await readSettings(this.db)).retention; }

  /** Kişinin sistemdeki kendi verisi. Başkalarının özel notu ve jüri kimliği kişinin verisi değildir, eklenmez. */
  async export(auth: Auth) {
    const id = auth.userId;
    const [user, roles, applications, attendance, teams, certificates, media, questions, earnings, creativeInputs, comments, ratings, devlogs, supportRequests] = await Promise.all([
      this.db.selectFrom('users').select(['email', 'full_name', 'phone', 'bio', 'github_url', 'portfolio_url', 'created_at']).where('id', '=', id).executeTakeFirstOrThrow(),
      this.db.selectFrom('role_assignments as r').leftJoin('events as e', 'e.id', 'r.event_id').select(['r.role', 'e.name as event', 'r.created_at']).where('r.user_id', '=', id).execute(),
      this.db.selectFrom('applications as a').innerJoin('events as e', 'e.id', 'a.event_id').innerJoin('departments as d', 'd.id', 'a.department_id').select(['e.name as event', 'a.full_name', 'a.student_no', 'a.phone', 'a.email', 'd.name as department', 'a.class_year', 'a.gpa', 'a.category', 'a.github_url', 'a.portfolio_url', 'a.experience', 'a.tools', 'a.motivation', 'a.extra', 'a.status', 'a.created_at']).where('a.user_id', '=', id).execute(),
      this.db.selectFrom('attendance_records as r').innerJoin('attendance_sessions as s', 's.id', 'r.session_id').innerJoin('trainings as t', 't.id', 's.training_id').select(['t.title as training', 's.label', 'r.status', 'r.recorded_at']).where('r.user_id', '=', id).execute(),
      this.db.selectFrom('team_members as m').innerJoin('teams as t', 't.id', 'm.team_id').select(['t.name as team', 'm.duty', 'm.joined_at', 'm.left_at']).where('m.user_id', '=', id).execute(),
      this.db.selectFrom('certificates').select(['serial_no', 'title', 'body', 'issued_at', 'revoked_at']).where('user_id', '=', id).execute(),
      this.db.selectFrom('media_posts').select(['caption', 'is_public', 'created_at']).where('author_id', '=', id).where('status', '<>', 'removed').execute(),
      this.db.selectFrom('training_questions').select(['body', 'created_at']).where('author_id', '=', id).execute(),
      this.db.selectFrom('earnings as x').innerJoin('trainings as t', 't.id', 'x.training_id').select(['t.title as training', 'x.approved_minutes', 'x.amount_kurus', 'x.status']).where('x.user_id', '=', id).execute(),
      this.db.selectFrom('creative_inputs as c').innerJoin('events as e', 'e.id', 'c.event_id').select(['e.name as event', 'c.kind', 'c.value', 'c.updated_at']).where('c.user_id', '=', id).orderBy('c.kind').orderBy('c.position').execute(),
      this.db.selectFrom('media_comments').select(['body', 'created_at']).where('author_id', '=', id).where('status', '<>', 'removed').execute(),
      this.db.selectFrom('training_ratings as r').innerJoin('trainings as t', 't.id', 'r.training_id').select(['t.title as training', 'r.rating', 'r.comment', 'r.created_at']).where('r.user_id', '=', id).execute(),
      this.db.selectFrom('devlogs').select(['title', 'body', 'created_at']).where('author_id', '=', id).execute(),
      this.db.selectFrom('support_requests').select(['subject', 'body', 'status', 'created_at']).where('created_by', '=', id).execute(),
    ]);
    return { exportedAt: new Date().toISOString(), user, roles, applications, attendance, teams, certificates, media, questions, earnings, creativeInputs, comments, ratings, devlogs, supportRequests };
  }

  async eraseSelf(auth: Auth, password: string, ip: string) {
    const u = await this.db.selectFrom('users').select('password_hash').where('id', '=', auth.userId).executeTakeFirstOrThrow();
    await requirePasswordAttempt(this.db, auth.userId, ip);
    if (!u.password_hash || !(await verifyPassword(u.password_hash, password))) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { password: 'Şifre hatalı' });
    await clearPasswordAttempts(this.db, auth.userId, ip);
    if (isAdmin(auth)) throw conflict('is_admin', 'Sistem yöneticisi hesabı silinemez. Önce başka bir yönetici yetkini kaldırmalı.');
    await this.erase(auth.userId, auth.userId, ip);
  }

  /** Hesap satırı kalır ama kişiye bağlanamaz: oyun, puan ve yoklama kayıtlarının bütünlüğü bozulmaz. */
  async erase(actorId: string, userId: string, ip: string) {
    const files = await this.db.transaction().execute(async (trx) => {
      // Başvuru ve takım işlemleri önce etkinliği kilitler; burada da aynı sıra izlenir, yoksa iki işlem birbirini bekleyip kilitlenir.
      await sql`SELECT id FROM events WHERE status <> 'archived' AND id IN (SELECT event_id FROM role_assignments WHERE user_id = ${userId} UNION SELECT event_id FROM applications WHERE user_id = ${userId}) ORDER BY id FOR UPDATE`.execute(trx);
      const u = await trx.selectFrom('users').select(['id', 'erased_at']).where('id', '=', userId).forUpdate().executeTakeFirst();
      if (!u) throw notFound('Kullanıcı bulunamadı.');
      if (u.erased_at) throw conflict('erased', 'Bu hesap zaten silinmiş.');
      const roles = await trx.selectFrom('role_assignments as r').leftJoin('events as e', 'e.id', 'r.event_id').select(['r.id', 'r.role', 'r.event_id', 'e.status', 'e.name']).where('r.user_id', '=', userId).execute();
      if (roles.some((r) => r.role === 'system_admin')) throw conflict('is_admin', 'Sistem yöneticisi hesabı silinemez. Önce yöneticilik yetkisini kaldır.');
      const running = roles.find((r) => r.role === 'organizer' && r.status !== 'archived');
      if (running) throw conflict('organizer', `${running.name} etkinliğinin organizatörüsün. Önce sistem yöneticisi bu görevi başkasına vermeli.`);
      if (await trx.selectFrom('earnings').select('id').where('user_id', '=', userId).limit(1).executeTakeFirst()) throw conflict('has_earnings', 'Hakediş kaydı olan hesap, mali kayıtlar saklandığı sürece silinemez. Hesabın kapatılması için sistem yöneticisine yaz.');
      const apps = await trx.selectFrom('applications').select(['id', 'transcript_file_id']).where('user_id', '=', userId).execute();
      const posts = await trx.selectFrom('media_posts').select(['id', 'file_id', 'thumbnail_file_id']).where('author_id', '=', userId).where('status', '<>', 'removed').execute();
      // Süren etkinliklerden ayrılır; arşivdeki rol kayıtları yalnızca sayı olarak kalır.
      const live = roles.filter((r) => r.event_id && r.status !== 'archived').map((r) => r.id);
      if (live.length) await trx.deleteFrom('role_assignments').where('id', 'in', live).execute();
      await trx.updateTable('applications').set({ status: 'withdrawn' }).where('user_id', '=', userId).where('status', 'in', ['submitted', 'waitlisted', 'accepted']).where((eb) => eb.exists(eb.selectFrom('events as e').select('e.id').whereRef('e.id', '=', 'applications.event_id').where('e.status', '<>', 'archived'))).execute();
      await trx.updateTable('invitations').set({ status: 'cancelled' }).where('status', '=', 'pending').where('application_id', 'in', apps.length ? apps.map((a) => a.id) : ['00000000-0000-0000-0000-000000000000']).execute();
      await anonymize(trx, apps.map((a) => a.id));
      if (posts.length) await trx.updateTable('media_posts').set({ status: 'removed', caption: '', is_public: false }).where('id', 'in', posts.map((p) => p.id)).execute();
      // Etiketlenenlere giden bildirimde paylaşanın adı yazar.
      if (posts.length) await trx.deleteFrom('notifications').where('dedupe_key', 'in', posts.map((p) => `tag:${p.id}`)).execute();
      await trx.updateTable('media_comments').set({ status: 'removed', body: '-' }).where('author_id', '=', userId).execute();
      for (const t of ['media_tags', 'media_likes', 'notifications', 'sessions', 'account_tokens', 'creative_inputs'] as const) await trx.deleteFrom(t).where('user_id', '=', userId).execute();
      await trx.deleteFrom('email_outbox').where('user_id', '=', userId).execute();
      await trx.updateTable('users').set({ email: `silindi-${userId}@example.invalid`, full_name: 'Silinmiş kullanıcı', phone: null, bio: null, github_url: null, portfolio_url: null, password_hash: null, status: 'disabled', email_verified_at: null, erased_at: new Date() }).where('id', '=', userId).execute();
      const list = [...apps.map((a) => a.transcript_file_id), ...posts.flatMap((p) => [p.file_id, p.thumbnail_file_id])].filter((x): x is string => !!x);
      for (const f of list) await this.files.markDeleted(trx, f);
      await audit(trx, { actorId, action: 'user.erased', entityType: 'user', entityId: userId, ip });
      return list;
    });
    for (const f of files) await this.files.purge(f);
  }

  /** Süreler panelden ayarlanır. Tekrar çalıştırmak zararsızdır. */
  async applyRetention() {
    const { retention: r } = await readSettings(this.db);
    const ended = (months: number) => sql<SqlBool>`e.results_at < now() - make_interval(months => ${months})`;
    const transcripts = await this.db.selectFrom('files as f').innerJoin('events as e', 'e.id', 'f.event_id').select('f.id').where('f.purpose', '=', 'transcript').where('f.deleted_at', 'is', null).where(ended(r.transcriptMonths)).limit(500).execute();
    for (const t of transcripts) { await this.files.markDeleted(this.db, t.id); await this.files.purge(t.id); }
    const apps = await this.db.selectFrom('applications as a').innerJoin('events as e', 'e.id', 'a.event_id').select('a.id').where('a.anonymized_at', 'is', null).where(ended(r.applicantMonths)).limit(1000).execute();
    await this.db.transaction().execute((trx) => anonymize(trx, apps.map((a) => a.id)));
    const days = (n: number) => new Date(Date.now() - n * 86_400_000);
    const count = async (q: { executeTakeFirst(): Promise<{ numDeletedRows: bigint }> }) => Number((await q.executeTakeFirst()).numDeletedRows);
    const mails = await count(this.db.deleteFrom('email_outbox').where('status', 'in', ['sent', 'failed']).where('created_at', '<', sql<Date>`now() - make_interval(months => ${r.mailMonths})`));
    const sessions = await count(this.db.deleteFrom('sessions').where((eb) => eb.or([eb('expires_at', '<', days(30)), eb('revoked_at', '<', days(30))])));
    await this.db.deleteFrom('account_tokens').where('expires_at', '<', days(7)).execute();
    await this.db.deleteFrom('attendance_qr_tokens').where('expires_at', '<', days(1)).execute();
    await this.db.deleteFrom('login_throttles').where('window_started_at', '<', days(1)).execute();
    await this.db.deleteFrom('notifications').where('read_at', '<', days(365)).execute();
    const result = { transcripts: transcripts.length, applications: apps.length, mails, sessions };
    if (transcripts.length || apps.length) await audit(this.db, { actorId: null, action: 'retention.applied', detail: result });
    return result;
  }
}

@Injectable()
export class RetentionWorker extends IntervalWorker {
  protected override readonly everyMs = 3600_000;
  constructor(@Inject(CONFIG) protected readonly config: Config, private readonly privacy: PrivacyService) { super(); }
  async tick() { const r = await this.privacy.applyRetention(); return r.transcripts + r.applications; }
}
