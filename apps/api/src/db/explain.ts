/** Kurulum komutlarında bağlantı hatasını ne yapılacağıyla birlikte anlatır. localhost iki adrese çözülünce asıl iletinin metni boş gelebilir; bu yüzden koda bakılır. */
export function explainDb(e: unknown): string {
  const { code, message } = e as { code?: string; message?: string };
  if (!process.env.DATABASE_URL) return 'DATABASE_URL yok. apps/api/.env dosyasını oluştur: cp apps/api/.env.example apps/api/.env';
  if (code === 'ECONNREFUSED') return 'Veritabanına ulaşılamadı. Docker Desktop açık mı? Açıksa şunu çalıştırıp yeniden dene: docker compose up -d --wait';
  if (code === '57P03' || code === 'ECONNRESET') return 'Veritabanı henüz açılıyor. Birkaç saniye sonra yeniden dene.';
  if (code === '3D000') return 'Bu adda bir veritabanı yok. apps/api/.env içindeki DATABASE_URL satırına bak.';
  if (code === '28P01' || code === '28000') return 'Veritabanı kullanıcı adını veya şifreyi kabul etmedi. apps/api/.env içindeki DATABASE_URL satırına bak.';
  return message || String(e);
}
