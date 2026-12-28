# Canlıya alma

Uygulama Render'da, veritabanı Neon'da, e-posta Brevo üzerinden çalışır. Üçünün de ücretsiz planı yeterlidir. Uygulama arayüzü de kendisi sunar, ayrı bir web sunucusu gerekmez.

## 1. Veritabanı (Neon)

1. neon.com adresinde GitHub hesabınla kayıt ol.
2. Yeni proje aç. Postgres sürümü **16**, bölge **Frankfurt**.
3. **Connect** düğmesine bas, **Connection pooling** seçeneğini kapat, bağlantı adresini kopyala. Adreste `-pooler` geçmemelidir.

## 2. E-posta (Brevo)

1. brevo.com adresinde hesap aç, gönderen adresini **Senders** bölümünde doğrula.
2. **SMTP & API** bölümünden SMTP kullanıcı adını al ve bir SMTP anahtarı üret.
3. `SMTP_URL` değerini şöyle kur: `smtp://KULLANICI:ANAHTAR@smtp-relay.brevo.com:2525`. Kullanıcı adındaki `@` işaretini `%40` yaz.

Kapı 2525 olmalıdır; Render ücretsiz planda 25, 465 ve 587'yi kapatır. Hesap hazır değilse `SMTP_URL` için `kapali` yaz. E-postalar panelde "gönderilemedi" görünür, sonra yeniden denenebilir.

## 3. Uygulama (Render)

1. Kodun GitHub'daki `main` dalında olduğundan emin ol.
2. render.com adresinde GitHub hesabınla kayıt ol.
3. **New > Blueprint** seç, depoyu bağla. Ayarlar `render.yaml` dosyasından gelir.
4. Sorulan değerleri gir:

| Ad | Değer |
|---|---|
| `DATABASE_URL` | Neon bağlantı adresi |
| `SEED_PASSWORD` | Demo hesaplarının ortak şifresi, en az 10 karakter. Kendi bilgisayarındakinden farklı olsun |
| `SMTP_URL` | 2. adımdaki adres veya `kapali` |
| `MAIL_FROM` | `BAUN Game Jam <doğruladığın adres>` |

5. **Apply** düğmesine bas. İlk açılışta tablolar kurulur ve veritabanı boşsa örnek veri eklenir.

`APP_SECRET` değerini Render üretir. `APP_URL` boş bırakılır; Render'ın verdiği adres kullanılır. Kendi alan adını bağlarsan `APP_URL` olarak onu yaz.

## 4. Denetim

- `https://<adres>/api/health` açılıyor mu?
- Demo hesaplarıyla giriş yapılıyor mu?
- Mini Jam'deki tarayıcı oyunu açılıyor mu?
- "Şifremi unuttum" e-postası geliyor mu? Bunun için kendi e-postanla bir hesap gerekir (Yönetim > Kullanıcılar).
- GitHub'daki **Actions** sekmesinde testler yeşil mi?

## Bilmen gerekenler

- Site 15 dakika ziyaret edilmezse uyur, ilk açılış yaklaşık bir dakika sürer. Sunumdan önce siteyi aç.
- Render'ın diski kalıcı değildir. Bu yüzden `STORAGE=database` ayarlıdır ve dosyalar Neon'da durur. Neon'un ücretsiz alanı 1 GB'tır; büyük oyunları bağlantıyla teslim et.
- Siteyi uyanık tutan "ping" servisleri kullanma, Neon'un aylık ücretsiz süresini bitirir.
- `main` dalına her gönderimde Render siteyi kendiliğinden günceller, migrasyonları açılışta uygular.
- Örnek veriyi baştan kurmak için Neon'da veritabanını silip aynı adla yeniden oluştur, sonra Render'da **Manual Deploy** seç.
- `SEED_PASSWORD` sonradan değişirse var olan hesapların şifresi değişmez.

## Geri dönüş

Yeni sürüm bozuksa Render'da **Events** bölümünden önceki sürüme dön. Migrasyonlar geri alınmaz; veri bozulduysa [yedekten](yedekleme.md) yeni bir veritabanına dönülür.

## Başka bir sunucu

Node.js 22.12+ ve PostgreSQL 16 olan her yerde çalışır: `npm ci --include=dev && npm run build && npm start`. HTTPS'i öndeki vekil sağlar. `NODE_ENV=production`, `APP_URL`, `APP_SECRET`, `DATABASE_URL`, `SMTP_URL`, `MAIL_FROM` ve `TRUST_PROXY=1` gerekir. `CLIENT_IP_HEADER` yalnızca vekil o başlığı kendisi yazıyorsa ayarlanır.
