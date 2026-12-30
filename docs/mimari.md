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

1. Hız sınırı (`PersonThrottlerGuard`): kişi başına dakikalık sınır. Kampüste herkes aynı IP'den çıktığı için IP başına sınır on kat geniştir.
2. `AccessGuard`: Origin, oturum, CSRF, zorunlu şifre değişikliği, rol. Kuralı olmayan uç nokta kapalıdır.
3. `ZodPipe`: gövde, sorgu ve kimlik doğrulaması
4. Servis: iş kuralı, satır kilidi, denetim kaydı; hepsi tek transaction
5. `ErrorFilter`: her hatayı tek biçime çevirir, iç ayrıntıyı yalnızca günlüğe yazar

## Önemli kararlar

- **Mükerrer kayıt** uygulamada değil benzersiz kısıtla engellenir. Kod kontrolü eş zamanlı iki isteği kaçırabilir, kısıt kaçırmaz.
- **Eş zamanlı düzenleme**: `events.version` eşleşmezse kayıt 409 ile reddedilir.
- **E-posta kesintisi**: iş kaydı kalır, e-posta artan aralıklarla 6 kez denenir, sonra yönetici elle dener.
- **Tek kullanımlık bağlantı**: anahtar gönderim anında üretilir, veritabanında yalnızca SHA-256 özeti durur, tek `UPDATE` ile harcanır.
- **Arşiv**: etkinlik ve teması tetikleyiciyle kilitlenir. Galeride beğeni, yorum ve düzenleme kapanır; kişi kendi fotoğrafını ve etiketini yine kaldırabilir. Tema her etkinliğin kendi satırıdır.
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
- **Takım kurma**: her öneri için rastgele bir tohum üretilir; programcı ve tasarımcılar bu tohumla ayrı ayrı karıştırılır (Fisher-Yates). Tohum saklanır, aynı tohum aynı takımları verdiği için sonuç sonradan doğrulanabilir. Her takıma kurala uygun sayıda kişi dağıtılır. Sayı yetmezse eksik açıkça yazılır ve takım kurulmaz. Öneri kaydedilir; uygulanırken katılımcı listesi değişmişse reddedilir. Her üretim ve her üyelik değişikliği geçmişte kalır.
- **Yarışma teması**: açıklanma anına kadar API yalnızca "tema şu saatte açıklanacak" der, metni hiç göndermez. Saat sunucunundur.
- **Teslim süresi**: `team_deadline()` tek kaynaktır (yarışma bitişi ile takıma özel uzatmanın geç olanı; genel uzatma yarışma bitişini değiştirir). Hem servis hem tetikleyici denetler. Sürümler silinmez; jüri işaretlenen sürümü, işaret yoksa sonuncuyu görür.
- **Teslim kilidi**: teslim, kapak ve ekran görüntüsü etkinlik satırını paylaşımlı kilitler (`FOR SHARE`); takımlar birbirini beklemez. Aynı takımın işlemlerini oyun satırının kilidi sıraya sokar. Süre uzatma ve takım değişikliği `FOR UPDATE` aldığı için süren teslimlerin bitmesini bekler.
- **HTML5 oyunlar**: ZIP arka planda sınırlı boyut ve dosya sayısıyla açılır. Oyun, süreli imzalı adresten ve `sandbox` (CSP ve iframe, `allow-same-origin` yok) içinde çalışır; çerez, yerel depo, üst sayfa ve API'ye erişemez. İstenirse `GAMES_ORIGIN` ile ayrı alan adından sunulur.
- **Jüri**: üye yalnızca kendi puanını görür, onaylanan değerlendirme kilitlenir. Takımda olan kişi kendi oyununu puanlayamaz. Eşitlikte ağırlığı en yüksek kriterden başlanarak bakılır, istenirse sıra paylaşılır. Kesinleşen sonuç değişmez.
- **Halk oylaması**: etkinlik ve kişi başına tek satır (benzersiz kısıt); yeni oy eskisinin yerine geçer.
- **Duyuru ve hatırlatma**: arka plan işleri satır kilidiyle çalışır, her bildirimin tekil anahtarı vardır; iki sunucu çalışsa da kişi aynı bildirimi bir kez alır. Önemli e-postaların uygulama içi karşılığı aynı transaction'da oluşur.
- **Paylaşımlar**: dosya, kaydın görünürlük kuralından geçen adresten verilir. Gizlenen paylaşımın dosyası da kapanır (herkese açık olanlar tarayıcı önbelleğinde en fazla 5 dakika kalabilir). Kişi etiketi ve yorumları yalnızca üyeler görür; etiketlenen kişi etiketini kendisi kaldırır.
- **Belgeler**: numara rastgeledir, sıradan tahmin edilemez. Düzenlenen belgenin içeriği tetikleyiciyle kilitlidir; yanlış belge iptal edilip yenisi düzenlenir. Doğrulama sayfası iptal gerekçesini göstermez.
- **Bütçe**: eğitmen maliyeti elle girilmez, onaylı hakedişlerden gelir. Sponsorun söz verdiği tutar gelir sayılmaz; alınan para gelir kaydıyla girilir.
- **Raporlar**: ekran, CSV, Excel ve PDF aynı tablo verisinden üretilir. Excel dosyası ek kütüphane olmadan yazılır, metinler formül olarak çalışmaz.
- **Arşiv**: genel sayfa, yayımlanabilir alanları tek tek seçer. Öğrenci numarası, iletişim, not, transkript, ücret, sponsor tutarı ve kişisel devam oranı bu sorgularda yoktur.

