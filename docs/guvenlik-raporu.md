# Güvenlik raporu

Tarih: 28 Aralık 2026, ikinci denetim 30 Aralık 2026. Kapsam: API, web arayüzü, dosya yükleme, HTML5 oyunlar, bağımlılıklar ve Git geçmişi. Testler geliştirme bilgisayarında, üretim ayarlarıyla ayrıca denenerek yapıldı. Bağımsız bir sızma testi değildir. Tehditlerin listesi [tehdit analizindedir](tehdit-analizi.md).

## Sonuç

| Denetim | Sonuç |
|---|---|
| Yetki matrisi: her uç nokta, her rol, gerçek istek | geçti |
| BOLA taraması: bir etkinliğin bütün rolleri, başka etkinliğin gerçek kayıtları | sızıntı yok |
| SQL enjeksiyonu ve bozuk girdi | veri sızıntısı yok; NUL karakterindeki 500 hatası düzeltildi, sonra bütün uçlara 852 bozuk istek gönderildi, 500 çıkmadı |
| Toplu atama, CSRF, XSS yanıt türü | geçti |
| Üretimde çerez, HSTS ve CSP | geçti |
| Zararlı dosyalar (sahte uzantı, betikli PDF, ZIP bombası, klasör dışına çıkan ZIP) | reddedildi; ikinci denetimde bulunan atlatma yolları kapatıldı |
| HTML5 oyunun çerez, depo, üst sayfa ve API'ye erişimi | engellendi (Chrome'da denendi) |
| `npm audit` (geliştirme araçları dahil) | bilinen açık 0 |
| Git geçmişinde anahtar, `.env` veya sertifika dosyası | bulunmadı |

Test adları ve süreleri: [test raporu](test-raporu.md).

## Bu aşamada bulunan ve düzeltilenler

| Bulgu | Etki | Düzeltme |
|---|---|---|
| Vekil arkasında ziyaretçinin IP'si doğru okunmayabilirdi | Herkes aynı IP sayılır, giriş sınırı yanlış kişileri durdurur | `CLIENT_IP_HEADER` ayarı ve testi |
| E-posta sunucusu şifreli bağlantı sunmazsa şifresiz devam edilebilirdi | Anahtar ağda okunabilir | Üretimde TLS zorunlu |
| Denetim kaydı her açılışta bütün satırları sayıyordu | Yönetici sayfasıyla sunucu yavaşlatılabilir | Sayım 10.000'de durur |
| Kişisel veriler süresiz duruyordu | Gereksiz saklama | [Saklama politikası](veri-saklama.md), otomatik silme, hesap silme |
| Oyun adresindeki süreli imza sunucu günlüğüne yazılıyordu | Günlüğü gören kişi, süresi dolmadan oyunu açabilirdi | Günlükte gizlenir |
| Zararlı bir oyun kendi içinde şifre isteyebilir | Kullanıcı aldatılabilir | Oyunun altında uyarı |

## İkinci denetimde bulunan ve düzeltilenler

Testleri `apps/api/test/attacks.test.ts` dosyasındadır; her biri düzeltmeden önceki kodda başarısız olur.

| Bulgu | Etki | Düzeltme |
|---|---|---|
| PDF denetimi sahte `stream` sözcüğü veya alışılmadık nesne akışıyla atlatılabiliyordu | Betikli PDF, dosyayı açan organizatöre ulaşabilirdi | Bütün dosya taranır, açılamayan nesne akışı reddedilir |
| Dosya sayısını az bildiren ZIP, içindeki betiği saklayabiliyordu; `kur.bat.` adı da geçiyordu | İndirilen oyunda gizli betik | Liste ile sayı karşılaştırılır, ad sonundaki nokta ve boşluk hesaba katılır |
| Görsel ve paylaşım uçlarında dosya dışı form alanları sınırsızdı | Tek istekle bellek 339 MB'tan 1,4 GB'a çıktı | En çok 2 alan, alan başına 100 KB; aynı denemede bellek 370 MB |
| Açık oturumda mevcut şifre sınırsız denenebiliyordu | Oturumu ele geçiren kişi şifreyi bulabilirdi | Girişteki sınır, ayrı sayaçla burada da uygulanır |
| Şifre sıfırlama, kayıtlı adreste daha uzun sürüyordu (9 ms, 3 ms) | Hesabın varlığı anlaşılabilirdi | Yanıt en az 200 ms bekler |
| Kayıt formundaki ada satır sonu ve bağlantı yazılabiliyordu | Üniversite adına sahte e-posta metni | Ad alanı bunları reddeder |
| NUL karakteri ve bozuk sıkıştırma 500 döndürüyordu | Günlük kirliliği | 400 döner |
| `INDEX.HTML` adlı oyun açılmıyor, her istekte ZIP yeniden açılıyordu | Sunucu yorulabilirdi | Dosya `index.html` adıyla açılır |

