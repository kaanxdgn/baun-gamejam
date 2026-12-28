import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).default(3000),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.url(),
  APP_SECRET: z.string().min(32, 'APP_SECRET en az 32 karakter olmalı'),
  SMTP_URL: z.string().optional().transform((v) => v || undefined),
  MAIL_FROM: z.string().default('BAUN Game Jam <noreply@example.com>'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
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
  const parsed = schema.safeParse(env);
  if (parsed.success) return parsed.data;
  // Yalnızca değişken adı ve sorun yazılır; değer yazılmaz.
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Ortam ayarları geçersiz:\n${lines.join('\n')}`);
}
