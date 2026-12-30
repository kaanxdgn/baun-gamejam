import { z } from 'zod';

/** Kendi mesajı yazılmamış kurallar da ekranda Türkçe görünür. */
z.config({
  customError: (i) => {
    const kind = (i as { origin?: string }).origin;
    if (i.code === 'too_big') return kind === 'string' ? `En fazla ${i.maximum} karakter yaz` : kind === 'number' ? `En fazla ${i.maximum} olabilir` : `En fazla ${i.maximum} tane olabilir`;
    if (i.code === 'too_small') return kind === 'string' ? (Number(i.minimum) <= 1 ? 'Bu alan gerekli' : `En az ${i.minimum} karakter yaz`) : kind === 'number' ? `En az ${i.minimum} olmalı` : `En az ${i.minimum} tane gerekli`;
    if (i.code === 'invalid_type') return i.expected === 'int' ? 'Tam sayı yaz' : i.expected === 'number' ? 'Bir sayı yaz' : 'Bu alan gerekli';
    if (i.code === 'invalid_value') return 'Listeden bir seçenek seç';
    return 'Geçersiz değer';
  },
});

export const ROLES = ['system_admin', 'organizer', 'instructor', 'assistant_instructor', 'jury', 'participant', 'applicant'] as const;
export type Role = (typeof ROLES)[number];
export type EventRole = Exclude<Role, 'system_admin'>;

export const ROLE_LABELS: Record<Role, string> = {
  system_admin: 'Sistem yöneticisi',
  organizer: 'Organizatör',
  instructor: 'Eğitmen',
  assistant_instructor: 'Yardımcı eğitmen',
  jury: 'Jüri',
  participant: 'Katılımcı',
  applicant: 'Başvuru sahibi',
};

/** Elle verilebilen roller. Katılımcı ve başvuru sahibi rolünü başvuru süreci verir. */
export const ASSIGNABLE_ROLES = ['organizer', 'instructor', 'assistant_instructor', 'jury'] as const;

/** Boş metni "değer yok" sayar; formlar boş alanı '' olarak gönderir. */
export const blankToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable());

/** Zorunlu sayı alanı: boş kutu sıfır sayılmaz, "yazılmadı" hatası verir. */
export const required = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === null || (typeof v === 'string' && v.trim() === '') ? undefined : v), schema);
/** Türkçe yazılan tutar: nokta binlik, virgül ondalık ayracıdır (1.250,50). 1250.50 yazımı da kabul edilir. */
export const trAmount = (v: unknown) => {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  return (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s) ? s.replaceAll('.', '') : s).replace(',', '.');
};
/** Türkçe klavyedeki virgülü ondalık ayırıcı sayar; boş değer 0 olmaz, hata verir. */
export const decimal = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === null || (typeof v === 'string' && v.trim() === '') ? undefined : typeof v === 'string' ? v.replace(',', '.') : v), schema);

/** javascript: gibi şemaları reddeder. */
export const httpUrl = z.url({ protocol: /^https?$/, error: 'Adres http:// veya https:// ile başlamalı' }).max(500);
export const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Geçerli bir e-posta adresi yaz'));
export const uuid = z.uuid('Geçersiz kimlik');
export const phone = z.string().trim().regex(/^(?=(?:\D*\d){10,15}\D*$)\+?[0-9 ()-]{10,20}$/, 'Geçerli bir telefon numarası yaz');

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});
/** Büyük tablolarda toplam sayı bu sınıra kadar sayılır. */
export const COUNT_LIMIT = 10_000;
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string>; requestId: string };
}
