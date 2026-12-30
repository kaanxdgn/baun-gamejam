# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

React, NestJS ve PostgreSQL ile yazılan dönem projesi. Hangi maddenin bittiği [gereksinim takibinde](docs/gereksinim-takibi.md) yazar.

Canlı adres: henüz yayınlanmadı. Yayınlama adımları: [canlıya alma](docs/canliya-alma.md)

## Kurulum

Gerekenler: Node.js 22.12 veya üstü, Docker Desktop (veya PostgreSQL 16).

1. Veritabanını aç: `docker compose up -d`
2. Paketleri kur: `npm install`
3. `apps/api/.env.example` dosyasını aynı klasöre `.env` adıyla kopyala. `APP_SECRET` ve `SEED_PASSWORD` satırlarını doldur.
4. Tabloları kur: `npm run db:migrate`
5. Örnek veriyi ekle: `npm run db:seed`. Baştan başlamak için `npm run db:reset` (bu bilgisayardaki bütün verileri siler)
6. Bir uçbirimde `npm run dev:api`, ikincisinde `npm run dev:web` çalıştır.
7. http://localhost:5173 adresini aç.

### E-posta

Ayar yapılmadıkça e-posta gönderilmez; `apps/api/var/mail` klasörüne metin dosyası olarak yazılır. Gerçekten göndermek için Gmail yeterlidir:

1. Google hesabında **2 Adımlı Doğrulama**'yı aç.
2. https://myaccount.google.com/apppasswords adresinde bir **uygulama şifresi** üret (16 harf).
3. `npm run eposta` çalıştır. Adresi ve şifreyi sorar, bir deneme e-postası gönderir ve çalışırsa `apps/api/.env` dosyasına yazar.
4. `npm run dev:api` penceresini kapatıp yeniden başlat.

E-postalardaki bağlantılar `APP_URL` adresini açar. Geliştirmede bu `localhost` olduğu için bağlantı yalnızca sitenin çalıştığı bilgisayarda açılır. Örnek hesapların `example.com` adreslerine hiçbir zaman gönderilmez.

Hesap açabilen e-posta uzantıları **Yönetim > Ayarlar** ekranından yönetilir. Varsayılan `ogr.balikesir.edu.tr` adresidir; yönerge yalnızca üniversite öğrencilerini ister.

Canlıda tarayıcı oyunlarını ayrı bir alan adından sunmak için `GAMES_ORIGIN` ayarlanabilir. Boşsa oyunlar aynı adresten, yalıtılmış olarak çalışır.

## Demo hesapları

Şifre hepsinde `.env` içindeki `SEED_PASSWORD` değeridir. Kişiler uydurmadır.

| Hesap | Görev |
|---|---|
| yonetici@example.com | Sistem yöneticisi |
| organizator@example.com | Kış, Mini Jam ve İlk Adım etkinliklerinde organizatör |
| organizator2@example.com | Güz ve İlk Adım'da organizatör, Kış'ta jüri |
| egitmen@example.com, egitmen2@example.com | Eğitmen |
| yardimci@example.com | Yardımcı eğitmen |
| juri@example.com, juri2@example.com | Jüri |
| katilimci@example.com | Katılımcı |
| ogrenci1@ogrenci.example.com | Başvurusu olmayan öğrenci; başvuru formu bununla denenir |
| ogrenci2 ile ogrenci16 arası, @ogrenci.example.com | Kış etkinliğine başvurmuş öğrenciler |
| kampci1 ile kampci23 arası, @ogrenci.example.com | Güz kampının katılımcıları |

Örnek etkinlikler: **Kış Game Jam** (başvuru açık), **Güz Oyun Kampı** (eğitim sürüyor, takımlar kurulmadı), **Mini Jam** (jüri ve halk oylaması sürüyor), **İlk Adım Game Jam** (arşivlenmiş, sonuçları yayında).

## Komutlar

| Komut | İşi |
|---|---|
| `npm test` | API testleri. `TEST_DATABASE_URL` veritabanını siler ve yeniden kurar |
| `npm run test:e2e` | Tarayıcı testleri. İlk seferde `npx playwright install chromium` gerekir |
| `npm run typecheck` | Tip kontrolü |
| `npm run perf` | Yük testi. Test veritabanını siler, `docs/performans-raporu.md` dosyasını günceller |
| `npm run backup`, `npm run restore` | Yedek alır, boş veritabanına geri yükler ([ayrıntı](docs/yedekleme.md)) |
| `npm run build`, `npm start` | Üretim için derler; tabloları günceller ve sunucuyu açar |
| `npm run docs:matrix`, `docs:er`, `docs:api`, `docs:tests` | Yetki matrisini, ER diyagramını, API belgesini ve test raporunu üretir |
| `npm run db:types` | Migrasyondan sonra veritabanı tiplerini yeniler |
| `npm audit` | Bağımlılık açığı kontrolü |

Belge PDF'lerinde kullanılan yazı tipleri `apps/api/assets/fonts` klasöründedir (SIL Open Font License).

Test raporları `reports/` klasörüne yazılır.

## Belgeler

- [Mimari, teknoloji gerekçeleri ve bilinen sınırlılıklar](docs/mimari.md)
- [ER diyagramı](docs/er-diyagrami.md)
- [Yetki matrisi](docs/yetki-matrisi.md)
- [API belgesi](docs/api.md) ve [OpenAPI dosyası](docs/openapi.json)
- [Tehdit analizi](docs/tehdit-analizi.md) ve [güvenlik raporu](docs/guvenlik-raporu.md)
- [Test raporu](docs/test-raporu.md) ve [performans raporu](docs/performans-raporu.md)
- [Yedekleme](docs/yedekleme.md) ve [veri saklama politikası](docs/veri-saklama.md)
- [Canlıya alma](docs/canliya-alma.md)
- [Savunma hazırlığı](docs/savunma-hazirligi.md) (çalışma notu)
- [Sürüm notları](docs/surum-notlari.md)
- [Gereksinim takibi](docs/gereksinim-takibi.md)
