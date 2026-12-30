# Tehdit analizi

Yöntem: korunacak varlıklar ve güven sınırları çıkarıldı, her sınır STRIDE başlıklarıyla incelendi. Test sütunundaki adlar `apps/api/test` klasöründedir. Ölçülen sonuçlar [güvenlik raporundadır](guvenlik-raporu.md).

## Korunan varlıklar

| Varlık | Sızarsa veya bozulursa |
|---|---|
| Transkript, öğrenci numarası, telefon, not ortalaması | Kişisel veri ihlali |
| Oturumlar ve şifre özetleri | Hesap ele geçirme |
| Seçim puanları, jüri puanları, oylar | Haksız sonuç |
| Yarışma teması (açıklanmadan önce) | Haksız üstünlük |
| Hakediş ve bütçe | Mali kayıp |
| Belgeler ve doğrulama kodları | Sahte sertifika |
| Denetim kaydı | Yapılanın ispat edilememesi |

## Güven sınırları

```mermaid
flowchart LR
  Z[Tarayıcı] -- HTTPS --> V[Vekil: Caddy]
  V --> A[API sunucusu]
  A -- TLS --> D[(PostgreSQL)]
  A -- TLS --> S[E-posta sunucusu]
  A -- HTTPS --> G[GitHub API]
  A -- süreli imzalı adres --> O[Yalıtılmış oyun çerçevesi]
  O -. erişemez .-> A
```

