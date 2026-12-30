import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).default(3000),
  DATABASE_URL: z.string().min(1),
  /** Sondaki / atılır; yoksa e-postadaki bağlantı //hesap-etkinlestir olur ve açılmaz. */
  APP_URL: z.url().transform((v) => v.replace(/\/+$/, '')),
  APP_SECRET: z.string().min(32, 'APP_SECRET en az 32 karakter olmalı'),
  /** smtp://kullanıcı:şifre@sunucu:kapı. "kapali": gönderim yapılmaz, e-postalar panelde "gönderilemedi" görünür ve sonra yeniden denenebilir. */
  SMTP_URL: z.string().optional().transform((v) => v || undefined),
  MAIL_FROM: z.string().default('BAUN Game Jam <noreply@example.com>'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /** Barındırmanın ön vekili gerçek ziyaretçi IP'sini kendi başlığıyla iletiyorsa (Render: cf-connecting-ip). Yalnızca sunucuya vekilden başka yol yoksa ayarla; yoksa istemci bu başlığı uydurabilir. */
  CLIENT_IP_HEADER: z.string().toLowerCase().optional().transform((v) => v || undefined),
  /** database: dosya içerikleri veritabanında durur, disk yalnızca önbellektir. Diski kalıcı olmayan barındırma içindir. */
  STORAGE: z.enum(['disk', 'database']).default('disk'),
  /** Ziyaretçiye verilen herkese açık yanıtların bellekte tutulma süresi (saniye). 0 kapatır. */
  PUBLIC_CACHE_SECONDS: z.coerce.number().int().min(0).max(300).default(10),
  /** Boşsa apps/api/var/uploads. Üretimde kalıcı bir disk olmalıdır. */
  UPLOAD_DIR: z.string().optional().transform((v) => v || undefined),
  /** HTML5 oyunlarının sunulduğu ayrı adres (ör. https://oyun.site.com). Boşsa ana adres kullanılır; oyunlar yine kum havuzunda açılır. */
  GAMES_ORIGIN: z.string().optional().transform((v) => (v ? new URL(v).origin : undefined)),
  GITHUB_API_URL: z.url().default('https://api.github.com'),
  /** İsteğe bağlı; yalnızca GitHub'ın saatlik istek sınırını yükseltir. */
  GITHUB_TOKEN: z.string().optional().transform((v) => v || undefined),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(300),
}).superRefine((c, ctx) => {
  if (c.NODE_ENV !== 'production') return;
  if (!c.SMTP_URL) ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'Üretimde zorunlu' });
  if (!c.APP_URL.startsWith('https://')) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'Üretimde https:// olmalı' });
});
export type Config = z.infer<typeof schema>;
export const CONFIG = Symbol('CONFIG');

/** apps/api klasörü; derlenmiş dosyalar dist/src altında durur. */
export const API_ROOT = resolve(__dirname, '../..');

export function loadEnvFile() {
  const file = resolve(API_ROOT, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function readConfig(env: Record<string, string | undefined> = process.env): Config {
  // Render kendi adresini bu değişkenle verir; ayrıca yazmaya gerek kalmaz.
  const parsed = schema.safeParse({ ...env, APP_URL: env.APP_URL || env.RENDER_EXTERNAL_URL });
  if (parsed.success) return parsed.data;
  // Yalnızca değişken adı ve sorun yazılır; değer yazılmaz.
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Ortam ayarları geçersiz:\n${lines.join('\n')}`);
}
