# Performans raporu

`npm run perf` ile tekrarlanır. Betik test veritabanını yaklaşık on yıllık kullanıma denk sentetik veriyle doldurur (5.000 hesap, 12 etkinlik), uygulamayı ayrı bir süreçte açar ve HTTP üzerinden yük bindirir.

## Ne değişti?

İlk ölçüm (28 Aralık 2026, aynı makine, 50 bağlantı, 3 saniye) üç yavaş uç gösterdi. Düzeltmeden sonra aynı uçlar yeniden ölçüldü (4 saniye).

| Uç | Önce | Sonra | Yapılan |
|---|---|---|---|
| Başvuru raporu | 7 istek/sn, ortanca 2.103 ms | 411 istek/sn, ortanca 119 ms | "Daha önce başvurmuş mu" denetimi `applications.user_id` için dizin olmadığından her satırda geniş tarama yapıyordu. `applications_user_idx` eklendi. Tek sorgu 47 ms sürüyordu. |
| Denetim kaydı (200.000 satır) | 107 istek/sn, ortanca 423 ms | 632 istek/sn, ortanca 74 ms | Her sayfa açılışında bütün satırlar sayılıyordu. Sayım 10.000'de durur, ekranda "10.000+" yazar. |
| Devam raporu | 23 istek/sn, ortanca 2.625 ms | 175 istek/sn, ortanca 278 ms | Bu rapora özel bir değişiklik yapılmadı. Sorgu tek başına 10-14 ms sürüyor; ilk ölçümdeki farkın nedeni ayrıca araştırılmadı. |

### İkinci inceleme (29-30 Aralık 2026)

Bu ölçümler başka işlerin de çalıştığı bir makinede alındı. Süreler yalnızca kendi satırındaki önce ve sonra değerini karşılaştırmak içindir, aşağıdaki güncel ölçüm tablosuyla karşılaştırılmaz.

| Sorun | Önce | Sonra | Yapılan |
|---|---|---|---|
| Seçim ön izlemesi | Tek istek yaklaşık 200 ms | yaklaşık 20 ms | `application_scoreboard` görünümü bütün etkinliklerin puanını hesaplıyordu. Sorguya görünümün `event_id` koşulu eklendi. |
| 30 kişi aynı anda fotoğraf yükler | Diğer sayfalar en çok 2,3 sn bekledi | 0,2 sn | Görsel küçültme Node'un ortak iş parçacıklarını ve veritabanı bağlantılarını dolduruyordu. Aynı anda iki görsel işlenir, işlem veritabanı bağlantısı açılmadan yapılır. |
| 30 takım aynı anda 20 MB teslim eder (`STORAGE=database`) | 12,0 sn | 7,9 sn | Teslim etkinlik satırını tek başına kilitliyordu. Artık paylaşımlı kilit (`FOR SHARE`) alır, takımlar birbirini beklemez. |
| Jüri sayfası | Takım başına bir sorgu | Tek sorgu | En geç son tarih tek sorguda bulunur. |

200 adaylık listenin uygulanması (karar, davet ve e-posta kuyruğu) 0,65 saniye sürdü. Bu sürede aynı etkinliği kilitleyen diğer işlemler sırada bekler.

Ziyaretçi sayfaları için ayrıca 10 saniyelik bellek içi önbellek eklendi. Çerezli isteklere uygulanmaz, her yazma isteği önbelleği boşaltır. Değişmeyen yanıt `ETag` ile 304 döner.

## Güncel ölçüm

<!-- ölçüm başı -->

Ölçüm: 28 Aralık 2026 18:46. Makine: 2 çekirdek (Intel(R) Xeon(R) Processor @ 2.30GHz), 16 GB bellek, Node.js v22.24.0. Yük üreticisi, uygulama ve veritabanı aynı makinededir. Her satırda 50 eş zamanlı bağlantı, 6 saniye.

Veri: audit_logs 200.371, media_likes 120.000, notifications 102.079, media_comments 48.000, files 29.160, application_scores 28.800, media_posts 24.000, attendance_records 19.200, application_reviews 9.600, applications 5.100, users 5.000, role_assignments 2.761, team_members 2.160, email_outbox 2.079 satır.

### Veritabanından yanıt (önbellek kapalı)

