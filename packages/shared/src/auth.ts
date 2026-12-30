import { z } from 'zod';
import { ASSIGNABLE_ROLES, blankToNull, email, httpUrl, pageQuery, phone, type Role } from './common';

export const password = z.string().min(10, 'Şifre en az 10 karakter olmalı').max(128, 'Şifre en fazla 128 karakter olabilir');
/** Ad, e-postalarda geçer: satır sonu ve bağlantı kabul edilmez, yoksa kayıt formuyla başkasına sahte metin gönderilebilirdi. */
export const fullName = z.string().trim().min(2, 'Adını ve soyadını yaz').max(120).refine((v) => !/[\p{Cc}\p{Zl}\p{Zp}<>@:/\\]|\.[a-z]{2,}/u.test(v), 'Adında satır sonu, bağlantı veya < > @ : / işareti olamaz');

export const registerSchema = z.object({ email, fullName });
export const loginSchema = z.object({ email, password: z.string().min(1, 'Şifreni yaz').max(128) });
export const forgotSchema = z.object({ email });
export const completeTokenSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Mevcut şifreni yaz').max(128), newPassword: password });
export const profileSchema = z.object({
  fullName,
  phone: blankToNull(phone),
  bio: blankToNull(z.string().trim().max(1000)),
  githubUrl: blankToNull(httpUrl),
  portfolioUrl: blankToNull(httpUrl),
});

export const createUserSchema = z.object({ email, fullName });
export const userStatusSchema = z.object({ status: z.enum(['active', 'disabled']), reason: z.string().trim().min(5, 'En az 5 karakterlik bir gerekçe yaz').max(500) });
export const userListQuery = pageQuery.extend({
  search: z.string().trim().max(100).default(''),
  status: z.enum(['pending', 'active', 'disabled']).optional(),
  sort: z.enum(['created_at', 'full_name', 'email']).default('created_at'),
  dir: z.enum(['asc', 'desc']).default('desc'),
});
/** problem: gönderilemeyenler ve en az bir kez başarısız olup yeniden denenecekler. */
export const emailListQuery = pageQuery.extend({ filter: z.enum(['all', 'problem']).default('all') });
export const assignRoleSchema = z.object({ email, role: z.enum(ASSIGNABLE_ROLES) });
const months = z.coerce.number('Ay sayısı yaz').int().min(1, 'En az 1 ay').max(120, 'En fazla 120 ay');
export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Şifreni yaz').max(128) });
export const appSettingsSchema = z.object({
  retention: z.object({ transcriptMonths: months, applicantMonths: months, mailMonths: months }),
  studentEmailDomains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Alan adı örneği: ogr.universite.edu.tr')).min(1, 'En az bir alan adı gerekli').max(10),
});
export const auditQuery = pageQuery.extend({ action: z.string().trim().max(60).default('') });

export interface Me {
  id: string; email: string; fullName: string; phone: string | null; bio: string | null;
  githubUrl: string | null; portfolioUrl: string | null; mustChangePassword: boolean;
  isSystemAdmin: boolean;
  roles: { role: Role; eventId: string | null; eventName: string | null }[];
  csrfToken: string;
}
export interface SessionInfo { id: string; ip: string | null; userAgent: string | null; createdAt: string; lastSeenAt: string; current: boolean }
export interface UserRow { id: string; email: string; fullName: string; status: 'pending' | 'active' | 'disabled'; isSystemAdmin: boolean; roleCount: number; createdAt: string }
export interface AuditRow { id: string; action: string; actorName: string | null; eventName: string | null; entityType: string | null; entityId: string | null; detail: Record<string, unknown>; ip: string | null; createdAt: string }
export interface EmailRow { id: string; toEmail: string; templateKey: string; status: 'queued' | 'sending' | 'sent' | 'failed'; attempts: number; lastError: string | null; nextAttemptAt: string | null; createdAt: string; sentAt: string | null }
/** Yalnızca geliştirme ortamında dolu: file = dosyaya yazılıyor, off = gönderim kapalı. */
export interface MailHint { devMail?: 'file' | 'off' }
