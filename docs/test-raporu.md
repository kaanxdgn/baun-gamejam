# Test raporu

`npm test` ve `npm run test:e2e` çıktılarından `npm run docs:tests` ile üretilir. Tarih: 30 Aralık 2026 14:18. Kod sürümü: 2659ec5.

| Takım | Toplam | Geçti | Kaldı | Atlandı | Süre |
|---|---|---|---|---|---|
| Birim ve entegrasyon (gerçek PostgreSQL, gerçek HTTP istekleri) | 233 | 233 | 0 | 0 | 72 sn |
| Uçtan uca (Chrome, masaüstü ve mobil) | 42 | 42 | 0 | 0 | 319 sn |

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

- her uç noktanın bir erişim kuralı vardır (geçti, 0.08 sn)
- uygulamadaki bütün uç noktalar listede yer alır (geçti, 0.00 sn)
- kuralı olmayan uç nokta kapalıdır (geçti, 0.00 sn)
- yetki matrisi gerçek isteklerle doğrulanır (geçti, 4.34 sn)
- var olmayan etkinlik ile yetkisiz etkinlik aynı yanıtı verir (geçti, 0.01 sn)
- iki yönetici birbirini aynı anda kapatır veya yetkisini alırsa en az biri kalır (geçti, 0.40 sn)
- değişiklik yaratmayan yönetici işlemi denetim kaydına yazılmaz (geçti, 0.02 sn)
- yetki geri alınınca açık oturum bir sonraki istekte yetkisiz kalır (geçti, 0.05 sn)
- rol atama: organizatör yalnızca izinli rolleri, yalnızca kendi etkinliğinde verir (geçti, 0.05 sn)
- yayındaki etkinlik, hesabı kapalı organizatörle baş başa bırakılamaz (geçti, 0.03 sn)
- hesabı kapatılan kişi giremez, şifre sıfırlayamaz; açılınca eski oturumu geri gelmez (geçti, 0.48 sn)
- oturum: hareketsiz ve süresi dolan oturum kapanır, listede de görünmez (geçti, 0.03 sn)
- şifre değişince diğer cihazların oturumu kapanır; yanlış mevcut şifre sınırsız denenemez (geçti, 0.17 sn)
- kilit: mesajda söylendiği gibi şifre sıfırlamak kilidi açar (geçti, 0.33 sn)
- profil isteğindeki yabancı alanlar rolü, durumu veya e-postayı değiştirmez (geçti, 0.01 sn)
- organizatör kendi başvurusunun öğrenci durumunu onaylayamaz ve sonucuna karar veremez (geçti, 0.07 sn)
- eğitmenlik de yapan organizatör kendi ücret tarifesini belirleyemez ve silemez (geçti, 0.03 sn)
- hesap kapatılınca açık oturum hemen düşer; işlem gerekçesiyle kaydedilir (geçti, 0.21 sn)
- yönetici kendini kapatamaz veya yetkisini kaldıramaz (geçti, 0.01 sn)
- kullanıcı listesi sunucuda süzülür ve sayfalanır; arama metni SQL olarak çalışmaz (geçti, 0.07 sn)
- üniversite e-posta uzantısı panelden değiştirilebilir (geçti, 0.02 sn)
- denetim kaydı veritabanında değiştirilemez ve silinemez (geçti, 0.00 sn)
- bozuk istekler iç ayrıntı sızdırmaz, güvenlik başlıkları gelir (geçti, 0.01 sn)
- genel istek sınırı uygulanır (geçti, 0.07 sn)
- üretimde HTTPS ve SMTP ayarı olmadan açılmaz (geçti, 0.00 sn)
- istek sınırı kişi başınadır: aynı IP’deki iki kişi birbirini engellemez (geçti, 0.08 sn)
- KT-01 mükerrer başvuru engellenir (aynı kişi, aynı numara, eş zamanlı istek) (geçti, 0.25 sn)
- KT-02 son kontenjan için iki eş zamanlı kabul kotayı aşmaz (geçti, 0.28 sn)
- KT-03 önceki yılda reddedilen aday tanınır ve öncelik puanı alır (geçti, 0.09 sn)
- KT-04 e-posta hatasında kabul kaydı korunur ve yeniden gönderilir (geçti, 0.10 sn)
- KT-06 başkasının transkriptine erişilemez (geçti, 0.07 sn)
- KT-19 zararlı veya izinsiz dosya reddedilir (geçti, 0.23 sn)
- KT-21 GitHub kesintisinde sistem çalışır; adayın adresine istek gitmez (geçti, 0.10 sn)
- başvuru kuralları: süre, taslak, üniversite e-postası, bölüm ve dinamik alanlar (geçti, 0.08 sn)
- süre içinde güncelleme: yeni transkript eskisini siler ve öğrenci onayını düşürür; süre bitince kapanır (geçti, 0.04 sn)
- organizatör puanları bağımsızdır, özel not yazana özeldir (geçti, 0.06 sn)
- hatalı ağırlıklar reddedilir (geçti, 0.01 sn)
- puan sırasına göre asil ve yedek seçilir; liste değiştiyse uygulanmaz (geçti, 0.15 sn)
- süresi dolan davet kapanır, onaylanamaz ve yerine yedek çağrılır (geçti, 0.06 sn)
- manuel karar gerekçe ve öğrenci onayı ister; kabul geri alınınca katılımcı yetkisi düşer (geçti, 0.07 sn)
- aday geri çekilirken verilen karar tutarsız kayıt bırakmaz (geçti, 0.14 sn)
- CSV: formül etkisizleştirilir, aktarım etkinlikle sınırlıdır (geçti, 0.02 sn)
- KT-20 kopyalanan etkinliğin görseli değişince eski etkinliğin görseli kalır (geçti, 0.09 sn)
- görünürlük kapalıysa bilgi yanıtta hiç yer almaz; okunmayan tema reddedilir (geçti, 0.03 sn)
- bozuk istek sunucu hatası (500) üretmez: NUL karakteri, bilinmeyen karakter seti ve sıkıştırma (geçti, 0.15 sn)
- kayıt formundaki ad, e-postaya satır veya bağlantı taşıyamaz (geçti, 0.01 sn)
- açık oturumda mevcut şifre sınırsız denenemez; asıl sahibin girişi kilitlenmez (geçti, 0.19 sn)
- şifre sıfırlama isteği, hesap olsa da olmasa da en az aynı süreyi bekler (geçti, 0.41 sn)
- görsel ve paylaşım uçları dosya dışındaki dev form alanlarını belleğe almaz (geçti, 0.06 sn)
- PDF denetimi: sahte &quot;stream&quot;, sıkıştırılmamış veya adı gizlenmiş nesne akışı betiği saklayamaz (geçti, 0.05 sn)
- ZIP denetimi: dosya sayısı az yazılarak veya ad sonuna nokta konarak betik saklanamaz (geçti, 0.00 sn)
- INDEX.HTML adıyla yüklenen oyun index.html olarak açılır; her oynamada ZIP yeniden açılmaz (geçti, 0.01 sn)
- site sayfaları kamera, mikrofon ve konum iznini kapatır (geçti, 0.00 sn)
- kayıt yalnızca üniversite e-postasıyla yapılır (geçti, 0.15 sn)
- kayıt, etkinleştirme ve ilk giriş; bağlantı ikinci kez çalışmaz (geçti, 0.16 sn)
- aynı bağlantı eş zamanlı iki istekte yalnızca bir kez kullanılır (geçti, 0.27 sn)
- süresi dolmuş bağlantı reddedilir (geçti, 0.23 sn)
- şifre sıfırlama bütün eski oturumları kapatır (geçti, 0.24 sn)
- hesabın var olup olmadığı yanıtlardan anlaşılmaz (geçti, 0.45 sn)
- beş yanlış denemeden sonra doğru şifre de kabul edilmez (geçti, 0.06 sn)
- eş zamanlı denemeler giriş sınırını aşamaz (geçti, 0.09 sn)
- CSRF anahtarı olmayan veya başka siteden gelen istek reddedilir (geçti, 0.02 sn)
- zorunlu şifre değişikliği yapılmadan başka işlem yapılamaz (geçti, 0.05 sn)
- zayıf şifreler reddedilir (geçti, 0.05 sn)
- başkasının oturumu kapatılamaz (geçti, 0.03 sn)
- profil adresleri yalnızca http(s) olabilir (geçti, 0.01 sn)
- SMTP kapalıyken kayıt korunur, e-posta sonra yeniden gönderilir (geçti, 0.03 sn)
- yedek boş veritabanına geri yüklenir; satırlar, dosyalar ve kilitler aynen gelir; dolu veya bozuk hedef reddedilir (geçti, 0.77 sn)
- yedek alınırken siteye yazılsa da satır sayıları döküme uyar (geçti, 0.79 sn)
- göreli klasör yolu komutun verildiği yere göre okunur; yedek olmayan klasör açıkça söylenir (geçti, 0.00 sn)
- 40 aday aynı anda başvururken organizatörler kabul ve puan verir; kayıp ve fazlalık olmaz (geçti, 0.75 sn)
- aynı öğrenci numarasıyla iki kişi aynı anda başvurursa yalnızca biri kaydolur (geçti, 0.05 sn)
- ret, kabul, yedekten çağırma ve kontenjan düşürme aynı anda gelirse kontenjan aşılmaz (geçti, 0.55 sn)
- aynı kişi aynı anda birkaç takıma taşınır ve ayrılırsa tek etkin üyeliği kalır (geçti, 0.13 sn)
- bir takımın süren teslimi diğer takımların teslimini bekletmez (geçti, 0.35 sn)
- teslim sürerken takım üyeliği değişikliği sırasını bekler (geçti, 0.83 sn)
- 30 takım son dakikada aynı anda, üyeleri de çift tıklayarak teslim eder (geçti, 0.74 sn)
- jüri çift tıklar, sonuç hesaplanır ve kesinleşir: onaylı puan ile sonuç hep tutarlı kalır (geçti, 0.09 sn)
- QR, elle giriş ve kapanış aynı ana denk gelirse kişi başına tek kayıt olur (geçti, 0.22 sn)
- şifremi unuttum isteği aynı anda çok kez gelse de tek e-posta kuyruğa girer (geçti, 0.22 sn)
- hesap silme ile kabul aynı anda gelirse kilitlenme olmaz, silinen kişi kabul listesinde kalmaz (geçti, 0.30 sn)
- hesap silme önce etkinliği kilitler; ters sırayla kilitlenme olamaz (geçti, 1.02 sn)
- sahibinin sildiği fotoğraf, aynı anda gelen moderasyonla geri gelmez (geçti, 0.23 sn)
- fotoğraflar küçültülürken diğer istekler veritabanı bağlantısı beklemez (geçti, 0.16 sn)
- 10.000 kişiye bildirim tek seferde yazılabilir (geçti, 3.92 sn)
- jüri sayfasının sorgu sayısı takım sayısıyla artmaz (geçti, 0.04 sn)
- sınırlayıcı aynı anda en çok verilen sayıda iş çalıştırır, hata sırayı tıkamaz (geçti, 0.03 sn)
- API belgesindeki dosya alanı adları, denetleyicilerin beklediği adlardır (geçti, 0.01 sn)
- README ve docs içindeki bağlantılar var olan dosyaları, README komutları var olan betikleri gösterir (geçti, 0.01 sn)
- .env.example, sunucunun okuduğu her ayarı anlatır (geçti, 0.00 sn)
- kurulum komutları veritabanı hatasını ne yapılacağıyla anlatır (geçti, 0.00 sn)
- slug Türkçe harfleri dönüştürür (geçti, 0.10 sn)
- aynı yıl aynı adla iki etkinlik farklı adres alır (geçti, 0.10 sn)
- eksik etkinlik yayınlanamaz, tamamlanınca yayınlanır ve herkese görünür (geçti, 0.09 sn)
- tarih sırası yanlışsa alan bazında hata döner (geçti, 0.01 sn)
- eş zamanlı düzenlemede ikinci kayıt birincisini ezmez (geçti, 0.02 sn)
- kopyalanan etkinliğin teması eskisinden bağımsızdır (geçti, 0.03 sn)
- arşiv: bitmeyen arşivlenemez, arşivlenen API ve veritabanı düzeyinde kilitlidir (geçti, 0.05 sn)
- organizatör eğitmen atar, organizatör atayamaz; mükerrer rol engellenir (geçti, 0.04 sn)
- başka etkinliğin rol kaydı bu etkinlik üzerinden silinemez (geçti, 0.02 sn)
- yayındaki etkinliğin iki organizatörü aynı anda çıkarılırsa biri kalır (geçti, 0.02 sn)
- kimlik taşıyan her yazma ucunun deneme gövdesi vardır (geçti, 7.64 sn)
- başka etkinliğin kaydına kendi etkinliğinin adresinden ulaşılamaz (geçti, 0.89 sn)
- gövdeye yazılan başka etkinlik kimliği kabul edilmez ve varlığı anlaşılmaz (geçti, 0.25 sn)
- rolsüz, yanlış roldeki ve başka etkinliğin sorumlusu, gerçek kayıtlarla da reddedilir (geçti, 1.15 sn)
- aynı etkinlikte başkasının kaydı: katılımcı, eğitmen ve jüri yalnızca kendininkine dokunur (geçti, 0.29 sn)
- etkinlik dışındaki kişisel uçlar yalnızca oturum sahibinin kaydını döndürür (geçti, 0.19 sn)
- docs/yetki-matrisi.md, çalışan uygulamanın verdiği yanıtlarla aynıdır (geçti, 4.08 sn)
- yaratıcı girdi: adet azaltılınca eski fazla satırlar eksik girdiyi gizlemez (geçti, 0.21 sn)
- kopyalanan etkinlikte geçen yılın girdi ve oylama tarihleri kalmaz (geçti, 0.05 sn)
- takım önerisi: kural değiştiyse eski öneri uygulanamaz (geçti, 0.09 sn)
- takıma süre, çalışma alanı veya ekipman verilmişse yeniden kurma anlaşılır biçimde durur (geçti, 0.12 sn)
- ödül bir kritere bağlıyken kriterleri düzenleme anlaşılır sonuç verir (geçti, 0.06 sn)
- jüri başlayınca yarışma bitişi etkinlik formundan da ileri alınamaz (geçti, 0.08 sn)
- yayındaki oyunun süresi, onay geri çekilmeden uzatılamaz (geçti, 0.06 sn)
- son tarihten sonra takım deposu değiştirilemez (geçti, 0.04 sn)
- kilit beklerken süre dolarsa teslim kabul edilmez (geçti, 1.12 sn)
- çıkar çatışması: jüri kendi takımının oyununu değerlendirmez, eksik de sayılmaz (geçti, 0.14 sn)
- hesaplamadan sonra eşitlik kuralı değişirse sonuç yeniden hesaplanmadan kesinleşmez (geçti, 0.11 sn)
- kriter ödülünde eşitlik kayan nokta gürültüsüyle değil genel sırayla çözülür (geçti, 0.69 sn)
- HTML5: büyük harfli Index.html ve tek harfli alt klasör doğru açılır (geçti, 0.12 sn)
- sıralama, tam sayılarla yapılan bağımsız hesapla 3000 rastgele yarışmada aynıdır (geçti, 0.47 sn)
- uçtan uca sıralama elle hesapla aynıdır: farklı aralık, küsuratlı puan ve ağırlık (geçti, 0.20 sn)
- KT-10 yetersiz tasarımcıda hiçbir takım oluşmaz; yeterliyse tek seferde uygulanır (geçti, 0.31 sn)
- yaratıcı girdi: denetlenir, başkalarından gizlidir, takım kurulunca yalnızca takım görür (geçti, 0.11 sn)
- KT-11 yarışma teması erken okunamaz (geçti, 0.13 sn)
- KT-12 ayrılan veya taşınan üyenin yetkisi hemen düşer (geçti, 0.11 sn)
- takım alanı: başka takım okuyamaz ve yazamaz, görev yalnızca üyeye verilir (geçti, 0.10 sn)
- KT-13 süre sonrası teslim engellenir; takıma özel uzatma yalnızca o takımı açar (geçti, 0.15 sn)
- eş zamanlı teslimler ayrı sürüm numarası alır; kesinleştirilen sürüm jüriye gider (geçti, 0.08 sn)
- KT-14 başka jürinin puanı değiştirilemez, onaylanan değerlendirme kilitlenir (geçti, 0.14 sn)
- KT-15 hatalı jüri ağırlıkları reddedilir, puanlama başlayınca kriterler kilitlenir (geçti, 0.06 sn)
- sonuçlar: eksik değerlendirme uyarısı, hesaplama, ödüller ve planlanan zamanda açıklama (geçti, 0.21 sn)
- KT-23 HTML5 oyunu yalıtılmıştır: imzalı adres, kum havuzu ve kısıtlı kaynaklar (geçti, 0.11 sn)
- zararlı oyun paketleri reddedilir ve dışarıya dosya yazamaz (geçti, 0.11 sn)
- KT-24 eş zamanlı oylar tutarlı kalır; mükerrer ve kural dışı oy sayılmaz (geçti, 0.25 sn)
- kayıt e-postası SMTP sunucusuna bozulmadan ulaşır, bağlantısı hesabı açar (geçti, 0.30 sn)
- her gönderim hatasında kayıt durur, neden anlaşılır yazılır; yalnızca olmayan adres hemen bırakılır (geçti, 0.23 sn)
- altı başarısız denemeden sonra gönderilemedi olur, kişi yeniden isteyince yeni e-posta gider (geçti, 0.07 sn)
- gönderilemeyen yeni e-posta eldeki bağlantıyı bozmaz; giden yeni e-posta eskisini geçersiz kılar (geçti, 0.10 sn)
- bekleyen e-posta varken yeniden istemek ikinci satır açmaz, bekleyeni öne alır (geçti, 0.02 sn)
- aynı anda gelen istekler dakika sınırını birlikte geçemez (geçti, 0.23 sn)
- hesap e-postası toplu duyuruların arkasında beklemez (geçti, 0.07 sn)
- yönetici yalnızca gönderilemeyenleri süzer; organizatör başka etkinliğinkini göremez (geçti, 0.05 sn)
- şifreli bağlantı sunmayan sunucuya şifre gönderilmez (geçti, 0.00 sn)
- gönderim bilgisi yalnızca geliştirme ortamında verilir, hesabın varlığını ve bağlantıyı göstermez (geçti, 0.97 sn)
- APP_URL sonundaki eğik çizgi bağlantıyı bozmaz (geçti, 0.00 sn)
- kapı doluyken sunucu ne yapılacağını Türkçe söyler ve başlamış gibi görünmez (geçti, 0.61 sn)
- Gmail ayarı: uygulama şifresi denetlenir, .env dosyasında yalnızca iki satır değişir (geçti, 0.00 sn)
- SMTP ayarlıyken e-posta gerçekten sunucuya gider, örnek adreslere gitmez (geçti, 0.02 sn)
- her örnek oyun farklıdır, rastgele tuşlarla iki dakika hatasız çalışır ve çizilir (geçti, 0.20 sn)
- galeri sahneleri birbirinden farklı ve geçerlidir (geçti, 0.03 sn)
- npm run ornekler: yalnız örnek kayıtlar yenilenir, tekrar çalışır, arşiv kilidi yerinde kalır (geçti, 17.90 sn)
- arşivlenen etkinliğin galerisi ve belge şablonu salt okunurdur, kişi yine de fotoğrafını kaldırabilir (geçti, 0.25 sn)
- duyuru silinince gönderilmemiş e-postası iptal olur, uzun duyurunun tamamına bağlantı verilir (geçti, 0.05 sn)
- kapatılan bildirimden sonra gelen yeni bildirim organizatöre yeniden haber verilir (geçti, 0.06 sn)
- Türkçe yazılan tutar doğru okunur (geçti, 0.00 sn)
- CSV: eksi tutar sayı kalır, formül ve Türkçe harf güvenle yazılır (geçti, 0.03 sn)
- rapor ve bütçe toplamları SQL ile aynıdır, aynı adlı iki eğitmen ayrı satırda kalır (geçti, 0.05 sn)
- hesabını silen kişiye arşivde yeni belge düzenlenmez; adı başkasının bildiriminde kalmaz (geçti, 0.11 sn)
- indirilen kişisel veride kişinin yazdığı içerikler de vardır, başkasınınki yoktur (geçti, 0.07 sn)
- saklama süresi dolan transkript diskten silinir, başvurunun kişisel alanları arşivde bile temizlenir (geçti, 0.23 sn)
- kişi verisini indirir ve şifresiyle hesabını siler; izi kalmaz (geçti, 0.16 sn)
- organizatör, yönetici ve hakedişi olan kişi hesabını kendi silemez (geçti, 0.06 sn)
- STORAGE=database: disk sıfırlansa da transkript, görsel ve tarayıcı oyunu geri gelir (geçti, 0.17 sn)
- ziyaretçi önbelleği: girişli yanıt saklanmaz, yazma isteği önbelleği boşaltır, değişmeyen yanıt 304 döner (geçti, 0.10 sn)
- BOLA taraması: B etkinliğinin bütün rolleri, A etkinliğinin gerçek kayıtlarına B adresinden ulaşamaz (geçti, 0.53 sn)
- SQL enjeksiyonu ve bozuk girdi: sorgu parametreleri ve adresler 500 üretmez, veri sızdırmaz (geçti, 0.36 sn)
- fazladan gönderilen alanlar yetki kazandırmaz (toplu atama) (geçti, 0.01 sn)
- betik içeren metin JSON olarak ve değişmeden döner; tarayıcı onu sayfa sanamaz (geçti, 0.04 sn)
- üretimde çerez __Host- önekli, Secure, HttpOnly ve SameSite; HSTS ve CSP açık (geçti, 0.06 sn)
- başvuru tam bitiş anında kapanır, bir an öncesinde açıktır (geçti, 0.25 sn)
- KT-03 öğrenci numarası sonradan düzeltilirse önceki ret yeniden aranır (geçti, 0.05 sn)
- transkriptten doğrulanan bilgi değişince öğrenci onayı düşer, iletişim bilgisi değişince kalır (geçti, 0.04 sn)
- organizatör kendi başvurusunu onaylayamaz ve kabul edemez (geçti, 0.03 sn)
- aday belgesini değiştirdiyse organizatörün eski ekrandan verdiği onay geçmez (geçti, 0.07 sn)
- kriter, puan ve öncelikte virgüllü sayı kabul edilir, boş puan 0 sayılmaz (geçti, 0.05 sn)
- kabul geri alınınca boşalan yere sıradaki yedek çağrılır, yedeğe alınan kişi hemen geri çağrılmaz (geçti, 0.06 sn)
- eğitim başlamadan ayrılan katılımcının yerine yedek çağrılır (geçti, 0.06 sn)
- seçim yeniden uygulanınca sırası değişmeyen yedeğe ikinci e-posta gitmez (geçti, 0.10 sn)
- arşivlenen etkinliğin daveti yanıtlanamaz, başvurusu geri çekilemez (geçti, 0.05 sn)
- anlamsız telefon ve boş gönderilen sayılar kabul edilmez (geçti, 0.03 sn)
- transkript adı Türkçe kalır; tam 10 MB kabul, bir bayt fazlası ret (geçti, 0.15 sn)
- form hataları İngilizce görünmez (geçti, 0.01 sn)
- aynı anda aynı adla açılan etkinlikler hata vermez (geçti, 0.03 sn)
- onay süresi: tam bitiş anında yanıt kabul edilmez ve en az süre korunur (geçti, 0.03 sn)
- son yer için eş zamanlı kabul, davet reddi ve seçim birlikte kotayı aşmaz (geçti, 0.12 sn)
- duyuru yalnızca hedef role, zamanı gelince ve bir kez dağıtılır (geçti, 0.35 sn)
- herkese açık duyuru etkinlik sayfasında görünür (geçti, 0.05 sn)
- hatırlatmalar zamanında ve bir kez gider, 0 kapatır (geçti, 0.53 sn)
- oyun teslimi ve jüri hatırlatmaları eksik olana gider (geçti, 0.23 sn)
- e-posta şablonu etkinliğe özel değişir, geçersiz alan reddedilir (geçti, 0.07 sn)
- paylaşımın dosyası da görünürlük kuralına uyar (geçti, 0.23 sn)
- videodaki konum bilgisi silinir, aralık isteği çalışır, sahte dosya reddedilir (geçti, 0.04 sn)
- beğeni tekildir, yorum ve etiket yalnızca üyelere açıktır (geçti, 0.18 sn)
- bildirilen paylaşım gizlenince herkes için kapanır (geçti, 0.13 sn)
- herkese açık paylaşım organizatörle sınırlanabilir (geçti, 0.15 sn)
- KT-22 belgeler koşula göre bir kez düzenlenir, iptal edilen belge geçersizdir (geçti, 0.25 sn)
- eş zamanlı toplu düzenleme çift belge üretmez; sonuçlar kesinleşmeden düzenlenmez (geçti, 0.08 sn)
- bütçe eğitmen maliyetini içerir, sponsor tutarı dışarı sızmaz (geçti, 0.08 sn)
- ekipman aynı anda tek yerde olur, takım kendi alanını görür (geçti, 0.10 sn)
- arşiv oyuna ve temaya göre aranır, kişisel veri içermez, sonradan değişmez (geçti, 0.06 sn)
- raporlar üç biçimde çıkar, formül hücresi çalışmaz, yıllar yetkiyle sınırlıdır (geçti, 0.33 sn)
- 16 programcı ve 8 tasarımcı: her takımda 2 + 1, kimse açıkta veya iki takımda değil (geçti, 0.01 sn)
- yetersiz tasarımcı veya programcı: eksik takım üretilmez, nedeni söylenir (geçti, 0.00 sn)
- fazla kişiler dağıtılır, takım büyüklüğü en fazla 1 fark eder (geçti, 0.00 sn)
- aynı tohum aynı sonucu, farklı tohum farklı sonucu verir; giriş sırası etkilemez (geçti, 0.00 sn)
- dağıtım yansızdır: ilk kişi her takıma benzer sıklıkta düşer (geçti, 0.05 sn)
- eşitlikte ağırlığı yüksek kriter belirler, o da eşitse sıra paylaşılır (geçti, 0.00 sn)
- aynı eğitmene iki ayrı etkinlikte eş zamanlı olarak çakışan eğitim verilemez (geçti, 0.33 sn)
- görevi geri alınan eğitmenin onaylı hakedişi varken eğitim düzenlenebilir (geçti, 0.06 sn)
- boş bırakılan dakika ve ücret sıfır sayılmaz (geçti, 0.05 sn)
- Türkçe yazılan ücret doğru okunur (geçti, 0.00 sn)
- organizatör kendi eğitime özel ücretini kaldırıp daha yüksek genel ücrete geçemez (geçti, 0.03 sn)
- başka etkinliğin eğitimine ücret bağlanamaz; ileri tarihli ödeme reddedilir (geçti, 0.06 sn)
- elle yok veya geç yazılıp sınırın altına düşen de uyarılır, mazeretli uyarılmaz (geçti, 0.11 sn)
- QR kodun kalan süresi sunucudan gelir; eğitmen bilgisayarının saatine bağlı değildir (geçti, 0.05 sn)
- QR yoklaması kodu okutanın kendi hesabına yazılır; istekte başka kişi gönderilse de (geçti, 0.07 sn)
- devam oranı: 21 oturumda 17 katılım %81 sınırını karşılıyor gibi yuvarlanmaz (geçti, 0.06 sn)
- hakediş: elle hesaplanan tutarlar, kişi toplamları ve genel toplam (geçti, 0.13 sn)
- program: çakışan görevli reddedilir, eş zamanlı istekte de (geçti, 0.21 sn)
- program değişikliği katılımcılara ve eğitmene bildirilir (geçti, 0.07 sn)
- materyal: yalnızca atanmış eğitmen ekler, dosya türü denetlenir, etkinlik dışından indirilemez (geçti, 0.14 sn)
- soru, cevap ve değerlendirme (geçti, 0.07 sn)
- KT-08 süresi dolmuş QR reddedilir (geçti, 0.06 sn)
- KT-09 mükerrer yoklama reddedilir, eş zamanlı istekte de (geçti, 0.06 sn)
- geç katılım, elle kayıt, gerekçeli değişiklik ve geçmişi (geçti, 0.07 sn)
- oturum kapanınca gelmeyen yok yazılır, sınırın altı bir kez uyarılır; oran ayara göre hesaplanır (geçti, 0.10 sn)
- KT-16 ücret değişince onaylı hakediş korunur (geçti, 0.06 sn)
- KT-17 süre düzeltmesi gerekçeyle yapılır ve denetim kaydı bırakır (geçti, 0.04 sn)
- KT-18 başka kişinin ücreti okunamaz ve değiştirilemez (geçti, 0.09 sn)
- hakediş akışı: bildirim, onay, ödeme; kişi kendi hakedişini onaylayamaz (geçti, 0.07 sn)
- eğitime özel ücret genel ücretin önüne geçer; toplamlar kuruşu kuruşuna tutar (geçti, 0.05 sn)

