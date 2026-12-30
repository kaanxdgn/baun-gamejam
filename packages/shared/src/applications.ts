import { z } from 'zod';
import { decimal, httpUrl, pageQuery, phone, uuid } from './common';
import { fullName } from './auth';
import type { Criterion, FormField } from './event-config';

export const CATEGORIES = { programmer: 'Programcı', designer: 'Tasarımcı' } as const;
export type Category = keyof typeof CATEGORIES;
export type ApplicationStatus = 'submitted' | 'accepted' | 'waitlisted' | 'rejected' | 'withdrawn';
export const APPLICATION_STATUS: Record<ApplicationStatus, string> = { submitted: 'Değerlendiriliyor', accepted: 'Kabul edildi', waitlisted: 'Yedek listede', rejected: 'Kabul edilmedi', withdrawn: 'Geri çekildi' };
export type InvitationStatus = 'pending' | 'confirmed' | 'declined' | 'expired' | 'cancelled';
export const INVITATION_STATUS: Record<InvitationStatus, string> = { pending: 'Onay bekleniyor', confirmed: 'Katılımı onayladı', declined: 'Katılmayacak', expired: 'Süresi doldu', cancelled: 'İptal edildi' };
export const CLASS_YEARS: Record<number, string> = { 0: 'Hazırlık', 1: '1. sınıf', 2: '2. sınıf', 3: '3. sınıf', 4: '4. sınıf', 5: '5. sınıf', 6: '6. sınıf' };
export const TRANSCRIPT_MAX_BYTES = 10 * 1024 * 1024;
const category = z.enum(Object.keys(CATEGORIES) as [Category], 'Kategori seç');

export const applicationSchema = z.object({
  fullName, phone,
  studentNo: z.string().trim().regex(/^[0-9]{6,15}$/, 'Öğrenci numaran yalnızca rakamlardan oluşmalı'),
  facultyId: z.uuid('Fakülteni seç'), departmentId: z.uuid('Bölümünü seç'),
  classYear: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number('Sınıfını seç').int().min(0).max(6)),
  gpa: decimal(z.coerce.number('Not ortalamanı 4’lük sistemde yaz').min(0, 'Ortalama 0 ile 4 arasında olmalı').max(4, 'Ortalama 0 ile 4 arasında olmalı')),
  category,
  answers: z.record(z.string().max(40), z.unknown()).default({}),
});
export type ApplicationInput = z.infer<typeof applicationSchema>;

/** Yanıtları etkinliğin kendi soru tanımlarına göre denetler. Tanımsız anahtarlar atılır. */
export function checkAnswers(fields: FormField[], answers: Record<string, unknown>) {
  const values: Record<string, unknown> = {}, errors: Record<string, string> = {};
  for (const f of fields.filter((x) => x.isEnabled)) {
    let v = answers[f.key];
    if (typeof v === 'string') v = v.trim();
    const empty = v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);
    if (empty) { if (f.isRequired) errors[`answers.${f.key}`] = 'Bu alan zorunlu'; continue; }
    const bad = (m: string) => { errors[`answers.${f.key}`] = m; };
    if (f.fieldType === 'url') { const r = httpUrl.safeParse(v); if (!r.success) { bad(r.error.issues[0].message); continue; } }
    else if (f.fieldType === 'number') { v = Number(String(v).replace(',', '.')); if (!Number.isFinite(v)) { bad('Bir sayı yaz'); continue; } }
    else if (f.fieldType === 'checkbox') { if (v !== true) { bad('Geçersiz yanıt'); continue; } }
    else if (f.fieldType === 'select') { if (!f.options.includes(v as string)) { bad('Listeden bir seçenek seç'); continue; } }
    else if (f.fieldType === 'multiselect') { if (!Array.isArray(v) || v.some((x) => !f.options.includes(x))) { bad('Listeden seçenek seç'); continue; } v = [...new Set(v)]; }
    else if (typeof v !== 'string' || v.length > (f.fieldType === 'text' ? 300 : 3000)) { bad(`En fazla ${f.fieldType === 'text' ? 300 : 3000} karakter yaz`); continue; }
    values[f.key] = v;
  }
  return { values, errors };
}

