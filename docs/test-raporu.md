# Test raporu

`npm test` ve `npm run test:e2e` çıktılarından `npm run docs:tests` ile üretilir. Tarih: 29 Aralık 2026 18:53. Kod sürümü: 0141075.

| Takım | Toplam | Geçti | Kaldı | Atlandı | Süre |
|---|---|---|---|---|---|
| Birim ve entegrasyon (gerçek PostgreSQL, gerçek HTTP istekleri) | 117 | 117 | 0 | 0 | 25 sn |
| Uçtan uca (Chrome, masaüstü ve mobil) | 19 | 19 | 0 | 0 | 145 sn |

Uçtan uca testler gezdikleri ekranlarda WCAG 2.1 A ve AA kurallarını da axe ile denetler.

## Kritik kabul testleri

| No | Beklenen davranış | Doğrulayan test | Sonuç |
|---|---|---|---|
| 01 | Mükerrer başvuru engellenir | KT-01 mükerrer başvuru engellenir (aynı kişi, aynı numara, eş zamanlı istek) | geçti |
| 02 | Son kontenjan için iki eş zamanlı kabul kotayı aşmaz | KT-02 son kontenjan için iki eş zamanlı kabul kotayı aşmaz | geçti |
| 03 | Önceki ret tanınır | KT-03 önceki yılda reddedilen aday tanınır ve öncelik puanı alır | geçti |
| 04 | E-posta hatasında kabul kaydı korunur ve tekrar gönderilir | KT-04 e-posta hatasında kabul kaydı korunur ve yeniden gönderilir | geçti |
| 05 | Geçici kimlik bilgisi yeniden kullanılamaz | aynı bağlantı eş zamanlı iki istekte yalnızca bir kez kullanılır | geçti |
| 06 | Başkasının transkriptine erişim engellenir | KT-06 başkasının transkriptine erişilemez | geçti |
| 07 | Yetkisiz etkinliğe erişim engellenir | BOLA taraması: B etkinliğinin bütün rolleri, A etkinliğinin gerçek kayıtlarına B adresinden ulaşamaz | geçti |
| 08 | Süresi dolmuş QR reddedilir | KT-08 süresi dolmuş QR reddedilir | geçti |
| 09 | Mükerrer yoklama reddedilir | KT-09 mükerrer yoklama reddedilir, eş zamanlı istekte de | geçti |
| 10 | Yetersiz tasarımcıda tutarsız takım üretilmez | KT-10 yetersiz tasarımcıda hiçbir takım oluşmaz; yeterliyse tek seferde uygulanır | geçti |
| 11 | Yarışma teması erken okunamaz | KT-11 yarışma teması erken okunamaz | geçti |
| 12 | Ayrılan üyenin yetkileri güncellenir | KT-12 ayrılan veya taşınan üyenin yetkisi hemen düşer | geçti |
| 13 | Süre sonrası teslim engellenir | KT-13 süre sonrası teslim engellenir; takıma özel uzatma yalnızca o takımı açar | geçti |
| 14 | Başka jürinin puanı değiştirilemez | KT-14 başka jürinin puanı değiştirilemez, onaylanan değerlendirme kilitlenir | geçti |
| 15 | Hatalı ağırlıklar reddedilir | KT-15 hatalı jüri ağırlıkları reddedilir, puanlama başlayınca kriterler kilitlenir | geçti |
| 16 | Onaylı hakediş korunur | KT-16 ücret değişince onaylı hakediş korunur | geçti |
| 17 | Süre düzeltmesi denetlenir | KT-17 süre düzeltmesi gerekçeyle yapılır ve denetim kaydı bırakır | geçti |
| 18 | Başka kişinin ücreti okunamaz | KT-18 başka kişinin ücreti okunamaz ve değiştirilemez | geçti |
| 19 | Zararlı veya izinsiz dosya reddedilir | KT-19 zararlı veya izinsiz dosya reddedilir | geçti |
| 20 | Yeni görsel tema eskiyi etkilemez | KT-20 kopyalanan etkinliğin görseli değişince eski etkinliğin görseli kalır | geçti |
| 21 | GitHub kesintisinde sistem çalışır | KT-21 GitHub kesintisinde sistem çalışır; adayın adresine istek gitmez | geçti |
| 22 | İptal belge geçersizdir | KT-22 belgeler koşula göre bir kez düzenlenir, iptal edilen belge geçersizdir | geçti |
| 23 | HTML5 oyun izoledir | KT-23 HTML5 oyunu yalıtılmıştır: imzalı adres, kum havuzu ve kısıtlı kaynaklar | geçti |
| 24 | Eş zamanlı oylar tutarlı kalır | KT-24 eş zamanlı oylar tutarlı kalır; mükerrer ve kural dışı oy sayılmaz | geçti |