## Uçtan uca testler

### applications

- öğrenci başvurur, organizatör puanlayıp kabul eder, öğrenci katılımını onaylar (geçti, 15.13 sn)
- organizatör tema, form ve kriterleri panelden değiştirir (geçti, 6.27 sn)

### archive-lock

- arşivdeki galeride beğeni, yorum ve düzenleme kapalıdır, silme açıktır (geçti, 2.25 sn)

### camp-edge

- boş süre onaylanmaz, 1.250,50 yazılan ücret 1.250,50 TL olur (geçti, 2.09 sn)
- bilgisayarının saati geri olan eğitmende QR zamanında yenilenir ve bağlantı kopunca sürer; açık sayfada yeni kod okutulabilir (geçti, 16.02 sn)
- görevi geri alınan eğitmen düzenleme formunda görünür ve çıkarılabilir (geçti, 3.34 sn)

### camp

- eğitmen QR yoklama açar, öğrenci girişten sonra yoklamaya işlenir, materyal ve soru paylaşılır (geçti, 10.99 sn)
- organizatör süreyi onaylar, öder ve düzeltir; eğitmen yalnızca kendininkini görür (geçti, 7.39 sn)

### ekran

- seçili sekme görünür, sayfa adı ve odak sayfayla değişir (geçti, 3.50 sn)
- tek başına duran bağlantılar parmakla seçilecek kadar büyüktür (geçti, 0.96 sn)
- bulunamayan sayfada boş yere tekrar denenmez, çıkış yolu gösterilir (geçti, 6.03 sn)
- pencere açıkken bildirim görünür, Esc yalnızca üstteki pencereyi kapatır (geçti, 1.99 sn)
- işlem kayıtlarının ayrıntısı Türkçedir ve tablo klavyeyle kaydırılır (geçti, 2.11 sn)
- yan tutulan telefonda ana sayfa yazısı konsola ve başlığa binmez, oyun yazısı ekrandaki skoru gösterir (geçti, 4.77 sn)
- çok uzun ad ve kelime sayfayı yana taşırmaz (geçti, 21.36 sn)

