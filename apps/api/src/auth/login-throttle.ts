import { sql } from 'kysely';
import { AppError } from '../common/errors';
import type { Database, Queryable } from '../db/database';

const WINDOW_MINUTES = 15;
/** Aynı adresten aynı hesaba 5; bir hesaba toplam 50; bir adresten toplam 100 deneme. */
const LIMITS = { pair: 5, account: 50, ip: 100 };

const keysFor = (email: string, ip: string) => [
  { key: `pair:${email}|${ip}`, limit: LIMITS.pair },
  { key: `account:${email}`, limit: LIMITS.account },
  { key: `ip:${ip}`, limit: LIMITS.ip },
];

/** Sayaç şifre kontrolünden önce artar. Böylece aynı anda gönderilen yüzlerce deneme sınırı aşamaz. */
export async function consumeLoginAttempt(db: Database, email: string, ip: string): Promise<boolean> {
  for (const { key, limit } of keysFor(email, ip)) {
    const { rows } = await sql<{ attempts: number }>`
      INSERT INTO login_throttles AS t (key, attempts) VALUES (${key}, 1)
      ON CONFLICT (key) DO UPDATE SET
        attempts = CASE WHEN t.window_started_at < now() - make_interval(mins => ${WINDOW_MINUTES}) THEN 1 ELSE t.attempts + 1 END,
        window_started_at = CASE WHEN t.window_started_at < now() - make_interval(mins => ${WINDOW_MINUTES}) THEN now() ELSE t.window_started_at END
      RETURNING attempts`.execute(db);
    if (rows[0].attempts > limit) return false;
  }
  return true;
}

/** Şifresini e-postasından sıfırlayan kişinin kilidi açılır; adresin toplam sayacı değişmez. */
export async function unlockLogin(db: Queryable, email: string, ip: string) {
  const [pair, account] = keysFor(email, ip);
  await db.deleteFrom('login_throttles').where('key', 'in', [pair.key, account.key]).execute();
}

export async function clearLoginAttempts(db: Database, email: string, ip: string) {
  const address = keysFor(email, ip)[2];
  await unlockLogin(db, email, ip);
  await db.updateTable('login_throttles').set((eb) => ({ attempts: eb(eb.ref('attempts'), '-', 1) })).where('key', '=', address.key).where('attempts', '>', 0).execute();
}

/** Açık oturumda mevcut şifreyi soran işlemler. Sayaç girişten ayrıdır: oturumu ele geçiren kişi, asıl sahibin girişini kilitleyemez. */
export async function requirePasswordAttempt(db: Database, userId: string, ip: string) {
  if (!(await consumeLoginAttempt(db, `oturum:${userId}`, ip))) throw new AppError(429, 'password_locked', 'Çok fazla yanlış şifre yazıldı. 15 dakika sonra tekrar dene.');
}
export const clearPasswordAttempts = (db: Database, userId: string, ip: string) => clearLoginAttempts(db, `oturum:${userId}`, ip);