Sunucuya gelen her şey (gövde, adres, başlık, dosya, oyun ZIP'i, GitHub yanıtı) güvenilmez kabul edilir.

## Saldırgan türleri

1. İnternetten gelen, hesabı olmayan kişi
2. Hesabı olan öğrenci: başkasının verisini görmek, puanını veya yoklamasını değiştirmek isteyebilir
3. Başka bir etkinliğin görevlisi: kendi etkinliği dışına çıkmaya çalışabilir
4. Zararlı oyun veya dosya yükleyen katılımcı
5. Veritabanı yedeğini ele geçiren kişi

## Tehditler ve önlemler

| No | Tür | Tehdit | Önlem | Test | Kalan risk |
|---|---|---|---|---|---|
| T1 | Kimlik taklidi | Şifre deneme | argon2id; 15 dakikada hesap ve IP çiftine 5, hesaba 50, IP'ye 100 deneme. Sayaç şifreden önce artar. Açık oturumda mevcut şifreyi soran işlemlerde ayrı sayaç | auth, attacks | Biri hesabı bilerek kilitleyebilir; şifre sıfırlama açık kalır |
| T2 | Kimlik taklidi | Çerez çalma | `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`; veritabanında yalnızca özet; oturum listesi ve uzaktan kapatma | auth, security | Kişinin bilgisayarına giren kötü yazılım |
| T3 | Kimlik taklidi | Aktivasyon veya sıfırlama bağlantısının yeniden kullanılması | Süreli, tek kullanımlık; tek `UPDATE` ile harcanır | auth | E-posta hesabı ele geçirilmişse |
| T4 | Kimlik taklidi | Başka siteden istek (CSRF) | Origin denetimi, CSRF anahtarı, `SameSite` | auth | |
| T5 | Kimlik taklidi | IP başlığı uydurarak sınırı aşma | Vekil başlığına yalnızca ayarlandığında güvenilir | security | `CLIENT_IP_HEADER` yanlış ortamda açılırsa |
| T6 | Değiştirme | Başka jürinin puanını veya kesinleşen sonucu değiştirme | Kayıt sahibi denetimi, onay kilidi, tetikleyici | jam | |
| T7 | Değiştirme | Kota veya oy yarışı | Satır kilidi, benzersiz kısıt, tetikleyici | applications, jam | |
| T8 | Değiştirme | SQL enjeksiyonu | Bütün sorgular parametreli; sıralama alanları sabit listeden | security | |
| T9 | Değiştirme | Fazladan alanla yetki alma | Zod yalnızca tanımlı alanları geçirir | security | |
| T10 | Değiştirme | Yoklamayı uzaktan verme | Kısa ömürlü, yenilenen QR; tek kayıt | training | Kodun canlı görüntüsünü alan kişi ayırt edilemez |
| T11 | İnkâr | Yapılan değişikliğin inkârı | Kritik işlemler aynı transaction'da denetim kaydına yazılır; tetikleyici kaydın değişmesini engeller | admin | Veritabanı sahibi tetikleyiciyi kaldırabilir |
| T12 | Bilgi sızması | Adresteki kimliği değiştirerek başkasının kaydını okuma (IDOR/BOLA) | Kuralı olmayan uç kapalı; her sorgu etkinlik ve sahiplik koşullu | access, security | |
| T13 | Bilgi sızması | Transkripte doğrudan adresle erişme | Dosya web kökü dışında, rastgele adlı, yetki denetimli | applications | Yetkili organizatör dosyayı indirip dışarı verebilir |
| T14 | Bilgi sızması | Tema metnini ağ isteğinden okuma | Metin açıklanma anına kadar yanıta konmaz | jam | |
| T15 | Bilgi sızması | Hesabın var olduğunu öğrenme | Kayıt, giriş ve sıfırlama aynı yanıtı verir; sıfırlama en az 200 ms bekler, girişte hesap yokken de özet hesaplanır | auth, attacks | Çok sayıda ölçümle küçük süre farkları aranabilir |
| T16 | Bilgi sızması | Betik çalıştırma (XSS) | React kaçışı, betik için yalnızca `'self'` izni veren CSP, yalnızca http(s) bağlantı | security, auth | |
| T17 | Bilgi sızması | Hata mesajından iç yapı öğrenme | İstemciye genel mesaj ve istek numarası | security, attacks | |
| T18 | Bilgi sızması | Fotoğraftaki konum bilgisi | Görsel yeniden kodlanır; videodaki üst veri silinir | social | |
| T19 | Bilgi sızması | Yedeğin çalınması | Dosya izinleri kısıtlı; şifre ve anahtarlar özet hâlinde | backup | Yedek şifrelenmez; şifreli diskte saklanmalı |
| T20 | Hizmet kesintisi | Aşırı istek | Kişi ve IP başına sınır; giriş, dosya, oy ve belge doğrulamada daha dar sınır | auth | Dağıtık saldırıyı barındırma sağlayıcısı karşılar |
| T21 | Hizmet kesintisi | ZIP bombası, dev dosya | Boyut, dosya sayısı, form alanı ve açılmış boyut sınırı; kota | jam, attacks | Açılmış oyunlar kotaya sayılmaz |
| T22 | Hizmet kesintisi | E-posta veya GitHub kesintisi | Kuyruk ve yeniden deneme; zaman aşımı | auth, applications | |
| T23 | Yetki yükseltme | Zararlı HTML5 oyunun siteye erişmesi | `sandbox` (aynı köken izni yok), ayrı CSP, süreli imzalı adres | jam, uçtan uca | Oyun kendi çerçevesinde sahte bir form çizebilir; oyunun altında uyarı vardır |
| T24 | Yetki yükseltme | Zararlı dosya yükleme | İçerik imzası denetimi, sunucuda çalıştırmama, `nosniff`, indirme olarak sunma | applications, jam, attacks | Çalıştırılabilir oyunlarda virüs taraması yapılmaz |
| T25 | Yetki yükseltme | GitHub adresiyle iç ağa istek (SSRF) | Yalnızca kullanıcı adı alınır, istek sabit adrese gider | applications | |
| T26 | Yetki yükseltme | Organizatörün kendi yetkisini artırması | Organizatör rolünü yalnızca sistem yöneticisi verir; kişi kendi hakedişini onaylayamaz | access, training | |
| T27 | Yetki yükseltme | Zararlı bağımlılık | Kilit dosyası, `npm audit`, her gönderimde otomatik denetim | CI | Henüz bildirilmemiş açık |
| T28 | Kimlik taklidi | Kayıt formuyla başkasına üniversite adına sahte metin göndertme | Ad alanı satır sonu ve bağlantı kabul etmez; aynı kişiye dakikada en fazla bir hesap e-postası | attacks | |

## Bilerek kabul edilen riskler

- İki adımlı doğrulama yok. Yönetici hesabı için ileride eklenmelidir.
- Dosya taraması kural tabanlıdır, virüs veritabanı kullanmaz.
- Canlı demo hesaplarının şifresi değerlendirme için paylaşılır. Bu yüzden canlı ortamda gerçek kişi verisi bulunmamalıdır.