### jam

- takım kurulur, oyun teslim edilir ve tarayıcı oyunu siteye erişemez (geçti, 13.68 sn)
- jüri değerlendirir, onaylayınca kilitlenir; ziyaretçi oyunu oynar, üye oy verir (geçti, 19.92 sn)
- organizatör eksik değerlendirmeyle hesaplar, ödülleri görür (geçti, 2.54 sn)

### kaydir

- aşağı kaydır düğmesi ilk ekranda görünür, başka düğmeyi kapatmaz, ilk adıma indirir ve kaybolur (geçti, 9.19 sn)
- hareketi azalt açıkken yazı durağandır ve adımlara indirir (geçti, 2.40 sn)

### mail

- e-posta gerçekten gönderilmiyorsa ekran söyler, bir dakika sonra yeniden istenebilir (geçti, 4.10 sn)
- yönetici gönderilemeyen e-postayı nedeniyle görür ve yalnızca onları süzer (geçti, 3.02 sn)

### main

- ziyaretçi etkinlikleri ve arşivi görür, taslağı göremez (geçti, 10.61 sn)
- ana sayfa kaydırdıkça bölümler değişir; hareket istemeyene düz liste gösterilir (geçti, 22.55 sn)
- öğrenci hesap açar, e-postadan etkinleştirir, çıkıp yeniden girer (geçti, 2.39 sn)
- yönetici etkinliği kopyalar, organizatör atar, tamamlayıp yayınlar (geçti, 3.78 sn)
- organizatör yalnızca kendi etkinliğini yönetir (geçti, 1.01 sn)
- yönetim ekranları ve koyu tema erişilebilirlik kurallarına uyar (geçti, 3.00 sn)

