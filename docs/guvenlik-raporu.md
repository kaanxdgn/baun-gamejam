# Güvenlik raporu

Tarih: 28 Aralık 2026. Kapsam: API, web arayüzü, dosya yükleme, HTML5 oyunlar, bağımlılıklar ve Git geçmişi. Testler geliştirme bilgisayarında, üretim ayarlarıyla ayrıca denenerek yapıldı. Bağımsız bir sızma testi değildir. Tehditlerin listesi [tehdit analizindedir](tehdit-analizi.md).

## Sonuç

| Denetim | Sonuç |
|---|---|
| Yetki matrisi: her uç nokta, her rol, gerçek istek | geçti |
| BOLA taraması: bir etkinliğin bütün rolleri, başka etkinliğin gerçek kayıtları | sızıntı yok |
| SQL enjeksiyonu ve bozuk girdi | 500 hatası ve veri sızıntısı yok |
| Toplu atama, CSRF, XSS yanıt türü | geçti |
| Üretimde çerez, HSTS ve CSP | geçti |
| Zararlı dosyalar (sahte uzantı, betikli PDF, ZIP bombası, klasör dışına çıkan ZIP) | reddedildi |
| HTML5 oyunun çerez, depo, üst sayfa ve API'ye erişimi | engellendi (Chrome'da denendi) |
| `npm audit` (353 paket, geliştirme araçları dahil) | bilinen açık 0 |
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
| API | var | Hız sınırı, tek hata biçimi, CORS kapalı |
| Yapılandırma | var | Gizli değerler ortam değişkeninde; eksik ayarla sunucu açılmaz |

## Üretimde dönen başlıklar

`Content-Security-Policy` (betik, stil ve bağlantı yalnızca `'self'`; `object-src 'none'`; `frame-ancestors 'none'`), `Strict-Transport-Security` (1 yıl), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`. API yanıtlarında `Cache-Control: no-store`.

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
- İki adımlı doğrulama, sızdırılmış şifre denetimi ve virüs taraması eklenmedi.
