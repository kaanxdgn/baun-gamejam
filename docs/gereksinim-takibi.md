# Gereksinim takibi

Durumlar: **bitti** (çalışıyor ve testli), **kısmen** (eksiği yazılı), **bekliyor** (tablosu hazır, ekranı ve iş kuralı yok).

| No | Konu | Durum | Not | Aşama |
|---|---|---|---|---|
| 01 | Kullanıcı ve yetki | bitti | 7 rol ve ziyaretçi, çoklu rol, etkinlik bazlı yetki, profil, hesap açma/kapatma, şifre değiştirme/sıfırlama | 1 |
| 02 | Etkinlik ve tema | kısmen | Oluşturma, durumlar, kopyalama, tarihler, geri sayım, ön izleme var. Tema düzenleyici, görsel yükleme, görünürlük ayarları, SSS ve sponsor yönetimi yok | 2 |
| 03 | Başvuru formu | bekliyor | Üniversite e-postası doğrulaması hazır | 2 |
| 04 | Değerlendirme ve seçim | bekliyor | | 2 |
| 05 | Kabul ve onay | bekliyor | Etkinleştirme bağlantısı ve e-posta kuyruğu hazır | 2 |
| 06 | Eğitim kampı | bekliyor | | 3 |
| 07 | Ücret ve hakediş | bekliyor | | 3 |
| 08 | Yoklama | bekliyor | | 3 |
| 09 | Yaratıcı girdiler | bekliyor | | 4 |
| 10 | Takım oluşturma | bekliyor | | 4 |
| 11 | Game Jam süreci | bekliyor | | 4 |
| 12 | Oyun teslimi | bekliyor | | 4 |
| 13 | Jüri | bekliyor | | 4 |
| 14 | Duyuru ve bildirim | bekliyor | E-posta kuyruğu hazır | 5 |
| 15 | Medya | bekliyor | | 5 |
| 16 | Sertifika | bekliyor | | 5 |
| 17 | Sponsor ve bütçe | bekliyor | | 5 |
| 18 | Arşiv | kısmen | Kilitli kalıcı sayfa var; oyun, sonuç, medya, arama yok | 5 |
| 19 | Panel ve istatistik | bekliyor | | 5 |
| 20 | Yapılandırma | kısmen | Kontenjan, tarih ve e-posta uzantısı panelden ayarlanıyor; kalanı modülüyle gelir | 2-5 |
| 21 | Mimari ve veritabanı | kısmen | Yedekleme/geri yükleme yok | 6 |
| 22 | Kimlik ve yetki | bitti | | 1 |
| 23 | Web/API güvenliği | kısmen | Yeni modüllerle yeniden sınanacak; HTTPS canlıda doğrulanacak | 6 |
| 24 | Dosya ve kişisel veri | bekliyor | Dosya yükleme henüz yok | 2 |
| 25 | UI/UX, performans, test | kısmen | Performans testi yok | 6 |
| 26 | Kabul testleri | kısmen | Aşağıda | 2-5 |
| 27 | Git, belge, canlı | kısmen | API belgesi, tehdit analizi, yedekleme belgesi ve canlı kurulum yok | 6 |

## Kritik kabul testleri

| No | Senaryo | Durum |
|---|---|---|
| 01 | Mükerrer başvuru | bekliyor |
| 02 | Son kontenjana eş zamanlı kabul | bekliyor |
| 03 | Önceki ret tanınır | bekliyor |
| 04 | E-posta hatasında kayıt korunur | kısmen: kuyruk testli, kabul akışı bekliyor |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | bitti |
| 06 | Başkasının transkripti | bekliyor |
| 07 | Yetkisiz etkinlik | bitti |
| 08-09 | Süresi dolmuş QR, mükerrer yoklama | bekliyor |
| 10-13 | Takım dengesi, gizli tema, ayrılan üye, geç teslim | bekliyor |
| 14-15 | Başka jürinin puanı, hatalı ağırlık | bekliyor |
| 16-18 | Hakediş koruması, süre düzeltmesi, ücret gizliliği | bekliyor |
| 19 | Zararlı dosya | bekliyor |
| 20 | Yeni tema eskiyi etkilemez | bitti |
| 21 | GitHub kesintisi | bekliyor |
| 22-24 | İptal belge, HTML5 izolasyonu, eş zamanlı oy | bekliyor |
