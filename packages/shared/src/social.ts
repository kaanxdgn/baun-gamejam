import { z } from 'zod';
import { blankToNull, type EventRole, httpUrl, ROLES, uuid } from './common';
import { type TaskStatus, TASK_STATUS } from './jam';

const text = (max: number) => z.string().trim().max(max, `En fazla ${max} karakter yaz`);
const when = z.iso.datetime({ offset: true, error: 'Tarih ve saat seç' });
const day = z.iso.date('Tarih seç');
const eventRoles = ROLES.filter((r) => r !== 'system_admin') as [EventRole, ...EventRole[]];
/** Tutar arayüzde TL olarak yazılır, veritabanında kuruş olarak tam sayı saklanır. */
/** Türkçe yazım: 1.250 bin iki yüz elli liradır, 1.234,56 kuruşludur. Binlik noktalar atılır, virgül ondalık ayracı olur. */
const readAmount = (v: string) => (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(v) ? v.replaceAll('.', '') : v).replace(',', '.');
const money = z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? undefined : readAmount(v.trim())) : v), z.coerce.number('Tutar yaz').min(0, 'Tutar negatif olamaz').max(100_000_000, 'Tutar çok yüksek')).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4, 'En fazla iki ondalık basamak yaz');

// Ayarlar
export const mediaSettingsSchema = z.object({ uploads: z.boolean(), publicPosts: z.enum(['members', 'organizers']) });
const hours = z.coerce.number('Saat yaz').int().min(0, '0 veya üstü').max(168, 'En fazla 168 saat (7 gün)');
export const REMINDERS = { application: 'Başvuru süresi bitmeden', confirmation: 'Katılım onayı süresi bitmeden', training: 'Eğitim başlamadan', submission: 'Oyun teslim süresi bitmeden', jury: 'Sonuç tarihinden önce, eksik jüri değerlendirmesi için' } as const;
export const remindersSchema = z.object({ application: hours, confirmation: hours, training: hours, submission: hours, jury: hours });

// Duyuru ve bildirim
export const announcementSchema = z.object({
  title: z.string().trim().min(3, 'Başlık yaz').max(150), body: z.string().trim().min(5, 'Duyuru metnini yaz').max(5000),
  audience: z.array(z.enum(eventRoles)), isPublic: z.boolean(), sendEmail: z.boolean(), publishAt: blankToNull(when),
}).refine((a) => a.audience.length > 0 || a.isPublic, { path: ['audience'], message: 'En az bir rol seç veya etkinlik sayfasında yayınla' });
export interface Announcement { id: string; title: string; body: string; audience: EventRole[]; isPublic: boolean; sendEmail: boolean; publishAt: string; published: boolean; author: string | null }
export interface Notice { id: string; kind: string; title: string; body: string; link: string | null; event: string | null; read: boolean; createdAt: string }
export const noticeQuery = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1), unread: z.enum(['0', '1']).default('0') });
export const readNoticesSchema = z.object({ ids: z.array(uuid).max(100).optional() });
export interface MailTemplate { key: string; label: string; subject: string; body: string; isCustom: boolean; placeholders: string[] }
export const mailTemplateSchema = z.object({ subject: z.string().trim().min(3, 'Konu yaz').max(200), body: z.string().trim().min(10, 'Metni yaz').max(10_000) });

// Medya
export const MEDIA_IMAGE_BYTES = 15 * 1024 * 1024;
export const MEDIA_VIDEO_BYTES = 50 * 1024 * 1024;
const tags = z.array(uuid).max(30, 'En fazla 30 etiket ekle').default([]);
export const mediaSchema = z.object({ caption: text(500), albumId: blankToNull(uuid).default(null), isPublic: z.boolean(), users: tags, teams: tags });
export const mediaQuery = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1), album: uuid.optional(), team: uuid.optional(), type: z.enum(['image', 'video']).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
});
export const commentSchema = z.object({ body: z.string().trim().min(1, 'Yorum yaz').max(1000) });
export const mediaReportSchema = z.object({ reason: z.string().trim().min(5, 'Sorunu kısaca anlat').max(500) });
export const moderateSchema = z.object({ action: z.enum(['hide', 'restore', 'dismiss']), reason: blankToNull(text(500)).default(null) }).refine((m) => m.action !== 'hide' || (m.reason?.length ?? 0) >= 5, { path: ['reason'], message: 'En az 5 karakterlik bir gerekçe yaz' });
export const albumSchema = z.object({ name: z.string().trim().min(2, 'Albüm adı yaz').max(80) });
export interface MediaPost { id: string; type: 'image' | 'video'; caption: string; url: string; thumbUrl: string | null; width: number | null; height: number | null; author: string; album: string | null; isPublic: boolean; hidden: boolean; likes: number; comments: number; liked: boolean; createdAt: string; teams: { id: string; name: string }[] }
export interface MediaDetail extends MediaPost { eventId: string; albumId: string | null; people: { id: string; name: string }[]; commentList: { id: string; author: string; body: string; canDelete: boolean; createdAt: string }[]; canEdit: boolean; canModerate: boolean; isMember: boolean; taggedMe: boolean; locked: boolean }
export interface MediaList { items: MediaPost[]; total: number; page: number; pageSize: number; albums: { id: string; name: string; count: number }[]; canUpload: boolean; canPublish: boolean; canModerate: boolean; eventId: string; eventName: string }
export interface MediaReport { postId: string; post: MediaPost; reports: { reason: string; reporter: string; createdAt: string }[]; moderationReason: string | null }
export interface TagOptions { people: { id: string; name: string }[]; teams: { id: string; name: string }[] }

