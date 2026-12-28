# Gereksinim takibi

Durumlar: **bitti** (çalışıyor ve testli), **kısmen** (eksiği yazılı), **bekliyor** (tablosu hazır, ekranı ve iş kuralı yok).

| No | Konu | Durum | Not | Aşama |
|---|---|---|---|---|
| 01 | Kullanıcı ve yetki | bitti | 7 rol ve ziyaretçi, çoklu rol, etkinlik bazlı yetki, profil, hesap açma/kapatma, şifre değiştirme/sıfırlama | 1 |
| 02 | Etkinlik ve tema | kısmen | Tema düzenleyici, görseller, sayfa düzeni, görünürlük, SSS var. Sponsor yönetimi 17. maddeyle gelir | 5 |
| 03 | Başvuru formu | bitti | Zorunlu alanlar, transkript, dinamik sorular, fakülte/bölüm yönetimi, süre içinde güncelleme, geri çekme, sonuç takibi | 2 |
| 04 | Değerlendirme ve seçim | bitti | Filtre, GitHub özeti, bağımsız puan, özel not, kriter/ağırlık, öncelikler, asil/yedek, gerekçeli manuel karar, CSV. Portfolyo bağlantı olarak açılır | 2 |
| 05 | Kabul ve onay | bitti | Davet, son tarih, süresi dolan davet, yedek çağırma, e-posta takibi. Hesap kabulde değil başvurudan önce açılır (gerekçe: mimari.md) | 2 |
| 06 | Eğitim kampı | bitti | Takvim, çoklu eğitmen, çakışma denetimi, değişiklik e-postası, materyal, soru-cevap, değerlendirme. Uygulama içi bildirim 14. maddeyle gelir | 3 |
| 07 | Ücret ve hakediş | bitti | Kişi ve eğitim bazlı ücret, süre bildirimi/onayı, ödeme durumları, gerekçeli düzeltme, CSV | 3 |
| 08 | Yoklama | bitti | Elle ve yenilenen QR ile yoklama, geç/mazeretli, devam oranı, uyarı, değişiklik geçmişi | 3 |
| 09 | Yaratıcı girdiler | bitti | Türü, adedi ve son tarihi panelden ayarlanan girdiler, eksik takibi, yalnızca takıma görünür | 4 |
| 10 | Takım oluşturma | bitti | Kurala göre rastgele öneri, ön izleme, yetersiz sayı uyarısı, gerekçeli değişiklik, geçmiş | 4 |
| 11 | Game Jam süreci | bitti | Zamanlı gizli tema, sayaç, takım alanı, görev panosu, devlog, destek talebi, süre uzatma, ilerleme takibi | 4 |
| 12 | Oyun teslimi | bitti | Sürümlü teslim, yükleme ilerlemesi, jüri sürümü seçimi, kapak ve ekran görüntüleri, tarayıcıda yalıtılmış oyun | 4 |
| 13 | Jüri | bitti | Ağırlıklı kriterler, taslak/onay, geri bildirim, eşitlik kuralı, ödüller, halk oylaması, kesinleştirme | 4 |
| 14 | Duyuru ve bildirim | bekliyor | E-posta kuyruğu hazır | 5 |
| 15 | Medya | bekliyor | | 5 |
| 16 | Sertifika | bekliyor | | 5 |
| 17 | Sponsor ve bütçe | bekliyor | | 5 |
| 18 | Arşiv | kısmen | Kilitli kalıcı sayfa, oyunlar, sonuçlar ve ödüller var; medya ve arama yok | 5 |
| 19 | Panel ve istatistik | bekliyor | | 5 |
| 20 | Yapılandırma | kısmen | Kontenjan, tarih, tema, form, kriter, öncelik, yedek sayısı, yanıt süresi, ücret, devam eşiği, takım kuralı, yaratıcı girdi, jüri, oylama ve ödül panelden ayarlanıyor; kalanı modülüyle gelir | 5 |
| 21 | Mimari ve veritabanı | kısmen | Yedekleme/geri yükleme yok | 6 |
| 22 | Kimlik ve yetki | bitti | | 1 |
| 23 | Web/API güvenliği | kısmen | Yeni modüllerle yeniden sınanacak; HTTPS canlıda doğrulanacak | 6 |
| 24 | Dosya ve kişisel veri | kısmen | İçerik denetimi, kota, yetkili erişim, üst veri silme var. Oyun dosyaları denetleniyor. Veri saklama/silme politikası yok | 6 |
| 25 | UI/UX, performans, test | kısmen | Performans testi yok | 6 |
| 26 | Kabul testleri | kısmen | Aşağıda | 2-5 |
| 27 | Git, belge, canlı | kısmen | API belgesi, tehdit analizi, yedekleme belgesi ve canlı kurulum yok | 6 |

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
| 22 | İptal belge | bekliyor |
| 23-24 | HTML5 izolasyonu, eş zamanlı oy | bitti |
