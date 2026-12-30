import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseEnv } from 'node:util';
import { isPortBusy, stopCommand } from '../common/port';
import { API_ROOT, loadEnvFile } from '../config';
import { mailReason } from '../mail/errors';
import { connectSmtp } from '../mail/transport';

export const smtpUrl = (user: string, pass: string, host = 'smtp.gmail.com', port = 587) => `smtp://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`;
/** Google uygulama şifresini dörderli gösterir; boşluklar şifreye dahil değildir. Normal Gmail şifresi SMTP'de geçmez. */
export function appPassword(text: string) {
  const p = text.replace(/\s/g, '');
  if (!/^[a-z]{16}$/i.test(p)) throw new Error('Bu bir uygulama şifresine benzemiyor. 16 harf olmalı, normal Gmail şifren değil.');
  return p;
}
/** Verilen satırları değiştirir, yoksa ekler; dosyanın kalanına dokunmaz. */
export function setEnv(text: string, values: Record<string, string>) {
  const lines = text.replace(/\n*$/, '').split('\n');
  for (const [k, v] of Object.entries(values)) { const line = `${k}="${v}"`, i = lines.findIndex((l) => l.startsWith(`${k}=`)); if (i < 0) lines.push(line); else lines[i] = line; }
  return lines.join('\n') + '\n';
}
export function explain(e: unknown) {
  const { code = '', responseCode, message = '' } = e as { code?: string; responseCode?: number; message?: string };
  if (code === 'EAUTH' || responseCode === 534 || responseCode === 535) return 'Sunucu girişi kabul etmedi. Adresi denetle; Gmail\'de normal şifre değil, uygulama şifresi gerekir.';
  if (code === 'ETLS' || /certificate/i.test(message)) return 'E-posta sunucusuyla şifreli bağlantı kurulamadı. Virüs programı veya okul ağı bağlantıya giriyor olabilir; telefonunun internetiyle dene.';
  if (['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND'].includes(code)) return 'E-posta sunucusuna ulaşılamadı. Bulunduğun ağ 587 kapısını kapatmış olabilir (okul ağlarında sık görülür). Telefonunun internetiyle dene.';
  return `Gönderilemedi: ${mailReason(e) && `${mailReason(e)}. `}${message.slice(0, 200)}`;
}
/** Çalışan sunucu .env dosyasını yalnızca açılırken okur. */
export const restartWarning = (port: number) => `\nDİKKAT: ${port} kapısında ESKİ ayarla çalışan bir sunucu var. Yeniden başlatmazsan e-posta göndermez.\nKapat (çalıştığı pencerede Ctrl+C ya da şu komut):\n  ${stopCommand(port)}\nYeniden başlat:\n  npm run dev:api`;
async function trial(url: string, from: string, to: string) {
  const smtp = connectSmtp(url);
  try { await smtp.sendMail({ from, to, subject: 'BAÜN Game Jam: deneme e-postası', text: 'Bu e-posta sana ulaştıysa gönderim çalışıyor. Bir şey yapman gerekmiyor.' }); } finally { smtp.close(); }
}

/** npm run eposta: soruları sorar, gerçekten bir e-posta gönderir ve yalnızca çalışırsa apps/api/.env dosyasına yazar. Şifre ekranda görünmez ve komut geçmişine düşmez. */
async function main() {
  const file = join(API_ROOT, '.env'), i = process.argv.indexOf('--dene');
  if (i > 0) { loadEnvFile(); await trial(process.env.SMTP_URL ?? '', process.env.MAIL_FROM ?? '', process.argv[i + 1] ?? ''); console.log('Gönderildi. Gelmezse gereksiz klasörüne bak.'); return; }
  if (!existsSync(file)) throw new Error('apps/api/.env yok. Önce README\'deki kurulumu yap.');
  let hide = false;
  const out = new Writable({ write(chunk, _, done) { if (!hide) process.stdout.write(chunk); done(); } }), rl = createInterface({ input: process.stdin, output: out, terminal: process.stdin.isTTY });
  const lines = process.stdin.isTTY ? undefined : rl[Symbol.asyncIterator]();
  const ask = async (q: string, secret = false) => { if (lines) { process.stdout.write(q + '\n'); return String((await lines.next()).value ?? '').trim(); } if (!secret) return (await rl.question(q)).trim(); process.stdout.write(q); hide = true; try { return await rl.question(''); } finally { hide = false; process.stdout.write('\n'); } };
  const address = async (q: string, fallback = '') => { for (let n = 0; n < 5; n++) { const a = (await ask(q)) || fallback; if (/^[^\s"<>@]+@[^\s"<>@]+\.[a-z]+$/i.test(a)) return a; console.log('Geçerli bir e-posta adresi yaz.'); } throw new Error('Adres alınamadı.'); };
  try {
    console.log('E-postalar senin Gmail hesabından gider. Önce Google hesabında 2 Adımlı Doğrulama açık olmalı,\nsonra https://myaccount.google.com/apppasswords adresinde bir uygulama şifresi üret.\n');
    const user = await address('Gönderen Gmail adresi: ');
    let pass = ''; for (let n = 0; !pass; n++) { try { pass = appPassword(await ask('Uygulama şifresi (yazarken görünmez): ', true)); } catch (e) { if (n > 3) throw e; console.log((e as Error).message); } }
    const to = await address(`Deneme e-postası kime gitsin? Öğrenci e-postanı yaz [${user}]: `, user), url = process.env.EPOSTA_DENEME_SUNUCUSU ? smtpUrl(user, pass, '127.0.0.1', Number(process.env.EPOSTA_DENEME_SUNUCUSU)) : smtpUrl(user, pass), from = `BAUN Game Jam <${user}>`;
    console.log('Gönderiliyor…');
    await trial(url, from, to);
    writeFileSync(file, setEnv(readFileSync(file, 'utf8'), { SMTP_URL: url, MAIL_FROM: from })); chmodSync(file, 0o600);
    console.log(`\nGönderildi: ${to}. Birkaç dakikada gelmezse gereksiz klasörüne bak.\nAyar kaydedildi.`);
    const port = Number(parseEnv(readFileSync(file, 'utf8')).PORT) || 3000;
    console.log(await isPortBusy(port) ? restartWarning(port) : '\nŞimdi sunucuyu başlat: npm run dev:api');
  } finally { rl.close(); }
}
if (require.main === module) main().catch((e) => { console.error(`\n${(e as { code?: string }).code || (e as { responseCode?: number }).responseCode ? explain(e) : (e as Error).message}\nAyar değiştirilmedi.`); process.exit(1); });