// Belgeler
export const CERTIFICATE_KINDS = { participant: 'Katılımcı belgesi', instructor: 'Eğitmen belgesi', assistant_instructor: 'Yardımcı eğitmen belgesi', jury: 'Jüri belgesi', award: 'Ödül belgesi' } as const;
export type CertificateKind = keyof typeof CERTIFICATE_KINDS;
export const CERTIFICATE_FIELDS: Record<CertificateKind, string[]> = { participant: ['ad', 'etkinlik', 'yil', 'saat', 'devam', 'takim', 'oyun'], instructor: ['ad', 'etkinlik', 'yil', 'saat', 'egitimler'], assistant_instructor: ['ad', 'etkinlik', 'yil', 'saat', 'egitimler'], jury: ['ad', 'etkinlik', 'yil', 'oyun_sayisi'], award: ['ad', 'etkinlik', 'yil', 'odul', 'oyun', 'takim'] };
export const certificateTemplateSchema = z.object({
  title: z.string().trim().min(3, 'Belge başlığını yaz').max(80), body: z.string().trim().min(10, 'Belge metnini yaz').max(600), auto: z.boolean(),
  minAttendance: z.coerce.number('Sayı yaz').int().min(0, '0 ile 100 arasında yaz').max(100, '0 ile 100 arasında yaz'), requireSubmission: z.boolean(), signName: text(80), signTitle: text(80),
});
export type CertificateTemplateInput = z.infer<typeof certificateTemplateSchema>;
export interface CertificateTemplate extends CertificateTemplateInput { kind: CertificateKind; autoIssuedAt: string | null }
export interface Certificate { id: string; serialNo: string; kind: CertificateKind; title: string; holderName: string; body: string; eventName: string; issuedAt: string; revokedAt: string | null; revokeReason: string | null }
export interface CertificateAdmin { items: Certificate[]; candidates: { kind: CertificateKind; userId: string; fullName: string; eligible: boolean; note: string; awardId: string | null }[]; ready: boolean; readyNote: string }
export const issueSchema = z.object({ kind: z.enum(Object.keys(CERTIFICATE_KINDS) as [CertificateKind]) });
export const issueOneSchema = issueSchema.extend({ userId: uuid, awardId: blankToNull(uuid).default(null), reason: z.string().trim().min(5, 'En az 5 karakterlik bir gerekçe yaz').max(500) });
export interface CertificateCheck { valid: boolean; serialNo: string; kind: CertificateKind; title: string; holderName: string; eventName: string; eventSlug: string; issuedAt: string; revokedAt: string | null }

// Sponsor ve bütçe
export const sponsorSchema = z.object({ name: z.string().trim().min(2, 'Sponsor adını yaz').max(120), website: blankToNull(httpUrl), tier: text(60), cash: money.default(0), inKind: text(500) });
export interface PublicSponsor { name: string; website: string | null; tier: string; logoUrl: string | null }
export interface Sponsor extends PublicSponsor { id: string; cash: number; received: number; inKind: string }
export const budgetCategorySchema = z.object({ name: z.string().trim().min(2, 'Kategori adını yaz').max(80), planned: money.default(0) });
export const budgetEntrySchema = z.object({ direction: z.enum(['income', 'expense']), categoryId: blankToNull(uuid), sponsorId: blankToNull(uuid), amount: money.refine((n) => n > 0, 'Tutar 0’dan büyük olmalı'), description: z.string().trim().min(2, 'Açıklama yaz').max(300), occurredOn: day })
  .refine((e) => !e.sponsorId || e.direction === 'income', { path: ['sponsorId'], message: 'Sponsor yalnızca gelir kaydında seçilir' });
export interface BudgetEntry { id: string; direction: 'income' | 'expense'; categoryId: string | null; category: string | null; sponsorId: string | null; sponsor: string | null; amount: number; description: string; occurredOn: string; createdBy: string }
export interface Budget { categories: { id: string; name: string; planned: number; spent: number }[]; entries: BudgetEntry[]; instructors: { approved: number; paid: number; estimated: number }; income: number; expense: number; balance: number; planned: number; pledged: number }

