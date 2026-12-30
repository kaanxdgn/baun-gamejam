import { z } from 'zod';
import { creativeSettingsSchema, jurySettingsSchema, teamSettingsSchema, votingSettingsSchema } from './jam';
import { decimal, required } from './common';
import { mediaSettingsSchema, remindersSchema } from './social';

const percent = required(z.coerce.number('0 ile 100 arasında yaz').int('Tam sayı yaz').min(0, '0 ile 100 arasında yaz').max(100, '0 ile 100 arasında yaz'));
const bonus = decimal(z.coerce.number().min(0).max(50));
export const eventSettingsSchema = z.object({
  visibility: z.object({ people: z.boolean(), quota: z.boolean(), schedule: z.boolean() }),
  selection: z.object({
    classYearBonus: z.record(z.string().regex(/^[0-6]$/), bonus),
    previousRejectionBonus: bonus,
    waitlist: z.object({ programmer: z.coerce.number().int().min(0).max(500), designer: z.coerce.number().int().min(0).max(500) }),
    autoInviteWaitlist: z.boolean(),
    responseHours: z.coerce.number().int().min(6, 'En az 6 saat').max(336, 'En fazla 336 saat (14 gün)'),
  }),
  creative: creativeSettingsSchema, teams: teamSettingsSchema, jury: jurySettingsSchema, voting: votingSettingsSchema,
  media: mediaSettingsSchema, reminders: remindersSchema,
  attendance: z.object({ minPercent: percent, latePercent: percent, excused: z.enum(['exclude', 'present', 'absent']), qrSeconds: z.coerce.number().int().min(15, 'En az 15 saniye').max(300, 'En fazla 300 saniye') }),
});
export type EventSettings = z.infer<typeof eventSettingsSchema>;

export const FONTS = { bricolage: 'Bricolage Grotesque', instrument: 'Instrument Sans', bitter: 'Bitter', unbounded: 'Unbounded' } as const;
export const LAYOUT_BLOCKS = { countdown: 'Geri sayım', about: 'Etkinlik hakkında', schedule: 'Takvim', rules: 'Kurallar', instructors: 'Eğitmenler ve jüri', organizers: 'Organizatörler', sponsors: 'Sponsorlar', faq: 'Sık sorulan sorular' } as const;
export type LayoutBlock = keyof typeof LAYOUT_BLOCKS;
export const IMAGE_SLOTS = ['logo', 'cover', 'background'] as const;
export type ImageSlot = (typeof IMAGE_SLOTS)[number];

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG kontrast oranı, 1 ile 21 arası. */
export function contrast(a: string, b: string) { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); }

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Renk #RRGGBB biçiminde olmalı');
const font = z.enum(Object.keys(FONTS) as [keyof typeof FONTS]);
export const themeSchema = z.object({
  colorPrimary: color, colorAccent: color, colorSurface: color, colorText: color, fontHeading: font, fontBody: font,
  layout: z.array(z.enum(Object.keys(LAYOUT_BLOCKS) as [LayoutBlock])).min(1, 'En az bir bölüm göster').refine((l) => new Set(l).size === l.length, 'Bir bölüm iki kez eklenemez'),
}).superRefine((t, ctx) => { if (contrast(t.colorText, t.colorSurface) < 4.5) ctx.addIssue({ code: 'custom', path: ['colorText'], message: 'Yazı bu zeminde zor okunuyor. Daha koyu veya daha açık bir renk seç' }); });
export type ThemeInput = z.infer<typeof themeSchema>;

export const faqsSchema = z.object({ faqs: z.array(z.object({ question: z.string().trim().min(3, 'Soruyu yaz').max(300), answer: z.string().trim().min(1, 'Yanıtı yaz').max(3000) })).max(40) });