- **Saklama yeri**: `STORAGE=database` iken dosya içeriği veritabanına da yazılır, disk yalnızca önbellektir. Diski kalıcı olmayan barındırmada dosyalar ve açılmış oyunlar ilk istekte geri üretilir. Disk veya nesne deposu daha hızlıdır; bu seçenek ücretsiz barındırma içindir.
- **Önbellek**: çerezsiz ziyaretçi yanıtları 10 saniye bellekte kalır, her yazma isteği hepsini boşaltır. Oturumlu yanıt hiç önbelleğe girmez.
- **Kişisel veri silme**: hesap satırı silinmez, kişiye bağlanamaz hâle getirilir; oyun, puan ve yoklama kayıtları bozulmaz. Arşiv kilidi yalnızca bu işleme izin verir. Belgelerde ad kalır. Ayrıntı: [veri saklama](veri-saklama.md).
- **Ortamlar**: geliştirme, test ve üretim ayrı veritabanı ve ayar kullanır. Testler yalnızca adında "test" geçen veritabanında çalışır. Üretimde eksik ayarla sunucu açılmaz.
- **Ana sayfa sahnesi**: `apps/web/src/blok` içinde three.js ile çizilir. Konsol, kartuş, devre kartı, bloklar ve baskılar kodla üretilir; hazır model veya görsel yoktur. `handheld.ts` konsolu katman katman kurar (sökülmüş görünüm bu katmanları açar), `game.ts` düşen blok oyununun kurallarıdır ve ekrandan bağımsızdır; aynı motor konsolda, arka duvardaki dev oyunda ve kendi kendine oynayan `Bot` ile çalışır. `inner.ts` ekranın içindeki dünyayı 320x272 noktalık bir dokuya çizer, `lcd.ts` bunu dört tona indirir. Konsolun tuşlarının üstünde gerçek HTML düğmeleri durur; sahne yalnızca yerlerini günceller, bu yüzden oyun klavye ve ekran okuyucuyla da kullanılır. Rekor yalnızca tarayıcıda saklanır. Kütüphane ayrı pakettir, yalnızca ana sayfada ve WebGL varsa iner (sıkıştırılmış yaklaşık 165 KB). Kare hızı düşerse önce çözünürlük, sonra gölge azalır; ekran kartı yoksa yalnızca bir şey değişince çizer. "Hareketi azalt" ayarında tek kare ve düz liste gösterir. Koyu temada oda kararır, ekranın ışığı yanar.

## Bilinen sınırlılıklar

- Videolar dönüştürülmez; yalnızca MP4/MOV kabul edilir ve en fazla 50 MB olabilir. Bazı telefonların HEVC videosu her tarayıcıda oynamayabilir.
- Bildirimler anlık itme (push) değildir; açık sayfa 45 saniyede bir, canlı duvar 8 saniyede bir yenilenir.
- Tarayıcı oyunları yerel depolama (`localStorage`) kullanamaz, bu yüzden oyun içi kayıt çalışmaz. Bu, izolasyonun bedelidir.
- Yüklenen oyun ZIP'i en fazla 50 MB olabilir; daha büyük oyunlar bağlantıyla teslim edilir. Çalıştırılabilir dosyalarda virüs taraması yapılmaz, indirme yanında uyarı gösterilir.
- QR kod, gerçekten sınıfta olmayan ama kodun canlı görüntüsünü alan birini ayırt edemez; kısa süre bunu zorlaştırır, tamamen önlemez.
- PDF denetimi kural tabanlıdır (betik, ek dosya, çalıştırma komutu, şifre). Tam bir virüs tarayıcı değildir.
- `STORAGE=disk` iken canlı ortamda kalıcı disk gerekir. `STORAGE=database` ise veritabanını büyütür; ücretsiz planın alanı büyük oyunlarla çabuk dolar.
- Ücretsiz barındırmada site boşta kalınca uyur; uykudayken arka plan işleri de durur. Hatırlatma ve planlı duyurular site uyanınca gönderilir.
- Yedek yalnızca VPS kurulumunda her gece kendiliğinden alınır; Render'da ve bilgisayarda komutla alınır. Yedek dosyası şifrelenmez.
- İki adımlı doğrulama yoktur.
- Öğrenci e-posta uzantısı varsayılan olarak `ogr.balikesir.edu.tr` yazılmıştır; doğruluğu üniversiteden teyit edilmeli, gerekirse panelden değiştirilmelidir.
- Genel istek sınırı sunucu belleğindedir; birden fazla sunucuda her biri ayrı sayar. Giriş sınırı veritabanındadır, bu sorunu yaşamaz.
- Bir hesaba 15 dakikada 50 yanlış deneme yapılırsa gerçek sahibi de beklemek zorunda kalır; şifre sıfırlama açık kalır.
- Zayıf şifre listesi kısadır, sızdırılmış şifre veritabanı kullanılmaz.
- Öğrenci durumu üniversite e-postası ve organizatörün transkript onayıyla doğrulanır. OBS bağlantısı yoktur.