// Kaynaklar ve görevler
export const workspaceSchema = z.object({ name: z.string().trim().min(2, 'Alanın adını yaz').max(100), capacity: blankToNull(z.coerce.number('Sayı yaz').int().min(1, 'En az 1').max(10_000)), teamId: blankToNull(uuid) });
export const equipmentSchema = z.object({ name: z.string().trim().min(2, 'Ekipmanın adını yaz').max(120), serialNo: blankToNull(text(80)), notes: text(500) });
export const allocateSchema = z.object({ teamId: blankToNull(uuid), workspaceId: blankToNull(uuid) }).refine((a) => !!a.teamId !== !!a.workspaceId, { path: ['teamId'], message: 'Bir takım veya bir çalışma alanı seç' });
export const cateringSchema = z.object({ servedAt: when, title: z.string().trim().min(2, 'Ne verileceğini yaz').max(150), headcount: z.coerce.number('Kişi sayısı yaz').int().min(1, 'En az 1').max(10_000), notes: text(500) });
export const organizerTaskSchema = z.object({ title: z.string().trim().min(2, 'Görevi yaz').max(200), description: text(2000).default(''), assigneeId: blankToNull(uuid), dueAt: blankToNull(when), status: z.enum(Object.keys(TASK_STATUS) as [TaskStatus]).default('todo') });
export interface Workspace { id: string; name: string; capacity: number | null; teamId: string | null; team: string | null }
export interface Equipment { id: string; name: string; serialNo: string | null; notes: string; holder: string | null; since: string | null; history: { holder: string; from: string; to: string | null }[] }
export interface Catering { id: string; servedAt: string; title: string; headcount: number; notes: string }
export interface OrganizerTask { id: string; title: string; description: string; assigneeId: string | null; assignee: string | null; dueAt: string | null; status: TaskStatus; overdue: boolean }
export interface Resources { workspaces: Workspace[]; equipment: Equipment[]; catering: Catering[]; tasks: OrganizerTask[]; teams: { id: string; name: string }[]; organizers: { id: string; name: string }[] }

// Arşiv ve raporlar
export const archiveQuery = z.object({ q: z.string().trim().max(100).default(''), year: z.coerce.number().int().min(2000).max(2100).optional() });
export interface EventRecord {
  trainings: { title: string; description: string; startsAt: string; endsAt: string; staff: string[] }[]; teams: { name: string; logoUrl: string | null; members: string[]; game: { name: string; slug: string } | null }[];
  stats: { label: string; value: string }[]; announcements: { id: string; title: string; body: string; publishedAt: string }[]; mediaCount: number;
}
export interface ArchiveRow { slug: string; name: string; year: number; tagline: string | null; colorPrimary: string; colorAccent: string; coverUrl: string | null; theme: string | null; winner: string | null; games: number; participants: number; matches: string[] }
export interface ArchiveList { items: ArchiveRow[]; years: number[] }

export const REPORT_GROUPS = { applications: 'Başvurular', training: 'Eğitim ve devam', earnings: 'Hakedişler', jam: 'Takımlar ve teslimler', results: 'Jüri ve sonuçlar', budget: 'Bütçe' } as const;
export type ReportGroup = keyof typeof REPORT_GROUPS;
export const EXPORT_FORMATS = ['csv', 'xlsx', 'pdf'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const reportQuery = z.object({ category: z.enum(['programmer', 'designer']).optional(), facultyId: uuid.optional(), classYear: z.coerce.number().int().min(0).max(6).optional() });
export type ReportQuery = z.infer<typeof reportQuery>;
export type CellType = 'text' | 'number' | 'money' | 'percent';
/** Tablo, grafik, CSV, Excel ve PDF aynı veriden üretilir; çıktıların birbirinden farklı sayı gösterme ihtimali kalmaz. */
export interface ReportTable { title: string; columns: { label: string; type: CellType }[]; rows: (string | number | null)[][]; chart?: { label: number; value: number }; note?: string }

export const EMAIL_FIELDS: Record<string, string> = { ad: '(kişinin adı)', etkinlik: '(etkinlik adı)', etkinlik_id: '(bağlantı için etkinlik kimliği)', adres: '(site adresi)', baglanti: '(tek kullanımlık bağlantı)', son_tarih: '(son tarih)', egitim: '(eğitim adı)', degisiklik: '(neyin değiştiği)', tarih: '(tarih)', oran: '(devam oranı)', sinir: '(devam sınırı)', takim: '(takım adı)', gerekce: '(gerekçe)', baslik: '(duyuru başlığı)', metin: '(duyuru metni)', konum: '(yer)', durum: '(teslim durumu)', sayi: '(oyun sayısı)', belge: '(belge adı)', numara: '(belge numarası)' };
export const CERTIFICATE_FIELD_LABELS: Record<string, string> = { ad: 'ad soyad', etkinlik: 'etkinlik adı', yil: 'yıl', saat: 'eğitim saati', devam: 'devam yüzdesi', takim: 'takım', oyun: 'oyun', egitimler: 'verdiği eğitimler', oyun_sayisi: 'değerlendirdiği oyun sayısı', odul: 'ödül adı' };