export const criteriaSchema = z.object({
  criteria: z.array(z.object({
    name: z.string().trim().min(2, 'Kriter adını yaz').max(80), description: z.string().trim().max(500).default(''),
    minScore: decimal(z.coerce.number().min(0).max(1000)), maxScore: decimal(z.coerce.number().min(1).max(1000)), weight: decimal(z.coerce.number().gt(0, 'Ağırlık 0’dan büyük olmalı').max(100)),
  })).min(1, 'En az bir kriter gerekli').max(20),
}).superRefine((v, ctx) => {
  v.criteria.forEach((c, i) => { if (c.maxScore <= c.minScore) ctx.addIssue({ code: 'custom', path: ['criteria', i, 'maxScore'], message: 'En yüksek puan en düşükten büyük olmalı' }); });
  const total = v.criteria.reduce((s, c) => s + Math.round(c.weight * 100), 0);
  if (total !== 10000) ctx.addIssue({ code: 'custom', path: ['criteria'], message: `Ağırlıkların toplamı 100 olmalı, şu an ${total / 100}` });
  if (new Set(v.criteria.map((c) => c.name.toLocaleLowerCase('tr'))).size !== v.criteria.length) ctx.addIssue({ code: 'custom', path: ['criteria'], message: 'Aynı adda iki kriter olamaz' });
});
export interface Criterion { id: string; name: string; description: string; minScore: number; maxScore: number; weight: number }

export const FIELD_TYPES = { text: 'Kısa yazı', textarea: 'Uzun yazı', url: 'Bağlantı', number: 'Sayı', select: 'Tek seçim', multiselect: 'Çoklu seçim', checkbox: 'Onay kutusu' } as const;
export type FieldType = keyof typeof FIELD_TYPES;
/** Bu alanlar başvuru tablosunda kendi sütununda durur; diğer sorular "extra" alanına yazılır. */
export const BUILT_IN_FIELDS = ['github_url', 'portfolio_url', 'experience', 'tools', 'motivation'] as const;
export interface FormField { key: string; label: string; fieldType: FieldType; options: string[]; isRequired: boolean; isEnabled: boolean }
export const DEFAULT_FIELDS: FormField[] = [
  { key: 'github_url', label: 'GitHub adresi', fieldType: 'url', options: [], isRequired: false, isEnabled: true },
  { key: 'portfolio_url', label: 'Portfolyo adresi', fieldType: 'url', options: [], isRequired: false, isEnabled: true },
  { key: 'experience', label: 'Önceki oyun geliştirme deneyimi', fieldType: 'textarea', options: [], isRequired: false, isEnabled: true },
  { key: 'tools', label: 'Bildiğin teknoloji ve araçlar', fieldType: 'textarea', options: [], isRequired: false, isEnabled: true },
  { key: 'motivation', label: 'Neden katılmak istiyorsun?', fieldType: 'textarea', options: [], isRequired: false, isEnabled: true },
];
export const fieldsSchema = z.object({
  fields: z.array(z.object({
    key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label: z.string().trim().min(2, 'Soruyu yaz').max(200), fieldType: z.enum(Object.keys(FIELD_TYPES) as [FieldType]),
    options: z.array(z.string().trim().min(1).max(100)).max(30), isRequired: z.boolean(), isEnabled: z.boolean(),
  })).max(40),
}).superRefine((v, ctx) => {
  if (new Set(v.fields.map((f) => f.key)).size !== v.fields.length) ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Aynı soru iki kez eklenmiş' });
  v.fields.forEach((f, i) => {
    if ((f.fieldType === 'select' || f.fieldType === 'multiselect') && f.options.length < 2) ctx.addIssue({ code: 'custom', path: ['fields', i, 'options'], message: 'En az iki seçenek yaz' });
    const base = DEFAULT_FIELDS.find((d) => d.key === f.key);
    if (base && base.fieldType !== f.fieldType) ctx.addIssue({ code: 'custom', path: ['fields', i, 'fieldType'], message: 'Hazır sorunun türü değiştirilemez' });
  });
});