## Nasıl tekrarlanır?

1. `docker compose up -d`
2. `npm install`
3. `npm test` (`TEST_DATABASE_URL` veritabanını siler ve yeniden kurar)
4. `npx playwright install chromium`, sonra `npm run test:e2e`
5. `npm run docs:tests`

## Birim ve entegrasyon testleri

### test

- her uç noktanın bir erişim kuralı vardır (geçti, 0.13 sn)
- uygulamadaki bütün uç noktalar listede yer alır (geçti, 0.00 sn)
- kuralı olmayan uç nokta kapalıdır (geçti, 0.00 sn)
- yetki matrisi gerçek isteklerle doğrulanır (geçti, 5.80 sn)
- var olmayan etkinlik ile yetkisiz etkinlik aynı yanıtı verir (geçti, 0.02 sn)
- hesap kapatılınca açık oturum hemen düşer; işlem gerekçesiyle kaydedilir (geçti, 0.28 sn)
- yönetici kendini kapatamaz veya yetkisini kaldıramaz (geçti, 0.02 sn)
- kullanıcı listesi sunucuda süzülür ve sayfalanır; arama metni SQL olarak çalışmaz (geçti, 0.10 sn)
- üniversite e-posta uzantısı panelden değiştirilebilir (geçti, 0.03 sn)
- denetim kaydı veritabanında değiştirilemez ve silinemez (geçti, 0.00 sn)
- bozuk istekler iç ayrıntı sızdırmaz, güvenlik başlıkları gelir (geçti, 0.02 sn)
- genel istek sınırı uygulanır (geçti, 0.11 sn)
- üretimde HTTPS ve SMTP ayarı olmadan açılmaz (geçti, 0.00 sn)
- istek sınırı kişi başınadır: aynı IP’deki iki kişi birbirini engellemez (geçti, 0.12 sn)
- KT-01 mükerrer başvuru engellenir (aynı kişi, aynı numara, eş zamanlı istek) (geçti, 0.31 sn)
- KT-02 son kontenjan için iki eş zamanlı kabul kotayı aşmaz (geçti, 0.47 sn)
- KT-03 önceki yılda reddedilen aday tanınır ve öncelik puanı alır (geçti, 0.18 sn)
- KT-04 e-posta hatasında kabul kaydı korunur ve yeniden gönderilir (geçti, 0.18 sn)
- KT-06 başkasının transkriptine erişilemez (geçti, 0.12 sn)
- KT-19 zararlı veya izinsiz dosya reddedilir (geçti, 0.30 sn)
- KT-21 GitHub kesintisinde sistem çalışır; adayın adresine istek gitmez (geçti, 0.21 sn)
- başvuru kuralları: süre, taslak, üniversite e-postası, bölüm ve dinamik alanlar (geçti, 0.13 sn)
- süre içinde güncelleme: yeni transkript eskisini siler ve öğrenci onayını düşürür; süre bitince kapanır (geçti, 0.05 sn)
- organizatör puanları bağımsızdır, özel not yazana özeldir (geçti, 0.09 sn)
- hatalı ağırlıklar reddedilir (geçti, 0.05 sn)
- puan sırasına göre asil ve yedek seçilir; liste değiştiyse uygulanmaz (geçti, 0.24 sn)
- süresi dolan davet kapanır, onaylanamaz ve yerine yedek çağrılır (geçti, 0.08 sn)
- manuel karar gerekçe ve öğrenci onayı ister; kabul geri alınınca katılımcı yetkisi düşer (geçti, 0.08 sn)
- aday geri çekilirken verilen karar tutarsız kayıt bırakmaz (geçti, 0.18 sn)
- CSV: formül etkisizleştirilir, aktarım etkinlikle sınırlıdır (geçti, 0.04 sn)
- KT-20 kopyalanan etkinliğin görseli değişince eski etkinliğin görseli kalır (geçti, 0.13 sn)
- görünürlük kapalıysa bilgi yanıtta hiç yer almaz; okunmayan tema reddedilir (geçti, 0.05 sn)
- kayıt yalnızca üniversite e-postasıyla yapılır (geçti, 0.21 sn)
- kayıt, etkinleştirme ve ilk giriş; bağlantı ikinci kez çalışmaz (geçti, 0.30 sn)
- aynı bağlantı eş zamanlı iki istekte yalnızca bir kez kullanılır (geçti, 0.09 sn)
- süresi dolmuş bağlantı reddedilir (geçti, 0.04 sn)
- şifre sıfırlama bütün eski oturumları kapatır (geçti, 0.05 sn)
- hesabın var olup olmadığı yanıtlardan anlaşılmaz (geçti, 0.07 sn)
- beş yanlış denemeden sonra doğru şifre de kabul edilmez (geçti, 0.14 sn)
- eş zamanlı denemeler giriş sınırını aşamaz (geçti, 0.16 sn)
- CSRF anahtarı olmayan veya başka siteden gelen istek reddedilir (geçti, 0.03 sn)
- zorunlu şifre değişikliği yapılmadan başka işlem yapılamaz (geçti, 0.05 sn)
- zayıf şifreler reddedilir (geçti, 0.05 sn)
- başkasının oturumu kapatılamaz (geçti, 0.03 sn)
- profil adresleri yalnızca http(s) olabilir (geçti, 0.02 sn)
- SMTP kapalıyken kayıt korunur, e-posta sonra yeniden gönderilir (geçti, 0.05 sn)
- yedek boş veritabanına geri yüklenir; satırlar, dosyalar ve kilitler aynen gelir; dolu veya bozuk hedef reddedilir (geçti, 1.12 sn)
- slug Türkçe harfleri dönüştürür (geçti, 0.14 sn)
- aynı yıl aynı adla iki etkinlik farklı adres alır (geçti, 0.11 sn)
- eksik etkinlik yayınlanamaz, tamamlanınca yayınlanır ve herkese görünür (geçti, 0.12 sn)
- tarih sırası yanlışsa alan bazında hata döner (geçti, 0.02 sn)
- eş zamanlı düzenlemede ikinci kayıt birincisini ezmez (geçti, 0.04 sn)
- kopyalanan etkinliğin teması eskisinden bağımsızdır (geçti, 0.03 sn)
- arşiv: bitmeyen arşivlenemez, arşivlenen API ve veritabanı düzeyinde kilitlidir (geçti, 0.08 sn)
- organizatör eğitmen atar, organizatör atayamaz; mükerrer rol engellenir (geçti, 0.05 sn)
- başka etkinliğin rol kaydı bu etkinlik üzerinden silinemez (geçti, 0.02 sn)
- yayındaki etkinliğin iki organizatörü aynı anda çıkarılırsa biri kalır (geçti, 0.05 sn)
- KT-10 yetersiz tasarımcıda hiçbir takım oluşmaz; yeterliyse tek seferde uygulanır (geçti, 0.45 sn)
- yaratıcı girdi: denetlenir, başkalarından gizlidir, takım kurulunca yalnızca takım görür (geçti, 0.15 sn)
- KT-11 yarışma teması erken okunamaz (geçti, 0.20 sn)
- KT-12 ayrılan veya taşınan üyenin yetkisi hemen düşer (geçti, 0.15 sn)
- takım alanı: başka takım okuyamaz ve yazamaz, görev yalnızca üyeye verilir (geçti, 0.14 sn)
- KT-13 süre sonrası teslim engellenir; takıma özel uzatma yalnızca o takımı açar (geçti, 0.23 sn)
- eş zamanlı teslimler ayrı sürüm numarası alır; kesinleştirilen sürüm jüriye gider (geçti, 0.13 sn)
- KT-14 başka jürinin puanı değiştirilemez, onaylanan değerlendirme kilitlenir (geçti, 0.19 sn)
- KT-15 hatalı jüri ağırlıkları reddedilir, puanlama başlayınca kriterler kilitlenir (geçti, 0.10 sn)
- sonuçlar: eksik değerlendirme uyarısı, hesaplama, ödüller ve planlanan zamanda açıklama (geçti, 0.37 sn)
- KT-23 HTML5 oyunu yalıtılmıştır: imzalı adres, kum havuzu ve kısıtlı kaynaklar (geçti, 0.19 sn)
- zararlı oyun paketleri reddedilir ve dışarıya dosya yazamaz (geçti, 0.16 sn)
- KT-24 eş zamanlı oylar tutarlı kalır; mükerrer ve kural dışı oy sayılmaz (geçti, 0.42 sn)
- Gmail ayarı: uygulama şifresi denetlenir, .env dosyasında yalnızca iki satır değişir (geçti, 0.00 sn)
- SMTP ayarlıyken e-posta gerçekten sunucuya gider, örnek adreslere gitmez (geçti, 0.03 sn)
- saklama süresi dolan transkript diskten silinir, başvurunun kişisel alanları arşivde bile temizlenir (geçti, 0.36 sn)
- kişi verisini indirir ve şifresiyle hesabını siler; izi kalmaz (geçti, 0.27 sn)
- organizatör, yönetici ve hakedişi olan kişi hesabını kendi silemez (geçti, 0.11 sn)
- STORAGE=database: disk sıfırlansa da transkript, görsel ve tarayıcı oyunu geri gelir (geçti, 0.22 sn)
- ziyaretçi önbelleği: girişli yanıt saklanmaz, yazma isteği önbelleği boşaltır, değişmeyen yanıt 304 döner (geçti, 0.18 sn)
- BOLA taraması: B etkinliğinin bütün rolleri, A etkinliğinin gerçek kayıtlarına B adresinden ulaşamaz (geçti, 0.82 sn)
- SQL enjeksiyonu ve bozuk girdi: sorgu parametreleri ve adresler 500 üretmez, veri sızdırmaz (geçti, 0.56 sn)
- fazladan gönderilen alanlar yetki kazandırmaz (toplu atama) (geçti, 0.02 sn)
- betik içeren metin JSON olarak ve değişmeden döner; tarayıcı onu sayfa sanamaz (geçti, 0.08 sn)
- üretimde çerez __Host- önekli, Secure, HttpOnly ve SameSite; HSTS ve CSP açık (geçti, 0.11 sn)
- duyuru yalnızca hedef role, zamanı gelince ve bir kez dağıtılır (geçti, 0.45 sn)
- herkese açık duyuru etkinlik sayfasında görünür (geçti, 0.10 sn)
- hatırlatmalar zamanında ve bir kez gider, 0 kapatır (geçti, 0.84 sn)
- oyun teslimi ve jüri hatırlatmaları eksik olana gider (geçti, 0.40 sn)
- e-posta şablonu etkinliğe özel değişir, geçersiz alan reddedilir (geçti, 0.14 sn)
- paylaşımın dosyası da görünürlük kuralına uyar (geçti, 0.37 sn)
- videodaki konum bilgisi silinir, aralık isteği çalışır, sahte dosya reddedilir (geçti, 0.08 sn)
- beğeni tekildir, yorum ve etiket yalnızca üyelere açıktır (geçti, 0.25 sn)
- bildirilen paylaşım gizlenince herkes için kapanır (geçti, 0.21 sn)
- herkese açık paylaşım organizatörle sınırlanabilir (geçti, 0.10 sn)
- KT-22 belgeler koşula göre bir kez düzenlenir, iptal edilen belge geçersizdir (geçti, 0.41 sn)
- eş zamanlı toplu düzenleme çift belge üretmez; sonuçlar kesinleşmeden düzenlenmez (geçti, 0.16 sn)
- bütçe eğitmen maliyetini içerir, sponsor tutarı dışarı sızmaz (geçti, 0.15 sn)
- ekipman aynı anda tek yerde olur, takım kendi alanını görür (geçti, 0.16 sn)
- arşiv oyuna ve temaya göre aranır, kişisel veri içermez, sonradan değişmez (geçti, 0.10 sn)
- raporlar üç biçimde çıkar, formül hücresi çalışmaz, yıllar yetkiyle sınırlıdır (geçti, 0.53 sn)
- 16 programcı ve 8 tasarımcı: her takımda 2 + 1, kimse açıkta veya iki takımda değil (geçti, 0.01 sn)
- yetersiz tasarımcı veya programcı: eksik takım üretilmez, nedeni söylenir (geçti, 0.00 sn)
- fazla kişiler dağıtılır, takım büyüklüğü en fazla 1 fark eder (geçti, 0.00 sn)
- aynı tohum aynı sonucu, farklı tohum farklı sonucu verir; giriş sırası etkilemez (geçti, 0.00 sn)
- dağıtım yansızdır: ilk kişi her takıma benzer sıklıkta düşer (geçti, 0.06 sn)
- eşitlikte ağırlığı yüksek kriter belirler, o da eşitse sıra paylaşılır (geçti, 0.00 sn)
- program: çakışan görevli reddedilir, eş zamanlı istekte de (geçti, 0.31 sn)
- program değişikliği katılımcılara ve eğitmene bildirilir (geçti, 0.19 sn)
- materyal: yalnızca atanmış eğitmen ekler, dosya türü denetlenir, etkinlik dışından indirilemez (geçti, 0.24 sn)
- soru, cevap ve değerlendirme (geçti, 0.12 sn)
- KT-08 süresi dolmuş QR reddedilir (geçti, 0.10 sn)
- KT-09 mükerrer yoklama reddedilir, eş zamanlı istekte de (geçti, 0.10 sn)
- geç katılım, elle kayıt, gerekçeli değişiklik ve geçmişi (geçti, 0.10 sn)
- oturum kapanınca gelmeyen yok yazılır, sınırın altı bir kez uyarılır; oran ayara göre hesaplanır (geçti, 0.18 sn)
- KT-16 ücret değişince onaylı hakediş korunur (geçti, 0.11 sn)
- KT-17 süre düzeltmesi gerekçeyle yapılır ve denetim kaydı bırakır (geçti, 0.08 sn)
- KT-18 başka kişinin ücreti okunamaz ve değiştirilemez (geçti, 0.12 sn)
- hakediş akışı: bildirim, onay, ödeme; kişi kendi hakedişini onaylayamaz (geçti, 0.09 sn)
- eğitime özel ücret genel ücretin önüne geçer; toplamlar kuruşu kuruşuna tutar (geçti, 0.07 sn)

