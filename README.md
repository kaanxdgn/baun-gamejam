# BAÜN Oyun Geliştirme Kampı ve Game Jam Yönetim Platformu

React, NestJS ve PostgreSQL ile yazılan dönem projesi. Hangi maddenin bittiği [gereksinim takibinde](docs/gereksinim-takibi.md) yazar.

Canlı adres: henüz yayınlanmadı. Yayınlama adımları: [canlıya alma](docs/canliya-alma.md)

## Kurulum

Adımlar macOS içindir; Linux'ta da aynıdır. Komutların hepsi Terminal'de çalıştırılır.

Önce şunları kur:

- **Node.js** 22.12 veya üstü (nodejs.org, LTS sürümü). Denetlemek için: `node -v`
- **Docker Desktop** (docker.com). Kurduktan sonra bir kez aç ve açık bırak. Docker kullanmak istemezsen: [Docker olmadan](#docker-olmadan)
- **Git**. `git --version` yaz; yoksa macOS kurmayı kendisi önerir

1. Projeyi indir ve klasörüne gir. Sonraki bütün komutlar bu klasörde çalıştırılır:

   ```bash
   git clone https://github.com/kaanxdgn/baun-gamejam.git
   cd baun-gamejam
   ```

2. Paketleri kur: `npm install`
3. Veritabanını aç: `docker compose up -d --wait`
4. Ayar dosyasını oluştur. Adı noktayla başladığı için Finder'da görünmez, bu yüzden Terminal'den açılır:

   ```bash
   cp apps/api/.env.example apps/api/.env
   openssl rand -hex 32
   open -e apps/api/.env
   ```

   İkinci komutun yazdığı uzun metni `APP_SECRET=` satırının sonuna yapıştır. `SEED_PASSWORD=` satırının sonuna, demo hesaplarında kullanacağın en az 10 karakterlik bir şifre yaz. Kaydet ve kapat. Diğer satırlar olduğu gibi kalır.
5. Tabloları kur: `npm run db:migrate`
6. Örnek veriyi ekle: `npm run db:seed`
7. Sunucuyu başlat: `npm run dev:api`. İlk açılış bir dakikayı bulabilir; `Nest application successfully started` yazınca hazırdır. Bu pencere açık kalır.
8. İkinci bir Terminal penceresi aç, yine proje klasörüne gir (`cd baun-gamejam`) ve arayüzü başlat: `npm run dev:web`
9. http://localhost:5173 adresini aç. Giriş için: [demo hesapları](#demo-hesapları)

Durdurmak için iki pencerede de Ctrl+C. Sonraki günlerde yalnızca Docker Desktop'ı aç ve 3, 7, 8. adımları yap. Yeni sürüm indirdiysen (`git pull`) önce `npm install` ve `npm run db:migrate` çalıştır.

Baştan başlamak için `npm run db:reset`. Bu bilgisayardaki bütün verileri siler, tabloları ve örnek veriyi yeniden kurar.

Yalnızca örnek oyunları, kapakları ve galeri resimlerini yenilemek için `npm run ornekler`. Hesaplara ve kendi eklediklerine dokunmaz, istediğin kadar çalıştırabilirsin.

### Docker olmadan

PostgreSQL 16 kuruluysa 3. adımın yerine kullanıcıyı ve iki veritabanını oluştur:

```bash
psql postgres -c "CREATE ROLE gamejam LOGIN CREATEDB PASSWORD 'gamejam'"
createdb -O gamejam gamejam_dev
createdb -O gamejam gamejam_test
```

Sonra `apps/api/.env` içindeki iki adreste `5433` yerine `5432` yaz.

### E-posta

Ayar yapılmadıkça e-posta gönderilmez; `apps/api/var/mail` klasörüne metin dosyası olarak yazılır. Gerçekten göndermek için Gmail yeterlidir:

1. Google hesabında **2 Adımlı Doğrulama**'yı aç.
2. https://myaccount.google.com/apppasswords adresinde bir **uygulama şifresi** üret (16 harf).
3. `npm run eposta` çalıştır. Adresi ve şifreyi sorar, bir deneme e-postası gönderir ve çalışırsa `apps/api/.env` dosyasına yazar.
4. `npm run dev:api` penceresini kapatıp yeniden başlat.

E-postalardaki bağlantılar `APP_URL` adresini açar. Geliştirmede bu `localhost` olduğu için bağlantı yalnızca sitenin çalıştığı bilgisayarda açılır. Örnek hesapların `example.com` adreslerine hiçbir zaman gönderilmez.

Hesap açabilen e-posta uzantıları **Yönetim > Ayarlar** ekranından yönetilir. Varsayılan `ogr.balikesir.edu.tr` adresidir; yönerge yalnızca üniversite öğrencilerini ister.

Canlıda tarayıcı oyunlarını ayrı bir alan adından sunmak için `GAMES_ORIGIN` ayarlanabilir. Boşsa oyunlar aynı adresten, yalıtılmış olarak çalışır.

## Sorun giderme

| Belirti | Neden ve çözüm |
|---|---|
| `Cannot connect to the Docker daemon` veya `failed to connect to the docker API` | Docker Desktop kapalı. Aç, balina simgesi durulunca `docker compose up -d --wait` komutunu yinele |
| `Veritabanına ulaşılamadı` | Veritabanı kapalı. Docker Desktop'ı aç, `docker compose up -d --wait` çalıştır |
| `port is already allocated` (5433) | Bu kapıyı başka bir veritabanı kullanıyor. `docker ps` ile bul, `docker stop AD` ile durdur |
| `EADDRINUSE` ve `3000` | Kapı 3000 dolu; çoğunlukla açık unutulmuş eski sunucudur. [Kapıyı boşalt](#kapıyı-boşaltma). Kapıyı değiştirme, arayüz sunucuyu 3000'de arar |
| `Port 5173 is already in use` | Arayüz başka bir pencerede açık. Onu kullan veya aynı yolla kapat |
| Değişiklik ya da yeni e-posta ayarı görünmüyor | Eski sunucu hâlâ çalışıyor. `dev:api` kod ve `.env` değişince kendiliğinden yenilenmez: penceresinde Ctrl+C, sonra yeniden `npm run dev:api`. Pencereyi bulamıyorsan [kapıyı boşalt](#kapıyı-boşaltma) |
| Site eski görünüyor veya `İstek beklenmeyen bir siteden geldi` | Yanlış adres açık. Geliştirirken http://localhost:5173 kullanılır; 3000 son derlenen arayüzü gösterir |
| Sayfa açılıyor ama veri gelmiyor, `http proxy error` | `dev:api` penceresi kapalı veya hâlâ derleniyor. Hazır yazısını bekle |
| `Ortam ayarları geçersiz` | Altında yazan satır `apps/api/.env` içinde boş veya hatalı |
| Örnek hesapla giriş olmuyor | Şifre, veri eklendiği sıradaki `SEED_PASSWORD` değeridir. Sonradan değiştirdiysen `npm run db:reset` (bütün verileri siler) |

### Kapıyı boşaltma

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
kill PID
```

İlk komut kapıyı kullanan programı gösterir. `COMMAND` sütununda `node` yazıyorsa ikinci komutta `PID` yerine o satırdaki sayıyı yaz. Başka bir programsa onu kendi penceresinden kapat.

### E-posta gelmiyor

Sırayla bak:

1. `dev:api` penceresinde `E-postalar gönderilmiyor` uyarısı varsa e-posta ayarlı değildir. İletiler `apps/api/var/mail` klasöründedir (`open apps/api/var/mail`); bağlantıyı oradan açabilirsin. Göndermek için [E-posta](#e-posta) adımlarını yap.
2. Ayarı yeni yaptıysan sunucuyu yeniden başlat. Eski sunucu eski ayarla çalışır.
3. Yönetici hesabıyla **Yönetim > E-postalar** ekranına bak. "Gönderilemedi" yazanın nedeni yanındadır; düzelttikten sonra **Yeniden dene**'ye bas.
4. "Gönderildi" yazıyorsa gereksiz klasörüne bak. Üniversite adresi iletiyi geç teslim edebilir.
5. Alıcı `example.com` adresiyse ileti bilerek gönderilmez.
6. Okul ağı e-posta kapısını (587) kapatmış olabilir. Telefonunun internetiyle dene.

Kayıt ve "Şifremi unuttum" ekranları, adres kayıtlı olsa da olmasa da aynı yanıtı verir. Şifre sıfırlama e-postası yalnızca var olan hesaba gider.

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
| `npm run build`, `npm start` | Üretim için derler; tabloları günceller ve sunucuyu açar. Bu bilgisayarda denemek için `.env` içinde `APP_URL=http://localhost:3000` yaz ve o adresi aç |
| `npm run docs:matrix`, `npm run docs:er`, `npm run docs:api` | Yetki matrisini, ER diyagramını ve API belgesini üretir. Önce `npm run build` |
| `npm run docs:tests` | Test raporunu üretir. Önce `npm test` ve `npm run test:e2e` |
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
