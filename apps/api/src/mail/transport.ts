import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createTransport } from 'nodemailer';
import { API_ROOT, type Config } from '../config';

export interface Mail { to: string; subject: string; text: string }
export interface MailTransport { send(m: Mail): Promise<void> }
export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');

/** Şifresiz bağlantıya düşülmez (requireTLS); yalnızca bu bilgisayardaki deneme sunucusu ayrıdır. */
export const connectSmtp = (url: string) => createTransport({ url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000, requireTLS: !['localhost', '127.0.0.1'].includes(new URL(url).hostname) } as object);
export const MAIL_DIR = join(API_ROOT, 'var', 'mail');

export function createMailTransport(config: Config): MailTransport {
  if (config.SMTP_URL === 'kapali') return { send: async () => { throw new Error('E-posta sunucusu ayarlanmadı (SMTP_URL)'); } };
  if (config.SMTP_URL) {
    const smtp = connectSmtp(config.SMTP_URL);
    // example.com gibi ayrılmış alan adları kimseye ait değildir; örnek hesaplara posta gönderip geri dönen iletiler üretilmez.
    return { send: async (m) => void (/@([\w-]+\.)*example\.(com|org|net)$/i.test(m.to) || await smtp.sendMail({ from: config.MAIL_FROM, ...m })) };
  }
  // Yalnızca geliştirme ve test: readConfig üretimde SMTP_URL ister.
  if (config.NODE_ENV === 'development') console.warn(`UYARI: E-postalar gönderilmiyor, ${MAIL_DIR} klasörüne yazılıyor. Gerçekten göndermek için: npm run eposta`);
  let n = 0;
  return {
    async send(m) {
      await mkdir(MAIL_DIR, { recursive: true });
      await writeFile(join(MAIL_DIR, `${Date.now()}-${n++}-${m.to.replace(/[^a-z0-9@.]/gi, '_')}.txt`), `Kime: ${m.to}\nKonu: ${m.subject}\n\n${m.text}\n`);
    },
  };
}
