interface SmtpError { code?: string; responseCode?: number; response?: string; message?: string }

/** Sunucunun yanıtından yöneticinin anlayacağı neden. Bilinmeyen hatada boş döner. */
export function mailReason(e: unknown): string {
  const { code = '', responseCode = 0, message = '' } = e as SmtpError;
  if (code === 'EAUTH' || [530, 534, 535].includes(responseCode)) return 'E-posta sunucusu girişi kabul etmedi: kullanıcı adı veya uygulama şifresi yanlış ya da iptal edilmiş';
  if (/\b[45]\.4\.5\b/.test(message)) return 'E-posta hesabının günlük gönderim sınırı doldu';
  if (isPermanent(e)) return 'Alıcının e-posta sunucusu adresi reddetti: adres yanlış veya posta kutusu kapalı';
  if (responseCode >= 500) return 'E-posta sunucusu iletiyi reddetti';
  if (responseCode >= 400) return 'E-posta sunucusu şu anda kabul etmiyor';
  if (code === 'ETLS' || /certificate/i.test(message)) return 'E-posta sunucusuyla şifreli bağlantı kurulamadı';
  if (['ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'ECONNREFUSED', 'ECONNRESET', 'EDNS', 'ENOTFOUND'].includes(code)) return 'E-posta sunucusuna ulaşılamadı veya bağlantı koptu';
  return '';
}
/** Yalnızca alıcı adresinin kendisi reddedilmişse yeniden denemek boşunadır. Kota, giriş ve politika hataları sonradan düzelebilir. */
export function isPermanent(e: unknown) {
  const { code, responseCode = 0, message = '' } = e as SmtpError;
  if (code !== 'EENVELOPE' || responseCode < 500) return false;
  const detail = message.match(/\b5\.\d+\.\d+\b/)?.[0];
  return detail ? /^5\.(1\.[1236]|1\.10|2\.1)$/.test(detail) && /recipient/i.test(message) : /recipient/i.test(message) && [550, 551, 553].includes(responseCode);
}
/** Panelde görünen metin: önce anlaşılır neden, ardından sunucunun yanıtı. */
export function mailErrorText(e: unknown) {
  const reason = mailReason(e), raw = String((e as Error).message).replace(/\s+/g, ' ');
  return (reason ? `${reason} (${raw}` : raw).slice(0, 299) + (reason ? ')' : '');
}
