# Mimari

## Yapı

- `apps/web`: React arayüzü. Yalnızca `/api` ile konuşur, yetki kararı vermez.
- `apps/api`: NestJS sunucusu. Her modülde `controller` (HTTP), `service` (iş kuralı ve transaction) bulunur.
- `packages/shared`: Zod şemaları ve tipler. Aynı şema formu tarayıcıda, isteği sunucuda doğrular.
- `apps/api/migrations`: Sıralı SQL dosyaları. Uygulanmış dosya değiştirilirse araç durur.

Üretimde API, derlenmiş arayüzü de sunar. Tek adres olduğu için CORS gerekmez ve oturum çerezi başka siteye açılmaz.

## Teknoloji gerekçeleri

| Seçim | Neden | Bedeli |
|---|---|---|
| NestJS | Modül sınırları, bağımlılık enjeksiyonu, bütün isteklere uygulanan guard | Express'e göre daha çok kavram |
| PostgreSQL | Kısmi benzersiz indeks, satır kilidi, `SKIP LOCKED`, tetikleyici | Sunucu gerektirir |
| Kysely ve düz SQL migrasyon | Tip güvenli sorgu; kısıtlar SQL'de açıkça görünür | İlişkiler elle birleştirilir |
| Veritabanında oturum (JWT değil) | Hesap kapatma ve oturum iptali anında etkili olur | Her istekte bir sorgu |
| Veritabanında e-posta kuyruğu (Redis değil) | E-posta, iş kaydıyla aynı transaction'da yazılır; ek servis gerekmez | Çok yüksek hacme uygun değil |

## Bir isteğin yolu

1. Hız sınırı (`ThrottlerGuard`)
2. `AccessGuard`: Origin, oturum, CSRF, zorunlu şifre değişikliği, rol. Kuralı olmayan uç nokta kapalıdır.
3. `ZodPipe`: gövde, sorgu ve kimlik doğrulaması
4. Servis: iş kuralı, satır kilidi, denetim kaydı; hepsi tek transaction
5. `ErrorFilter`: her hatayı tek biçime çevirir, iç ayrıntıyı yalnızca günlüğe yazar

## Önemli kararlar

- **Mükerrer kayıt** uygulamada değil benzersiz kısıtla engellenir. Kod kontrolü eş zamanlı iki isteği kaçırabilir, kısıt kaçırmaz.
- **Eş zamanlı düzenleme**: `events.version` eşleşmezse kayıt 409 ile reddedilir.
- **E-posta kesintisi**: iş kaydı kalır, e-posta artan aralıklarla 6 kez denenir, sonra yönetici elle dener.
- **Tek kullanımlık bağlantı**: anahtar gönderim anında üretilir, veritabanında yalnızca SHA-256 özeti durur, tek `UPDATE` ile harcanır.
- **Arşiv**: etkinlik ve teması tetikleyiciyle kilitlenir. Tema her etkinliğin kendi satırıdır.
- **Aşama** saklanmaz, tarihlerden hesaplanır.

- **Kontenjan**: kararlar etkinlik satırını kilitler (`SELECT ... FOR UPDATE`), sayımı sonra yapar. Tetikleyici aynı kuralı ikinci kez denetler.
- **Seçim ön izlemesi**: listenin özeti (token) uygulama isteğiyle geri gelir. Arada puan değiştiyse liste uygulanmaz.
- **Bağımsız puan**: organizatör kendi puanını vermeden diğerlerininkini görmez. Seçim ekranındaki toplam puan bunun dışındadır.
- **Puan**: her kriter 0-1 arasına çevrilip ağırlıkla çarpılır, toplam 0-100 olur; organizatörlerin ortalamasına öncelik puanı eklenir. Hesap `application_scoreboard` görünümündedir.
- **Dosyalar**: içerik denetlenir, rastgele adla web kökü dışında durur. Transkript yalnızca yetki kontrollü adresten ve indirme olarak verilir. Görseller yeniden kodlanır.
- **GitHub**: adresten yalnızca kullanıcı adı alınır, istek sabit adrese gider. Yanıt gelmezse değerlendirme sürer.
- **Hesap açılışı**: aday önce üniversite e-postasını doğrulayıp hesabını açar, sonra başvurur. Kabulde yeni hesap ve geçici şifre üretilmez; katılım onayıyla aynı hesaba katılımcı rolü verilir.
- **Eğitime atanma**: etkinlikte eğitmen olmak yetmez; materyal, yoklama ve yanıt için o eğitime atanmış olmak gerekir. Etkinlik görevi geri alınan kişinin eski ataması yetki vermez.
- **Para**: tutarlar kuruş, süreler dakika olarak tam sayı saklanır; yuvarlama tek yerdedir (`amountKurus`).
- **Onaylı hakediş**: saatlik ücret onay anında hakedişe kopyalanır. Tetikleyici, aynı işlemde düzeltme kaydı yazılmamışsa tutarın değişmesini engeller. Kişi kendi hakedişini onaylayamaz.
- **QR yoklama**: kod rastgele ve kısa ömürlüdür, veritabanında yalnızca özeti durur, ekranda sürekli yenilenir. Bir oturuma bir kişi bir kez yazılır (benzersiz kısıt).
- **Yoklama kapanışı**: arka plan işi, kaydı olmayanı "katılmadı" yazar ve devam sınırının altına düşeni uyarır. Oran `attendance_summary` görünümünde hesaplanır.

## Bilinen sınırlılıklar

- QR kod, gerçekten sınıfta olmayan ama kodun canlı görüntüsünü alan birini ayırt edemez; kısa süre bunu zorlaştırır, tamamen önlemez.
- PDF denetimi kural tabanlıdır (betik, ek dosya, çalıştırma komutu, şifre). Tam bir virüs tarayıcı değildir.
- Dosyalar sunucu diskindedir; canlı ortamda kalıcı disk gerekir.
- Genel istek sınırı sunucu belleğindedir; birden fazla sunucuda her biri ayrı sayar. Giriş sınırı veritabanındadır, bu sorunu yaşamaz.
- Bir hesaba 15 dakikada 50 yanlış deneme yapılırsa gerçek sahibi de beklemek zorunda kalır; şifre sıfırlama açık kalır.
- Zayıf şifre listesi kısadır, sızdırılmış şifre veritabanı kullanılmaz.
- Öğrenci durumu üniversite e-postası ve organizatörün transkript onayıyla doğrulanır. OBS bağlantısı yoktur.
