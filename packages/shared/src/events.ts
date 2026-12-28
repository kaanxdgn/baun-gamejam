import type { EventSettings } from './event-config';
import type { EventRecord, PublicSponsor } from './social';
import { z } from 'zod';
import { blankToNull, email, phone, uuid, type Role } from './common';

const date = blankToNull(z.iso.datetime({ offset: true, error: 'Geçerli bir tarih seç' }));
const quota = z.coerce.number().int().min(0, 'Kontenjan negatif olamaz').max(1000);

const eventFields = z.object({
  name: z.string().trim().min(3, 'Etkinlik adı en az 3 karakter olmalı').max(160),
  year: z.coerce.number().int().min(2000).max(2100),
  tagline: blankToNull(z.string().trim().max(200)),
  description: z.string().trim().max(10000),
  location: z.string().trim().max(300),
  contactEmail: blankToNull(email),
  contactPhone: blankToNull(phone),
  rules: z.string().trim().max(20000),
  applicationStartsAt: date, applicationEndsAt: date,
  confirmationDeadline: date,
  trainingStartsAt: date, trainingEndsAt: date,
  jamStartsAt: date, jamEndsAt: date,
  resultsAt: date,
  programmerQuota: quota, designerQuota: quota,
});

type Dates = Partial<Record<'applicationStartsAt' | 'applicationEndsAt' | 'confirmationDeadline' | 'trainingStartsAt' | 'trainingEndsAt' | 'jamStartsAt' | 'jamEndsAt' | 'resultsAt', string | null>>;
function checkOrder(v: Dates, ctx: z.RefinementCtx) {
  const before = (a: keyof Dates, b: keyof Dates, message: string, orEqual = false) => {
    if (!v[a] || !v[b]) return;
    const x = Date.parse(v[a]!), y = Date.parse(v[b]!);
    if (orEqual ? x > y : x >= y) ctx.addIssue({ code: 'custom', path: [b], message });
  };
  before('applicationStartsAt', 'applicationEndsAt', 'Başvuru bitişi başlangıçtan sonra olmalı');
  before('applicationEndsAt', 'confirmationDeadline', 'Katılım onayı son tarihi başvuru bitişinden sonra olmalı');
  before('trainingStartsAt', 'trainingEndsAt', 'Eğitim bitişi başlangıçtan sonra olmalı');
  before('applicationEndsAt', 'trainingStartsAt', 'Eğitim, başvurular bittikten sonra başlamalı', true);
  before('jamStartsAt', 'jamEndsAt', 'Yarışma bitişi başlangıçtan sonra olmalı');
  before('trainingEndsAt', 'jamStartsAt', 'Yarışma, eğitim bittikten sonra başlamalı', true);
  before('jamEndsAt', 'resultsAt', 'Sonuç tarihi yarışma bitişinden önce olamaz', true);
}
export const updateEventSchema = eventFields.extend({ version: z.number().int() }).superRefine(checkOrder);
export type UpdateEvent = z.infer<typeof updateEventSchema>;

export const createEventSchema = z.object({
  name: eventFields.shape.name,
  year: eventFields.shape.year,
  copyFromId: blankToNull(uuid).optional(),
});
export const eventStatusSchema = z.object({
  status: z.enum(['draft', 'published', 'archived']),
  reason: blankToNull(z.string().trim().max(500)).optional(),
});

export type EventStatus = 'draft' | 'published' | 'archived';
export type EventPhase = 'upcoming' | 'application' | 'selection' | 'training' | 'jam' | 'judging' | 'finished';
export const PHASE_LABELS: Record<EventPhase, string> = {
  upcoming: 'Yakında', application: 'Başvurular açık', selection: 'Seçim sürüyor', training: 'Eğitim kampı',
  jam: 'Game Jam sürüyor', judging: 'Jüri değerlendiriyor', finished: 'Tamamlandı',
};
export const STATUS_LABELS: Record<EventStatus, string> = { draft: 'Taslak', published: 'Yayında', archived: 'Arşiv' };

/** Aşama ayrıca saklanmaz, tarihlerden hesaplanır; böylece tarih değişince tutarsız kalamaz. */
export function eventPhase(e: Dates, now = Date.now()): EventPhase {
  const past = (d?: string | null) => !!d && Date.parse(d) <= now;
  if (past(e.resultsAt)) return 'finished';
  if (past(e.jamEndsAt)) return 'judging';
  if (past(e.jamStartsAt)) return 'jam';
  if (past(e.trainingStartsAt)) return 'training';
  if (past(e.applicationEndsAt)) return 'selection';
  if (past(e.applicationStartsAt)) return 'application';
  return 'upcoming';
}

export interface EventTheme { colorPrimary: string; colorAccent: string; colorSurface: string; colorText: string; fontHeading: string; fontBody: string; layout: string[]; logoUrl: string | null; coverUrl: string | null; backgroundUrl: string | null }
export interface EventSummary {
  id: string; slug: string; name: string; year: number; tagline: string | null; location: string; status: EventStatus;
  applicationStartsAt: string | null; applicationEndsAt: string | null; confirmationDeadline: string | null;
  trainingStartsAt: string | null; trainingEndsAt: string | null; jamStartsAt: string | null; jamEndsAt: string | null; resultsAt: string | null;
  programmerQuota: number | null; designerQuota: number | null;
  theme: EventTheme;
}
export interface PublicEvent extends EventSummary {
  description: string; rules: string; contactEmail: string | null; contactPhone: string | null;
  faqs: { question: string; answer: string }[];
  people: { fullName: string; role: Role }[];
  jamTheme: { title: string; description: string } | null; gameCount: number; resultsPublished: boolean; sponsors: PublicSponsor[]; record: EventRecord;
}
export interface ManagedEvent extends EventSummary {
  description: string; rules: string; contactEmail: string | null; contactPhone: string | null; version: number; settings: EventSettings; faqs: { question: string; answer: string }[];
  myRoles: Role[]; canManage: boolean;
}
export interface RoleRow { id: string; userId: string; fullName: string; email: string; role: Role; createdAt: string }