| Senaryo | İstek/sn | Ortanca (ms) | %97,5 (ms) | %99 (ms) | Hata |
|---|---|---|---|---|---|
| Ana sayfa verisi | 898 | 53 | 90 | 103 | 0 |
| Etkinlik sayfası | 270 | 183 | 207 | 212 | 0 |
| Oyun listesi (60 oyun) | 660 | 74 | 108 | 123 | 0 |
| Galeri (2.000 paylaşım) | 491 | 98 | 136 | 148 | 0 |
| Arşiv ve oyun araması | 1.203 | 41 | 55 | 65 | 0 |
| Oturum bilgisi | 1.219 | 40 | 62 | 73 | 0 |
| Bildirimler (100.000 kayıt) | 850 | 58 | 78 | 83 | 0 |
| Üye galerisi | 472 | 104 | 131 | 141 | 0 |
| Yarışma sayfası | 732 | 67 | 91 | 98 | 0 |
| Başvuru listesi (puanlı, sıralı) | 457 | 107 | 133 | 175 | 0 |
| Başvuru araması | 531 | 93 | 112 | 121 | 0 |
| Başvuru raporu | 420 | 117 | 144 | 166 | 0 |
| Devam raporu | 189 | 257 | 362 | 627 | 0 |
| Yıl karşılaştırması | 219 | 218 | 318 | 432 | 0 |
| Hesap araması (5.000 hesap) | 330 | 146 | 192 | 320 | 0 |
| Denetim kaydı (200.000 kayıt) | 695 | 70 | 91 | 105 | 0 |

### Ziyaretçi sayfaları, önbellek açık (üretimdeki ayar)

| Senaryo | İstek/sn | Ortanca (ms) | %97,5 (ms) | %99 (ms) | Hata |
|---|---|---|---|---|---|
| Ana sayfa verisi | 6.554 | 6 | 15 | 20 | 0 |
| Etkinlik sayfası | 6.557 | 6 | 14 | 15 | 0 |
| Oyun listesi (60 oyun) | 5.199 | 8 | 17 | 20 | 0 |
| Galeri (2.000 paylaşım) | 5.871 | 8 | 16 | 18 | 0 |
| Arşiv ve oyun araması | 6.979 | 7 | 12 | 15 | 0 |

### Aynı anda gelen yazma istekleri

| Senaryo | İstek/sn | Ortanca (ms) | %97,5 (ms) | %99 (ms) | Hata |
|---|---|---|---|---|---|
| 300 kişi aynı anda başvurur | 294 | 681 | 974 | 982 | 0 |
| Aynı 300 kişi yeniden başvurur (hepsi reddedilmeli) | 341 | 606 | 844 | 849 | 0 |
| 60 takım aynı anda oyun teslim eder | 158 | 240 | 371 | 376 | 0 |

<!-- ölçüm sonu -->

## Kullanılan yöntemler

- **Sayfalama ve sunucuda süzme:** başvuru, kullanıcı, bildirim, galeri, denetim kaydı ve e-posta listeleri.
- **Dizinler:** liste sıralamaları ve izlenen ilişkiler için bileşik ve kısmi dizinler. Yük testinde bulunanlar `014_performance.sql` dosyasındadır.
- **Görseller:** WebP'ye çevrilir; galeride 640 piksellik küçük hâli, ayrıntıda en çok 1920 piksel. Görseller ekrana yaklaşınca yüklenir ve boyutları önceden bellidir, sayfa zıplamaz.
- **Dinamik yükleme:** her sayfa ayrı paket. Yönetim ekranları ziyaretçiye hiç inmez, oyun ancak "Tarayıcıda oyna" denince yüklenir.
- **Uzun işler istek dışında:** e-posta, oyun açma, duyuru dağıtma, hatırlatma, belge düzenleme ve veri silme arka plan işçilerindedir.
- **Sıkıştırma ve önbellek:** yanıtlar sıkıştırılır, sürüm numaralı arayüz dosyaları bir yıl saklanır.

## Sınırlar

- Yük üreticisi aynı makinede çalıştığı için sayılar gerçek kapasitenin altındadır; ağ gecikmesi ise ölçülmez.
- Etkinlik kapağı, takım logosu ve sponsor logosu hâlâ veritabanı işlemi sürerken küçültülür. Bunları az kişi yüklediği için değiştirilmedi.
- Ücretsiz barındırmada işlemci payı çok daha küçüktür. Oradaki sayılar bu tablodan düşük çıkar.
- Önbellek sunucu belleğindedir. Birden fazla sunucuda bir kişinin değişikliği diğer sunucuda en geç 10 saniyede görünür.
