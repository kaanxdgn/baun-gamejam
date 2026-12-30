# Sürüm notları

## 1.4.0 (30 Aralık 2026)

- Ara ekranların, etkinlik, galeri ve oyun sayfalarının arkasında düşen renkli bloklar; altta "Arka planı durdur" düğmesi
- Ana sayfada "Aşağı kaydır" düğmesi
- Eğitmenler için Panelim'de "Eğitmen panelin" bölümü: verdiği eğitimler, destek talepleri, hakediş
- Sunucuda otomatik yayın: `main` dalına gönderilen sürüm testlerden geçince kendiliğinden siteye alınır

Yükseltme: komut gerekmez.

## 1.3.0 (30 Aralık 2026)

Projenin her bölümü baştan denendi, bulunan hatalar testleriyle birlikte düzeltildi.

- E-posta: eski sunucu açık kalınca açıklama ve çözüm komutu, "Yeniden gönder", gönderilemeyenler süzgeci ve Türkçe hata nedenleri
- Yetki ve güvenlik: iki yöneticinin birbirini kapatması, kendi başvurusunu onaylama, sınırsız şifre denemesi, betikli PDF ve sahte ZIP engellendi
- Para ve hakediş: "1.250" yazılan tutar doğru okunuyor, boş süre sıfır sayılmıyor
- Başvuru, takım ve jüri: öğrenci onayı ve yedek çağırma kuralları, teslim süresi sınırları, eşitlik ve ödül hesabı
- Yedek: çalışan sitede alınan yedek geri yüklenebiliyor; betikler hata olunca siteyi kapalı bırakmıyor
- Hız: seçim sıralaması, toplu teslim ve fotoğraf yükleme
- Görünüm: ara ekranlara bölüme özel renkler ve hareketli blok sahneleri, telefonda ekran düzeltmeleri
- Örnek veri: sekiz ayrı oynanabilir oyun, yeni kapaklar ve galeri. Var olan kurulumda `npm run ornekler` ile yenilenir
- Belge: savunma hazırlığı notları

Yükseltme: `npm install`, `npm run ornekler`. Veritabanı şeması değişmedi.

## 1.2.0 (29 Aralık 2026)

- VPS'te yayın: tek komutla kurulum (Docker, PostgreSQL, otomatik HTTPS, güvenlik duvarı), yedek alıp gerekirse eski sürüme dönen güncelleme, her gece yedek, yedekten dönme
- Sunucu kurulumu GitHub'daki otomatik testlere eklendi
- `npm run eposta`: Gmail ile gönderimi sorar, dener ve ayarlar. E-posta ayarlı değilken sunucu açılışta uyarır

## 1.1.0 (29 Aralık 2026)

- Yeni görünüm: kaydırdıkça kartuşu takılan, parçalarına ayrılan ve kameranın ekranının içine girdiği 3B el konsolu, klavye ve dokunmayla oynanabilen blok oyunu, etkinlik kartuşları, yeni açık ve koyu renkler, piksel yazı tipi
- Sunucu, veritabanı, yetkiler ve diğer ekranların işleyişi değişmedi

## 1.0.0 (28 Aralık 2026)

- Güvenlik testleri: etkinlikler arası erişim taraması, enjeksiyon, toplu atama, üretim başlıkları
- Yük testi ve bulunan yavaşlıkların düzeltilmesi, ziyaretçi sayfalarında önbellek
- Veri saklama süreleri, veri indirme, hesap silme, gizlilik sayfası
- Yedekleme ve doğrulamalı geri yükleme komutları
- Dosyaları veritabanında saklama seçeneği, Render kurulum dosyası, otomatik testler
- API belgesi, tehdit analizi, güvenlik, performans ve test raporları

Yükseltme: `npm install`, `npm run db:migrate`. `.env` dosyasına yeni satır eklemek zorunlu değildir.

## 0.5.0

Duyuru ve bildirim, medya paylaşımı, sertifikalar, sponsor ve bütçe, arşiv, raporlar

## 0.4.0

Yaratıcı girdiler, takım kurma, Game Jam alanı, oyun teslimi, jüri, halk oylaması

## 0.3.0

Eğitim takvimi, materyal ve soru-cevap, hakediş, QR ile yoklama

## 0.2.0

Başvuru formu, transkript, değerlendirme, seçim, davet ve katılım onayı, tema düzenleyici

## 0.1.0

Hesaplar, oturumlar, roller, etkinlik yönetimi, veritabanı şeması