### privacy

- gizlilik sayfası, saklama süreleri, veri indirme ve hesap silme çalışır (geçti, 12.18 sn)

### sahne

- her bölümün kendi rengi ve sahnesi vardır, ana sayfada yoktur (geçti, 4.14 sn)
- sahne bir kez kurulup durur, hareketi azalt açıkken hiç oynamaz (geçti, 2.74 sn)
- telefonda taşmaz ve okunur kalır (light) (geçti, 17.79 sn)
- telefonda taşmaz ve okunur kalır (dark) (geçti, 19.11 sn)
- zeminde bloklar düşer; durdur düğmesi ve hareketi azalt durdurur, kart arkadakini göstermez (geçti, 1.29 sn)

### selection

- etkinlik tarihleri tarayıcının saatinden etkilenmez, hatalar Türkçe görünür (geçti, 2.40 sn)
- kriter ağırlığı ve öncelik puanı virgülle yazılabilir (geçti, 2.81 sn)

### social

- duyuru bildirim olarak ulaşır; paylaşım, beğeni, yorum, bildirme ve gizleme çalışır (geçti, 13.20 sn)
- belge doğrulanır, iptal edilince geçersiz olur (geçti, 6.80 sn)
- sponsor ve bütçe kaydedilir, etkinlik sayfasına ve rapora yansır (geçti, 8.54 sn)
- arşiv aranır ve kalıcı sayfa bütün kaydı gösterir (geçti, 3.04 sn)

### yarisma-saati

- bilgisayar saati yanlış olsa da takım sayacı doğrudur; Index.html adlı oyun tarayıcıda açılır (geçti, 9.95 sn)

### mobile

- mobilde hiçbir sayfa yana taşmaz ve menü klavyeyle açılır (geçti, 12.84 sn)