## Uçtan uca testler

### applications

- öğrenci başvurur, organizatör puanlayıp kabul eder, öğrenci katılımını onaylar (geçti, 10.35 sn)
- organizatör tema, form ve kriterleri panelden değiştirir (geçti, 3.67 sn)

### camp

- eğitmen QR yoklama açar, öğrenci girişten sonra yoklamaya işlenir, materyal ve soru paylaşılır (geçti, 9.02 sn)
- organizatör süreyi onaylar, öder ve düzeltir; eğitmen yalnızca kendininkini görür (geçti, 3.87 sn)

### jam

- takım kurulur, oyun teslim edilir ve tarayıcı oyunu siteye erişemez (geçti, 8.97 sn)
- jüri değerlendirir, onaylayınca kilitlenir; ziyaretçi oyunu oynar, üye oy verir (geçti, 16.18 sn)
- organizatör eksik değerlendirmeyle hesaplar, ödülleri görür (geçti, 1.53 sn)

### main

- ziyaretçi etkinlikleri ve arşivi görür, taslağı göremez (geçti, 11.84 sn)
- ana sayfa kaydırdıkça bölümler değişir; hareket istemeyene düz liste gösterilir (geçti, 24.53 sn)
- öğrenci hesap açar, e-postadan etkinleştirir, çıkıp yeniden girer (geçti, 2.94 sn)
- yönetici etkinliği kopyalar, organizatör atar, tamamlayıp yayınlar (geçti, 2.08 sn)
- organizatör yalnızca kendi etkinliğini yönetir (geçti, 0.64 sn)
- yönetim ekranları ve koyu tema erişilebilirlik kurallarına uyar (geçti, 1.92 sn)

### privacy

- gizlilik sayfası, saklama süreleri, veri indirme ve hesap silme çalışır (geçti, 10.63 sn)

### social

- duyuru bildirim olarak ulaşır; paylaşım, beğeni, yorum, bildirme ve gizleme çalışır (geçti, 16.36 sn)
- belge doğrulanır, iptal edilince geçersiz olur (geçti, 3.33 sn)
- sponsor ve bütçe kaydedilir, etkinlik sayfasına ve rapora yansır (geçti, 4.83 sn)
- arşiv aranır ve kalıcı sayfa bütün kaydı gösterir (geçti, 1.86 sn)

### mobile

- mobilde hiçbir sayfa yana taşmaz ve menü klavyeyle açılır (geçti, 10.39 sn)
