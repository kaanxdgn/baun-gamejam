# Gereksinim takibi

Durumlar: **bitti** (çalışıyor ve testli), **kısmen** (eksiği yazılı), **bekliyor** (tablosu hazır, ekranı ve iş kuralı yok).

| No | Konu | Durum | Not | Aşama |
|---|---|---|---|---|
| 01 | Kullanıcı ve yetki | bitti | 7 rol ve ziyaretçi, çoklu rol, etkinlik bazlı yetki, profil, hesap açma/kapatma, şifre değiştirme/sıfırlama | 1 |
| 02 | Etkinlik ve tema | bitti | Tema düzenleyici, görseller, sayfa düzeni, görünürlük, SSS, sponsorlar | 1-5 |
| 03 | Başvuru formu | bitti | Zorunlu alanlar, transkript, dinamik sorular, fakülte/bölüm yönetimi, süre içinde güncelleme, geri çekme, sonuç takibi | 2 |
| 04 | Değerlendirme ve seçim | bitti | Filtre, GitHub özeti, bağımsız puan, özel not, kriter/ağırlık, öncelikler, asil/yedek, gerekçeli manuel karar, CSV. Portfolyo bağlantı olarak açılır | 2 |
| 05 | Kabul ve onay | bitti | Davet, son tarih, süresi dolan davet, yedek çağırma, e-posta takibi. Hesap kabulde değil başvurudan önce açılır (gerekçe: mimari.md) | 2 |
| 06 | Eğitim kampı | bitti | Takvim, çoklu eğitmen, çakışma denetimi, değişiklik e-postası, materyal, soru-cevap, değerlendirme. | 3 |
| 07 | Ücret ve hakediş | bitti | Kişi ve eğitim bazlı ücret, süre bildirimi/onayı, ödeme durumları, gerekçeli düzeltme, CSV | 3 |
| 08 | Yoklama | bitti | Elle ve yenilenen QR ile yoklama, geç/mazeretli, devam oranı, uyarı, değişiklik geçmişi | 3 |
| 09 | Yaratıcı girdiler | bitti | Türü, adedi ve son tarihi panelden ayarlanan girdiler, eksik takibi, yalnızca takıma görünür | 4 |
| 10 | Takım oluşturma | bitti | Kurala göre rastgele öneri, ön izleme, yetersiz sayı uyarısı, gerekçeli değişiklik, geçmiş | 4 |
| 11 | Game Jam süreci | bitti | Zamanlı gizli tema, sayaç, takım alanı, görev panosu, devlog, destek talebi, süre uzatma, ilerleme takibi | 4 |
| 12 | Oyun teslimi | bitti | Sürümlü teslim, yükleme ilerlemesi, jüri sürümü seçimi, kapak ve ekran görüntüleri, tarayıcıda yalıtılmış oyun | 4 |
| 13 | Jüri | bitti | Ağırlıklı kriterler, taslak/onay, geri bildirim, eşitlik kuralı, ödüller, halk oylaması, kesinleştirme | 4 |
| 14 | Duyuru ve bildirim | bitti | Role göre ve planlı duyuru, okunma durumu, düzenlenebilir e-posta metinleri, beş tür otomatik hatırlatma | 5 |
| 15 | Medya | bitti | Fotoğraf/MP4, albüm, beğeni, yorum, etiket, bildirme, moderasyon, süzgeç, canlı duvar; konum bilgisi silinir | 5 |
| 16 | Sertifika | bitti | Beş belge türü, şablon, PDF, koşula göre otomatik tanımlama, QR ile doğrulama, iptal, geçmiş | 5 |
| 17 | Sponsor ve bütçe | bitti | Sponsor, gelir/gider, kategori, eğitmen maliyeti, ekipman ve alan tahsisi, ikram, organizatör görevleri, maliyet raporu | 5 |
| 18 | Arşiv | bitti | Kilitli sayfada program, takımlar, oyunlar, sonuçlar, galeri, istatistik; oyun/takım/tema adına ve yıla göre arama | 5 |
| 19 | Panel ve istatistik | bitti | Altı rapor grubu ve yıl karşılaştırması; grafik, süzgeç, Excel, CSV, PDF | 5 |
| 20 | Yapılandırma | bitti | Yönergedeki bütün ayarlar panelden değişir | 1-5 |
| 21 | Mimari ve veritabanı | bitti | Transaction, kısıt, migrasyon, örnek veri, doğrulamalı yedekleme ve geri yükleme | 1-6 |
| 22 | Kimlik ve yetki | bitti | | 1 |
| 23 | Web/API güvenliği | kısmen | Kod ve testler bitti ([rapor](guvenlik-raporu.md)). HTTPS, site yayınlanınca doğrulanacak | 6 |
| 24 | Dosya ve kişisel veri | bitti | İçerik denetimi, kota, yetkili erişim, oyun yalıtımı, saklama süreleri, veri indirme, hesap silme | 2-6 |
| 25 | UI/UX, performans, test | bitti | Birim, entegrasyon, uçtan uca ve erişilebilirlik testleri; ölçümlü yük testi ([rapor](performans-raporu.md)) | 1-6 |
| 26 | Kabul testleri | bitti | Aşağıda | 2-5 |
| 27 | Git, belge, canlı | kısmen | Belgeler ve kurulum dosyaları hazır. Canlı adres için barındırma hesaplarının açılması gerekiyor ([adımlar](canliya-alma.md)) | 6 |

## Kritik kabul testleri

| No | Senaryo | Durum |
|---|---|---|
| 01 | Mükerrer başvuru | bitti |
| 02 | Son kontenjana eş zamanlı kabul | bitti |
| 03 | Önceki ret tanınır | bitti |
| 04 | E-posta hatasında kayıt korunur | bitti |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | bitti |
| 06 | Başkasının transkripti | bitti |
| 07 | Yetkisiz etkinlik | bitti |
| 08-09 | Süresi dolmuş QR, mükerrer yoklama | bitti |
| 10-13 | Takım dengesi, gizli tema, ayrılan üye, geç teslim | bitti |
| 14-15 | Başka jürinin puanı, hatalı ağırlık | bitti |
| 16-18 | Hakediş koruması, süre düzeltmesi, ücret gizliliği | bitti |
| 19 | Zararlı dosya | bitti |
| 20 | Yeni tema eskiyi etkilemez | bitti |
| 21 | GitHub kesintisi | bitti |
| 22 | İptal belge | bitti |
| 23-24 | HTML5 izolasyonu, eş zamanlı oy | bitti |