## OWASP ASVS karşılaştırması

Konular ASVS başlıklarına göre gruplandı. Bu bir ASVS sertifikası veya eksiksiz madde listesi değildir.

| Konu | Durum | Nasıl? |
|---|---|---|
| Girdi doğrulama | var | Her uç noktada Zod şeması, sunucuda çalışır |
| Çıktı ve enjeksiyon | var | React kaçışı, parametreli SQL, CSV/Excel formül koruması |
| Kimlik doğrulama | kısmen | argon2id, zayıf şifre listesi, deneme sınırı. İki adımlı doğrulama yok |
| Oturum | var | Rastgele 256 bit anahtar, veritabanında özet, boşta kalma ve mutlak süre, iptal |
| Yetkilendirme | var | Varsayılan kapalı; rol, etkinlik ve sahiplik ayrı denetlenir |
| Kriptografi | var | Standart kütüphane; sabit zamanlı karşılaştırma |
| Hata ve kayıt | var | Genel mesaj, istek numarası, değiştirilemeyen denetim kaydı |
| Veri koruma | var | Saklama süresi, dışa aktarma, silme, `no-store` |
| İletişim | canlıda doğrulanacak | HSTS ve `Secure` çerez üretim ayarında denendi; HTTPS sertifikasını VPS'te Caddy alır ve yeniler |
| Dosya | kısmen | İçerik denetimi, kota, yalıtım. Virüs taraması yok |
| API | var | Hız sınırı, tek hata biçimi, CORS kapalı (yalnızca imzalı adresteki oyun dosyaları açık; oyun boş kökende çalıştığı için gerekir) |
| Yapılandırma | var | Gizli değerler ortam değişkeninde; eksik ayarla sunucu açılmaz |

## Üretimde dönen başlıklar

`Content-Security-Policy` (betik, stil ve bağlantı yalnızca `'self'`; `object-src 'none'`; `frame-ancestors 'none'`), `Strict-Transport-Security` (1 yıl), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy` (kamera, mikrofon, konum, ödeme ve USB kapalı). API yanıtlarında `Cache-Control: no-store`; ayrıcalıklar: ziyaretçiye açık etkinlik ve arşiv verisi, genel görseller ve paylaşım dosyaları.

## Gizli bilgiler

- `.env` depoda yoktur, `.gitignore` içindedir. Depoda yalnızca değerleri boş `.env.example` bulunur.
- Arayüz paketine hiçbir anahtar girmez.
- Sunucu günlüğüne istek gövdesi, şifre, çerez ve e-posta içeriği yazılmaz.
- `docker-compose.yml` ve otomatik testlerdeki `gamejam` şifresi, yalnızca kişinin kendi bilgisayarına açık geçici veritabanı içindir.

## Tekrarlama

```
npm test
npm run test:e2e
npm audit
git log --all --name-only --format= | sort -u | grep -iE "\.env|\.pem|\.key"
```

Son komut yalnızca `apps/api/.env.example` yazmalıdır. Canlı adresin başlıkları için: `curl -sI https://<adres>`

## Açık kalan işler

- Canlı adreste HTTPS, başlık ve çerez denetimi yayından sonra tekrarlanmalı.
- Açılmış HTML5 oyunlar disk kotasına sayılmaz. Tek oyun 300 MB, oyun başına 30 sürüm sınırı vardır; sunucunun disk doluluğu izlenmeli.
- PDF denetimi kural tabanlıdır, özenle hazırlanmış bir dosya yine geçebilir. PDF'ler sunucuda açılmaz, indirme olarak sunulur.
- İki adımlı doğrulama, sızdırılmış şifre denetimi ve virüs taraması eklenmedi.
