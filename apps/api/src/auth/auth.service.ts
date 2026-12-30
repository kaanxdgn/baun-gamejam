import { setTimeout as wait } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import type { changePasswordSchema, completeTokenSchema, loginSchema, Me, profileSchema, registerSchema, SessionInfo } from '@gj/shared';
import type { z } from 'zod';
import { type AppRequest, type Auth, isAdmin } from '../common/access';
import { audit } from '../common/audit';
import { hashPassword, sha256, verifyPassword } from '../common/crypto';
import { AppError, badRequest, notFound } from '../common/errors';
import { isStudentEmail, readSettings } from '../common/settings';
import { DATABASE, type Database } from '../db/database';
import { enqueueEmail } from '../mail/outbox';
import { clearLoginAttempts, clearPasswordAttempts, consumeLoginAttempt, requirePasswordAttempt, unlockLogin } from './login-throttle';
import { IDLE_MS, SessionService } from './session.service';

const ACCOUNT_MAILS = ['password_reset', 'account_exists', 'account_activation'];

@Injectable()
export class AuthService {
  /** Hesap yokken de şifre özeti hesaplanır; yanıt süresi hesabın varlığını ele vermez. */
  private readonly dummyHash = hashPassword('bu-hesap-yok-ama-sure-ayni');
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly sessions: SessionService) {}

  /** Yanıt her durumda aynıdır; sonuç yalnızca e-posta sahibine gider. */
  async register(input: z.infer<typeof registerSchema>, ip?: string) {
    const settings = await readSettings(this.db);
    if (!isStudentEmail(input.email, settings))
      throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { email: `Üniversite e-postanı kullan (${settings.studentEmailDomains.map((d) => '@' + d).join(', ')})` });
    await this.db.transaction().execute(async (trx) => {
      const created = await trx.insertInto('users').values({ email: input.email, full_name: input.fullName })
        .onConflict((oc) => oc.column('email').doNothing()).returning('id').executeTakeFirst();
      if (created) {
        await enqueueEmail(trx, { to: input.email, userId: created.id, template: 'account_activation' });
        await audit(trx, { actorId: created.id, action: 'user.registered', entityType: 'user', entityId: created.id, ip });
        return;
      }
      await this.enqueueRecovery(trx, input.email, 'account_exists');
    });
  }

  /** Kayıtlı adreste iş daha uzun sürer; en az bekleme süresi bu farkı gizler. */
  async forgotPassword(email: string) {
    await Promise.all([this.db.transaction().execute((trx) => this.enqueueRecovery(trx, email, 'password_reset')), wait(200)]);
  }

  private async enqueueRecovery(trx: Parameters<typeof enqueueEmail>[0], email: string, template: 'password_reset' | 'account_exists') {
    // Kilit, aynı anda gelen isteklerin dakika sınırını birlikte geçmesini önler.
    const user = await trx.selectFrom('users').select(['id', 'status']).where('email', '=', email).forUpdate().executeTakeFirst();
    if (!user || user.status === 'disabled') return;
    // Aynı kişiye dakikada en fazla bir e-posta: başkasının kutusunu doldurmayı önler.
    const recent = await trx.selectFrom('email_outbox').select('id').where('user_id', '=', user.id)
      .where('template_key', 'in', ACCOUNT_MAILS)
      .where('created_at', '>', new Date(Date.now() - 60_000)).executeTakeFirst();
    if (recent) return;
    const key = user.status === 'pending' ? 'account_activation' : template;
    // Daha önce gönderilemeyip bekleyen e-posta varsa ikincisi eklenmez, o öne alınır; yoksa eskisi sonradan gidip yeni bağlantıyı geçersiz kılardı.
    const waiting = await trx.updateTable('email_outbox').set({ to_email: email, template_key: key, attempts: 0, next_attempt_at: new Date(), created_at: new Date() })
      .where('user_id', '=', user.id).where('template_key', 'in', ACCOUNT_MAILS).where('status', '=', 'queued').executeTakeFirst();
    if (!waiting.numUpdatedRows) await enqueueEmail(trx, { to: email, userId: user.id, template: key });
  }

  /** Etkinleştirme ve sıfırlama bağlantısı. Anahtar tek UPDATE ile harcanır; iki istekten yalnızca biri başarılı olur. */
  async completeToken(input: z.infer<typeof completeTokenSchema>, req: AppRequest) {
    const passwordHash = await hashPassword(input.password);
    return this.db.transaction().execute(async (trx) => {
      const token = await trx.updateTable('account_tokens').set({ used_at: new Date() })
        .where('token_hash', '=', sha256(input.token)).where('used_at', 'is', null).where('expires_at', '>', new Date())
        .returning(['user_id', 'purpose']).executeTakeFirst();
      if (!token) throw badRequest('token_invalid', 'Bağlantının süresi dolmuş veya daha önce kullanılmış. Yeni bir bağlantı iste.');
      const user = await trx.selectFrom('users').select(['status', 'email']).where('id', '=', token.user_id).forUpdate().executeTakeFirstOrThrow();
      if (user.status === 'disabled') throw new AppError(403, 'account_disabled', 'Bu hesap kapatılmış. Organizatörle iletişime geç.');
      rejectWeak(input.password, user.email, 'password');
      await trx.updateTable('users').set({ password_hash: passwordHash, status: 'active', must_change_password: false, email_verified_at: new Date() }).where('id', '=', token.user_id).execute();
      await trx.updateTable('account_tokens').set({ used_at: new Date() }).where('user_id', '=', token.user_id).where('used_at', 'is', null).execute();
      await this.sessions.revokeAll(trx, token.user_id);
      await unlockLogin(trx, user.email, req.ip ?? 'unknown');
      await audit(trx, { actorId: token.user_id, action: token.purpose === 'activation' ? 'user.activated' : 'user.password_reset', entityType: 'user', entityId: token.user_id, ip: req.ip });
      return this.sessions.create(trx, token.user_id, req);
    });
  }

  async login(input: z.infer<typeof loginSchema>, req: AppRequest) {
    const ip = req.ip ?? 'unknown';
    if (!(await consumeLoginAttempt(this.db, input.email, ip)))
      throw new AppError(429, 'login_locked', 'Çok fazla deneme yapıldı. 15 dakika sonra tekrar dene veya şifreni sıfırla.');
    const user = await this.db.selectFrom('users').select(['id', 'password_hash', 'status']).where('email', '=', input.email).executeTakeFirst();
    const ok = await verifyPassword(user?.password_hash ?? (await this.dummyHash), input.password);
    if (!user?.password_hash || !ok || user.status !== 'active') {
      await audit(this.db, { actorId: null, action: 'auth.login_failed', entityType: 'user', entityId: user?.id, ip });
      throw new AppError(401, 'login_failed', 'E-posta veya şifre hatalı.');
    }
    await clearLoginAttempts(this.db, input.email, ip);
    return this.db.transaction().execute(async (trx) => {
      await audit(trx, { actorId: user.id, action: 'auth.login', entityType: 'user', entityId: user.id, ip });
      return this.sessions.create(trx, user.id, req);
    });
  }

  async logout(auth: Auth) {
    await this.db.updateTable('sessions').set({ revoked_at: new Date() }).where('id', '=', auth.sessionId).execute();
  }

  /** Bütün oturumlar kapanır, bu cihaza yeni oturum açılır. */
  async changePassword(auth: Auth, input: z.infer<typeof changePasswordSchema>, req: AppRequest) {
    const user = await this.db.selectFrom('users').select(['password_hash', 'email']).where('id', '=', auth.userId).executeTakeFirstOrThrow();
    await requirePasswordAttempt(this.db, auth.userId, req.ip ?? 'unknown');
    if (!(await verifyPassword(user.password_hash!, input.currentPassword)))
      throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { currentPassword: 'Mevcut şifre hatalı' });
    await clearPasswordAttempts(this.db, auth.userId, req.ip ?? 'unknown');
    if (input.currentPassword === input.newPassword) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { newPassword: 'Yeni şifre eskisinden farklı olmalı' });
    rejectWeak(input.newPassword, user.email, 'newPassword');
    const passwordHash = await hashPassword(input.newPassword);
    return this.db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ password_hash: passwordHash, must_change_password: false }).where('id', '=', auth.userId).execute();
      await trx.updateTable('account_tokens').set({ used_at: new Date() }).where('user_id', '=', auth.userId).where('used_at', 'is', null).execute();
      await this.sessions.revokeAll(trx, auth.userId);
      await audit(trx, { actorId: auth.userId, action: 'user.password_changed', entityType: 'user', entityId: auth.userId, ip: req.ip });
      return this.sessions.create(trx, auth.userId, req);
    });
  }

  async me(auth: Auth): Promise<Me> {
    const u = await this.db.selectFrom('users').selectAll().where('id', '=', auth.userId).executeTakeFirstOrThrow();
    const roles = await this.db.selectFrom('role_assignments as r').leftJoin('events as e', 'e.id', 'r.event_id')
      .select(['r.role', 'r.event_id as eventId', 'e.name as eventName']).where('r.user_id', '=', auth.userId).orderBy('r.created_at', 'desc').execute();
    return {
      id: u.id, email: u.email, fullName: u.full_name, phone: u.phone, bio: u.bio, githubUrl: u.github_url, portfolioUrl: u.portfolio_url,
      mustChangePassword: u.must_change_password, isSystemAdmin: isAdmin(auth), roles, csrfToken: this.sessions.csrfToken(auth.sessionId),
    };
  }

  async updateProfile(auth: Auth, p: z.infer<typeof profileSchema>) {
    await this.db.updateTable('users').set({ full_name: p.fullName, phone: p.phone, bio: p.bio, github_url: p.githubUrl, portfolio_url: p.portfolioUrl }).where('id', '=', auth.userId).execute();
  }

  async listSessions(auth: Auth): Promise<SessionInfo[]> {
    const rows = await this.db.selectFrom('sessions').select(['id', 'ip', 'user_agent', 'created_at', 'last_seen_at'])
      .where('user_id', '=', auth.userId).where('revoked_at', 'is', null).where('expires_at', '>', new Date()).where('last_seen_at', '>', new Date(Date.now() - IDLE_MS)).orderBy('last_seen_at', 'desc').limit(50).execute();
    return rows.map((r) => ({ id: r.id, ip: r.ip, userAgent: r.user_agent, createdAt: r.created_at.toISOString(), lastSeenAt: r.last_seen_at.toISOString(), current: r.id === auth.sessionId }));
  }

  /** user_id koşulu olmadan başka kullanıcının oturumu kapatılabilirdi (IDOR). */
  async revokeSession(auth: Auth, id: string) {
    const r = await this.db.updateTable('sessions').set({ revoked_at: new Date() }).where('id', '=', id).where('user_id', '=', auth.userId).where('revoked_at', 'is', null).executeTakeFirst();
    if (!r.numUpdatedRows) throw notFound('Oturum bulunamadı.');
  }
}

const COMMON = ['1234567890', '0123456789', 'password', 'qwertyuiop', 'sifre12345', 'balikesir', 'gamejam'];
function rejectWeak(password: string, email: string, field: string) {
  const p = password.toLowerCase();
  const local = email.split('@')[0].toLowerCase();
  const weak = new Set(p).size < 5 || (local.length >= 4 && p.includes(local)) || COMMON.some((c) => p.replace(/[0-9!.]+$/, '') === c || p === c);
  if (weak) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { [field]: 'Bu şifre kolay tahmin edilir. Birkaç kelimeden oluşan daha uzun bir şifre seç.' });
}