export const invitationResponseSchema = z.object({ accept: z.boolean() });
const optionalFilter = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === '' ? undefined : v), s.optional());
export const applicationQuery = pageQuery.extend({
  search: z.string().trim().max(100).default(''),
  status: optionalFilter(z.enum(Object.keys(APPLICATION_STATUS) as [ApplicationStatus])), category: optionalFilter(category),
  classYear: optionalFilter(z.coerce.number().int().min(0).max(6)), facultyId: optionalFilter(uuid),
  review: optionalFilter(z.enum(['mine', 'missing'])), repeat: optionalFilter(z.enum(['yes'])),
  sort: z.enum(['created_at', 'full_name', 'gpa']).default('created_at'),
});
export const reviewSchema = z.object({ scores: z.record(uuid, decimal(z.coerce.number())), privateNote: z.string().trim().max(3000).default('') });
export const decisionSchema = z.object({ status: z.enum(['accepted', 'waitlisted', 'rejected']), reason: z.string().trim().min(5, 'En az 5 karakterlik bir gerekçe yaz').max(500) });
export const verifySchema = z.object({ verified: z.boolean(), version: z.number().int().optional() });
export const selectionApplySchema = z.object({ token: z.string().length(64) });
export const facultySchema = z.object({ name: z.string().trim().min(2, 'Adını yaz').max(150) });
export const departmentSchema = facultySchema.extend({ facultyId: uuid });
export const activeSchema = z.object({ isActive: z.boolean() });

export interface Faculty { id: string; name: string; isActive: boolean; departments: { id: string; name: string; isActive: boolean }[] }
export interface MyApplication {
  id: string; eventId: string; eventName: string; eventSlug: string; archived: boolean; status: ApplicationStatus; createdAt: string; updatedAt: string; canEdit: boolean;
  data: ApplicationInput & { answers: Record<string, unknown> }; transcriptName: string;
  invitation: { status: InvitationStatus; respondBy: string } | null;
}
export interface ApplicationForm { eventId: string; eventName: string; email: string; isStudent: boolean; open: boolean; fields: FormField[]; faculties: Faculty[]; mine: MyApplication | null }
export interface ApplicationRow {
  id: string; fullName: string; email: string; studentNo: string; faculty: string; department: string; classYear: number; gpa: number; category: Category; status: ApplicationStatus;
  previouslyRejected: boolean; verified: boolean; reviewCount: number; reviewedByMe: boolean; invitation: InvitationStatus | null; createdAt: string;
}
export interface Review { reviewer: string; mine: boolean; total: number; scores: Record<string, number>; privateNote: string | null }
export interface ApplicationDetail extends ApplicationRow {
  version: number; phone: string; answers: { label: string; value: string }[]; githubUrl: string | null; transcriptName: string; respondBy: string | null;
  criteria: Criterion[]; reviews: Review[]; hiddenReviews: number; bonus: number;
  decisions: { from: ApplicationStatus; to: ApplicationStatus; manual: boolean; reason: string | null; by: string | null; at: string }[];
  emails: { id: string; templateKey: string; status: string; at: string }[];
}
export interface GithubSummary { state: 'ok' | 'invalid' | 'not_found' | 'unavailable'; username?: string; publicRepos?: number; since?: string; languages?: string[]; recent?: { name: string; description: string | null; language: string | null; stars: number; pushedAt: string; url: string }[] }
export interface RankedApplication { id: string; fullName: string; classYear: number; status: ApplicationStatus; average: number; bonus: number; final: number; reviewCount: number; previouslyRejected: boolean; proposed: 'accepted' | 'waitlisted' | 'rejected' }
export interface SelectionPreview { token: string; categories: { category: Category; quota: number; taken: number; ranked: RankedApplication[] }[]; blocked: { id: string; fullName: string; reason: string }[] }
