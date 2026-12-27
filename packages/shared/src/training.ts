import { z } from 'zod';
import { blankToNull, httpUrl, uuid } from './common';

export const STAFF_ROLES = { instructor: 'Eğitmen', assistant_instructor: 'Yardımcı eğitmen' } as const;
export type StaffRole = keyof typeof STAFF_ROLES;
const staffRole = z.enum(Object.keys(STAFF_ROLES) as [StaffRole]);
const when = z.iso.datetime({ offset: true, error: 'Tarih ve saat seç' });

export const trainingSchema = z.object({
  title: z.string().trim().min(3, 'Başlık en az 3 karakter olmalı').max(200), description: z.string().trim().max(10000), location: z.string().trim().min(2, 'Konum yaz').max(200),
  startsAt: when, endsAt: when,
  staff: z.array(z.object({ userId: uuid, role: staffRole })).max(20).refine((s) => new Set(s.map((x) => x.userId)).size === s.length, 'Aynı kişi iki kez eklenemez'),
  version: z.number().int().optional(),
}).superRefine((t, ctx) => {
  const m = (Date.parse(t.endsAt) - Date.parse(t.startsAt)) / 60000;
  if (!(m > 0)) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Bitiş başlangıçtan sonra olmalı' });
  else if (m > 720) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Bir eğitim en fazla 12 saat sürebilir' });
});
export type TrainingInput = z.infer<typeof trainingSchema>;

export const MATERIAL_KINDS = { note: 'Not', slides: 'Sunum', pdf: 'PDF', source: 'Kaynak kodu', video: 'Video', link: 'Bağlantı' } as const;
export type MaterialKind = keyof typeof MATERIAL_KINDS;
export const MATERIAL_MAX_BYTES = 25 * 1024 * 1024;
export const materialSchema = z.object({ kind: z.enum(Object.keys(MATERIAL_KINDS) as [MaterialKind]), title: z.string().trim().min(2, 'Başlık yaz').max(200), body: blankToNull(z.string().trim().max(20000)), url: blankToNull(httpUrl) });
export const messageSchema = z.object({ body: z.string().trim().min(2, 'Mesajını yaz').max(3000) });
export const ratingSchema = z.object({ rating: z.coerce.number().int().min(1, '1 ile 5 arasında puan ver').max(5), comment: blankToNull(z.string().trim().max(1000)) });

export interface TrainingRow { id: string; title: string; location: string; startsAt: string; endsAt: string; cancelled: boolean; staff: { userId: string; fullName: string; role: StaffRole }[] }
export interface Material { id: string; kind: MaterialKind; title: string; body: string | null; url: string | null; fileName: string | null; sizeBytes: number | null; author: string; createdAt: string }
export interface Question { id: string; author: string; mine: boolean; body: string; createdAt: string; answers: { id: string; author: string; body: string; createdAt: string }[] }
export interface TrainingDetail extends TrainingRow {
  description: string; version: number; canTeach: boolean; canAsk: boolean; canRate: boolean; materials: Material[]; questions: Question[];
  myRating: { rating: number; comment: string | null } | null; ratings: { average: number | null; count: number; comments: { rating: number; comment: string }[] } | null; sessions: AttendanceSession[];
}

// Ücret ve hakediş
const money = z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? undefined : v.replace(',', '.')) : v), z.coerce.number('Tutar yaz').min(0, 'Tutar negatif olamaz').max(100000, 'Tutar çok yüksek')).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'En fazla iki ondalık basamak yaz');
const minutes = z.coerce.number('Dakika yaz').int('Tam sayı yaz').min(0).max(1440, 'En fazla 1440 dakika');
const reason = z.string().trim().min(5, 'En az 5 karakterlik bir gerekçe yaz').max(500);
export const rateSchema = z.object({ userId: uuid, role: staffRole, trainingId: blankToNull(uuid), hourlyRate: money });
export const minutesSchema = z.object({ minutes });
export const paymentSchema = z.object({ status: z.enum(['approved', 'paid']), paidAt: blankToNull(when).optional(), note: blankToNull(z.string().trim().max(500)).optional() });
export const adjustmentSchema = z.object({ minutes, hourlyRate: money, reason });
export type EarningStatus = 'draft' | 'pending_payment' | 'approved' | 'paid';
export const EARNING_STATUS: Record<EarningStatus, string> = { draft: 'Süre onayı bekliyor', pending_payment: 'Ödeme bekliyor', approved: 'Ödeme onaylandı', paid: 'Ödendi' };
export interface Earning {
  id: string; trainingId: string; trainingTitle: string; startsAt: string; ended: boolean; userId: string; fullName: string; role: StaffRole; plannedMinutes: number; actualMinutes: number | null; approvedMinutes: number | null;
  hourlyRate: number | null; amount: number | null; status: EarningStatus; approvedAt: string | null; paidAt: string | null; note: string | null; adjustments: { oldAmount: number; newAmount: number; oldMinutes: number; newMinutes: number; reason: string; by: string; at: string }[];
}
export interface FeeRate { id: string; userId: string; fullName: string; role: StaffRole; trainingId: string | null; trainingTitle: string | null; hourlyRate: number }
export interface PersonTotal { userId: string; fullName: string; minutes: number; amount: number; paid: number }
export interface FeeReport { rates: FeeRate[]; earnings: Earning[]; people: PersonTotal[]; totalAmount: number; totalPaid: number; totalMinutes: number }

// Yoklama
export type AttendanceStatus = 'present' | 'late' | 'excused' | 'absent';
export const ATTENDANCE_STATUS: Record<AttendanceStatus, string> = { present: 'Katıldı', late: 'Geç katıldı', excused: 'Mazeretli', absent: 'Katılmadı' };
export const sessionSchema = z.object({ label: z.string().trim().min(2, 'Oturum adı yaz').max(80), startsAt: when, lateAfter: when, closesAt: when }).superRefine((s, ctx) => {
  if (Date.parse(s.lateAfter) < Date.parse(s.startsAt)) ctx.addIssue({ code: 'custom', path: ['lateAfter'], message: 'Geç sayılma saati açılıştan önce olamaz' });
  if (Date.parse(s.closesAt) <= Date.parse(s.startsAt) || Date.parse(s.closesAt) < Date.parse(s.lateAfter)) ctx.addIssue({ code: 'custom', path: ['closesAt'], message: 'Kapanış, açılıştan ve geç sayılma saatinden sonra olmalı' });
});
export const recordSchema = z.object({ status: z.enum(Object.keys(ATTENDANCE_STATUS) as [AttendanceStatus]), note: blankToNull(z.string().trim().max(300)).optional(), reason: blankToNull(z.string().trim().max(500)).optional() });
export const checkInSchema = z.object({ token: z.string().min(20).max(200) });
export interface AttendanceSession { id: string; label: string; startsAt: string; lateAfter: string; closesAt: string; closed: boolean }
export interface Roster { session: AttendanceSession & { trainingId: string; trainingTitle: string }; people: { userId: string; fullName: string; status: AttendanceStatus | null; source: string | null; note: string | null; recordedAt: string | null }[]; changes: { fullName: string; from: AttendanceStatus; to: AttendanceStatus; reason: string; by: string; at: string }[] }
export interface AttendanceTotals { total: number; present: number; late: number; excused: number; absent: number; percent: number | null; meets: boolean | null }
export interface AttendancePerson extends AttendanceTotals { userId: string; fullName: string }
export interface MyAttendance extends AttendanceTotals { minPercent: number; records: { training: string; session: string; startsAt: string; status: AttendanceStatus }[] }
export interface CheckInResult { status: 'present' | 'late'; training: string; session: string }
