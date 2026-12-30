# Savunma hazırlığı

Bu dosya bir çalışma notudur, ezber metni değildir. Savunmada kodu sen anlatacaksın: burada adı geçen dosyaları tek tek aç, oku ve cümleleri kendi sözünle yeniden kur. Anlamadığın satırı işaretle ve savunmadan önce çöz. Satır numaraları 30 Aralık 2026 tarihli koda göredir; kod değiştikçe birkaç satır kayabilir, o yüzden yanlarında aranacak metin de yazar.

## Önerilen çalışma sırası

1. Siteyi çalıştır ([README](../README.md)), dört örnek etkinliği organizatör ve katılımcı hesabıyla gez.
2. Tek bir işi baştan sona izle: başvuru. Aşağıdaki "Bir isteğin yolu" bölümünü dosyalar açıkken oku.
3. 25 soruyu dosyaya bakmadan yanıtla, sonra kontrol et.
4. Altı alıştırmayı kendi elinle yap ve geri al.

## Projeyi bir dakikada anlatmak

Üniversitenin oyun kampı ve Game Jam etkinliklerini başvurudan arşive kadar yöneten bir site. Üç parçası var:

- **Arayüz** (`apps/web`): React. Veriyi `/api` adresinden ister. Düğme gizlemek güvenlik sayılmaz, karar sunucudadır.
- **Sunucu** (`apps/api`): NestJS. Yetkiyi denetler, iş kurallarını uygular, veritabanına yazar.
- **Ortak paket** (`packages/shared`): form kuralları ve tipler. Aynı kural hem tarayıcıda hem sunucuda çalışır.

Veriler PostgreSQL'dedir. Uzun işler (e-posta, oyun paketini açma, hatırlatma) arka plan işçilerindedir, kullanıcı bunları beklemez.

## Bir isteğin yolu

Örnek: öğrenci "Başvur" düğmesine basar.

1. `apps/web/src/pages/apply.tsx` formu ortak şemayla denetler ve gönderir.
2. `apps/api/src/common/throttle.guard.ts` istek sayısına bakar.
3. `apps/api/src/common/access.guard.ts` isteğin kaynağını, oturumu, CSRF anahtarını ve rolü denetler.
4. `apps/api/src/applications/applications.controller.ts` isteği karşılar. `ZForm` gövdeyi ortak şemayla yeniden denetler.
5. `apps/api/src/applications/applicant.service.ts` içindeki `submit` tek bir transaction açar: başvuru, dosya kaydı, rol, e-posta kuyruğu ve denetim kaydı ya birlikte yazılır ya hiç yazılmaz.
6. Hata olursa `apps/api/src/common/error.filter.ts` onu anlaşılır bir mesaja çevirir.
7. `apps/api/src/mail/mail.worker.ts` e-postayı birkaç saniye sonra gönderir.

Bu yolu anlatabiliyorsan öteki modülleri de anlatabilirsin; hepsi aynı düzendedir: `controller` adresi, `service` kuralı taşır.

## Veri modelini anlatmak

Ortadaki tablo `events`. Hemen her şey ona bağlıdır ([ER diyagramı](er-diyagrami.md)).

- **Kişi ve rol:** `users` kişidir, `role_assignments` kişinin hangi etkinlikte hangi rolü taşıdığıdır. Bu yüzden biri bir etkinlikte organizatör, ötekinde jüri olabilir.
- **Başvuru:** `applications`, puanları `application_reviews` ve `application_scores`, kabul daveti `invitations`.
- **Eğitim:** `trainings`, `attendance_sessions`, `attendance_records`, `earnings`.
- **Yarışma:** `teams`, `team_members`, `games`, `game_submissions`, `jury_evaluations`, `game_results`.

Üç kararı mutlaka anlat: mükerrer kayıt benzersiz kısıtla engellenir; para kuruş olarak tam sayı tutulur; etkinlik ayarları `events.settings` alanındadır ve panelden değişir.

## Güvenliği anlatmak

- Kuralı yazılmamış adres kapalıdır (`apps/api/src/common/access.ts`).
- Şifre argon2id ile özetlenir. Oturum veritabanındadır, çerezde yalnızca rastgele bir anahtar vardır.
- Sorgular parametrelidir; kullanıcı metni SQL'in parçası olmaz.
- Yüklenen dosyanın adına değil içeriğine bakılır, dosya web klasörünün dışında durur.
- Tarayıcı oyunları kum havuzunda çalışır; siteye ve oturuma erişemez.

Bilinen sınırları da söyle, saklama: iki adımlı giriş yok, virüs taraması tam değil ([mimari](mimari.md), "Bilinen sınırlılıklar").

## Eş zamanlılığı anlatmak

Son kontenjana iki organizatör aynı anda kabul verirse ne olur? İkisi de önce etkinlik satırını kilitler (`SELECT ... FOR UPDATE`). İkinci istek birincinin bitmesini bekler, sayımı ondan sonra yapar ve "boş kontenjan kalmadı" yanıtını alır. Bir veritabanı tetikleyicisi aynı kuralı ikinci kez denetler.

Bu kilit teslimde fazlaydı: bir takımın büyük dosyası bütün takımları bekletiyordu. Bu yüzden teslim paylaşımlı kilit (`FOR SHARE`) alır; takımlar aynı anda yükler, süre uzatma gibi işler sırasını bekler. Denemeleri `apps/api/test/concurrency.test.ts` dosyasındadır.

## 25 soru

`api/` ile başlayan yollar `apps/api/src/` klasörünü gösterir.

**Mimari**

1. **Neden üç ayrı paket var?** Form kuralı bir kez yazılsın, arayüz ve sunucu aynısını kullansın diye. `packages/shared/src/applications.ts`
2. **İş mantığı nerede?** `service` dosyalarında. Controller yalnızca adresi, rolü ve şemayı bildirir. `api/applications/applications.controller.ts`, `api/applications/review.service.ts`
3. **Neden JWT değil?** Hesap kapatılınca veya oturum iptal edilince etkisi hemen görülsün diye oturum veritabanındadır. Bedeli her istekte bir sorgudur. `api/auth/session.service.ts`
4. **E-posta sunucusu çökerse kabul kaybolur mu?** Hayır. E-posta önce kabulle aynı transaction'da kuyruğa yazılır, ayrı işçi gönderir ve 6 kez dener. `api/mail/outbox.ts`, `api/mail/mail.worker.ts`
5. **Neden Redis yok?** Kuyruk veritabanında durur, ek sunucu gerekmez. Çok yüksek hacimde Redis daha uygun olurdu. `docs/mimari.md`
6. **Hatalar nerede yönetiliyor?** Tek yerde. Beklenmeyen hatanın ayrıntısı günlüğe gider, kullanıcı yalnızca bir hata kodu görür. `api/common/error.filter.ts`
7. **GitHub yanıt vermezse?** 5 saniye sonra vazgeçilir, "ulaşılamıyor" yazılır, değerlendirme sürer. `api/applications/github.service.ts`

**Veritabanı**

8. **Aynı öğrenci iki kez başvurabilir mi?** Hayır. `applications` tablosunda etkinlikle birlikte kişi, numara ve e-posta benzersizdir. `apps/api/migrations/004_applications.sql`
9. **Neden önce kodla bakmıyorsun?** İki istek aynı anda "kayıt yok" görebilir. Kısıt bunu kaçırmaz; kod yalnızca hatayı Türkçe mesaja çevirir. `api/applications/applicant.service.ts` içinde `save`
10. **Kontenjan nasıl korunuyor?** Etkinlik satırı kilitlenir, sonra sayılır; tetikleyici ikinci güvencedir. `api/applications/decisions.ts`, `apps/api/migrations/009_selection_rules.sql`
11. **İki organizatör aynı etkinliği düzenlerse?** Formdaki `version` eskimişse 409 döner, öncekinin değişikliği ezilmez. `api/events/events.service.ts` içinde `update`
12. **Arşiv nasıl korunuyor?** Tetikleyiciler arşivlenen etkinliğin satırlarını kilitler. `apps/api/migrations/002_events.sql`
13. **Tabloyu değiştirmek gerekirse?** Yeni numaralı bir SQL dosyası eklenir. Uygulanmış dosya değiştirilirse araç durur. `api/db/migrate.ts`
14. **Ücret değişince eski hakediş değişir mi?** Hayır. Saatlik ücret onay anında hakedişe kopyalanır, düzeltme ayrıca kayda geçer. `api/training/fees.service.ts`, `apps/api/migrations/010_training_rules.sql`

**Güvenlik**

15. **Başka etkinliğin organizatörü bu etkinliğe girebilir mi?** Hayır. Rol, adresteki etkinlik kimliğiyle birlikte aranır. `api/common/access.ts` içinde `allows`
16. **Adresteki kimliği değiştirip başkasının transkriptini alabilir miyim?** Hayır. Aday sorguları kendi `user_id` değeriyle, organizatör sorguları `event_id` ile sınırlıdır. `api/applications/applicant.service.ts` içinde `transcript`
17. **CSRF'e karşı ne var?** `SameSite=Lax` çerez, `Origin` denetimi ve oturumdan üretilen `x-csrf-token`. `api/common/access.guard.ts`
18. **SQL enjeksiyonu?** Kysely ve `sql` şablonu değerleri parametre olarak gönderir. `api/events/record.ts` içinde `searchArchive`
19. **Şifre denemesi nasıl sınırlanıyor?** Sayaç veritabanında ve şifre kontrolünden önce artar; aynı anda gelen denemeler de sayılır. `api/auth/login-throttle.ts`
20. **Zararlı ZIP yüklenirse?** Türü, dosya adları, toplam boyutu ve dosya sayısı denetlenir. Oyun ayrı bir güvenlik politikasıyla sunulur. `api/files/inspect.ts`, `api/jam/html5.ts`
21. **Yarışma teması erken görülebilir mi?** Hayır. Saat gelmeden metin yanıta hiç konmaz; ekranda gizlemekle yetinilmez. `api/jam/jam.service.ts` içinde `info`

**İş kuralları ve hız**

22. **Takımlar nasıl kuruluyor?** Programcı ve tasarımcılar saklanan bir tohumla ayrı ayrı karıştırılır ve dağıtılır. Aynı tohum aynı sonucu verir. Kişi yetmezse hiç takım kurulmaz. `api/jam/team-builder.ts`
23. **Jüri puanı nasıl hesaplanıyor?** Her kriter 0 ile 1 arasına çevrilir, ağırlıkla çarpılır, jüri ortalaması alınır. Eşitlikte en ağır kritere bakılır. `api/jam/games.service.ts` içinde `evaluationTotals`, `api/jam/ranking.ts`
24. **QR kodun fotoğrafı paylaşılırsa?** Kod kısa sürede geçersiz olur (varsayılan 45 saniye). O sürede paylaşılırsa tam önlenemez; bu bilinen bir sınırdır. `api/training/attendance.service.ts`
25. **Hızı nasıl ölçtün, ne düzelttin?** On yıllık örnek veriyle yük testi yaptık. Bir örnek: seçim sıralaması bütün yılları hesaplıyordu, etkinlik koşulu eklenince yaklaşık 200 ms yerine 20 ms sürdü. `apps/api/test/perf.ts`, `docs/performans-raporu.md`

## Canlı kod değişikliği alıştırmaları

Altısı da projede yapılıp denendi, sonra geri alındı. Başlamadan önce `git status` temiz olmalı. Her birini ayrı yap.

- Sunucu dosya değişince kendiliğinden yenilenmez: `npm run dev:api` penceresini kapatıp yeniden başlat. Bu komut ortak paketi de derler.
- Arayüz (`npm run dev:web`) kendiliğinden yenilenir; ortak paket değiştiyse onu da yeniden başlat.
- Bitince `npm run typecheck` çalıştır. Unuttuğun yeri çoğu zaman bu bulur.
- Geri almak için: `git restore .` (kaydedilmemiş **bütün** değişiklikleri siler).

### 1. Ortalaması 2,00'nin altındaki öğrenci başvuramasın (kolay)

**Dosya:** `packages/shared/src/applications.ts`, satır 21, `gpa`.

`.min(0, 'Ortalama 0 ile 4 arasında olmalı')` yerine:

```ts
.min(2, 'Başvuru için ortalaman en az 2,00 olmalı')
```

**Dene:** `ogrenci1@ogrenci.example.com` ile Kış Game Jam başvurusunda ortalamaya `1,90` yaz. Alanın altında mesaj çıkar. Sunucu da aynı isteği 400 ile reddeder.

**Anlat:** Tek satır iki tarafı birden değiştirdi, çünkü şema ortaktır. Sınır etkinliğe göre değişsin istenirse değer `events.settings` içine taşınmalıdır.

### 2. Başvuru listesine "En az ortalama" süzgeci (orta)

1. `packages/shared/src/applications.ts`, satır 52, `applicationQuery` içine:
   ```ts
   minGpa: optionalFilter(z.coerce.number().min(0).max(4)),
   ```
2. `apps/api/src/applications/review.service.ts`, satır 40, `filter` içindeki `q.facultyId` satırının üstüne:
   ```ts
   if (q.minGpa !== undefined) r = r.where('a.gpa', '>=', String(q.minGpa));
   ```
3. `apps/web/src/pages/event-applications.tsx`, satır 11, `EMPTY` içine `minGpa: ''`. Satır 28, "Puanım" seçiminin üstüne:
   ```tsx
   <Select label="En az ortalama" value={filter.minGpa} onChange={(x) => set({ minGpa: x.target.value })}><option value="">Hepsi</option><option value="3">3,00</option><option value="3.5">3,50</option></Select>
   ```

**Dene:** `organizator@example.com` ile Kış Game Jam, Başvurular bölümünü aç ve 3,50 seç. Örnek veride 15 başvuru 3'e iner.

**Anlat:** Süzme veritabanında yapılır, bu yüzden sayfalama ve toplam sayı doğru kalır. CSV de aynı `filter` işlevini kullandığı için süzülmüş iner. Veritabanı ondalık sayıyı metin olarak verdiği için `String` yazılır.

### 3. CSV çıktısına GitHub sütunu (kolay)

**Dosya:** `apps/api/src/applications/review.service.ts`, satır 184-189, `exportCsv`.

1. `.select(['a.phone', ...])` listesine `'a.github_url'` ekle.
2. `head` dizisinin sonuna `'GitHub'` ekle.
3. Satır dizisinin sonuna, `tr(r.bonus)` ardından `r.github_url ?? ''` ekle.

**Dene:** Başvurular bölümünde "Listeyi CSV indir" düğmesine bas. Son sütun GitHub olmalı.

**Anlat:** Başlık ile değer sırası aynı olmalıdır. `=` ile başlayan metnin Excel'de formül olarak çalışmasını `apps/api/src/common/csv.ts` önler.

### 4. Yalnızca organizatörün görebildiği yeni bir adres (orta)

1. `apps/api/src/applications/review.service.ts`, satır 53, `private async find` üstüne:
   ```ts
   async summary(eventId: string) {
     const rows = await this.db.selectFrom('applications').select(['status', (eb) => eb.fn.countAll<string>().as('n')]).where('event_id', '=', eventId).groupBy('status').execute();
     return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
   }
   ```
2. `apps/api/src/applications/applications.controller.ts`, satır 41, `applications-export` üstüne:
   ```ts
   @EventRoles('organizer') @Get('applications-summary')
   summary(@IdParam('eventId') e: string) { return this.reviews.summary(e); }
   ```

**Dene:** Organizatör olarak bir etkinliğin yönetim sayfasını aç, adresteki kimliği kopyala ve tarayıcıda `/api/events/KİMLİK/applications-summary` adresine git. `{"submitted":15}` benzeri bir yanıt gelir. `katilimci@example.com` ile aynı adres 403, çıkış yapınca 401 döner.

**Anlat:** `@EventRoles` satırını silersen adres organizatöre de kapanır (varsayılan ret). Adres kalıcı olacaksa `npm run docs:matrix` ve `npm run docs:api` ile belgeler yenilenir.

### 5. Aynı takım bir dakika içinde ikinci sürümü teslim edemesin (orta)

**Dosya:** `apps/api/src/jam/games.service.ts`, satır 151-153, `submit`.

1. `const last` sorgusunda yalnızca `select` bölümünü değiştir:
   ```ts
   .select((eb) => [eb.fn.max('version_no').as('n'), eb.fn.max('submitted_at').as('at')])
   ```
2. `MAX_VERSIONS` satırının üstüne:
   ```ts
   if (last?.at && Date.now() - last.at.getTime() < 60_000) throw conflict('too_soon', 'Yeni sürüm için bir dakika bekle.');
   ```

**Dene:** `npm test -- jam` çalıştır (test veritabanını sıfırlar). "eş zamanlı teslimler ayrı sürüm numarası alır" testi artık kalır: aynı anda gelen dört teslimden yalnızca biri geçer, ötekiler 409 alır. Bu, kuralın çalıştığını gösterir. Kural kalıcı olsaydı testi de yeni kurala göre değiştirmek gerekirdi.

**Anlat:** Denetim, `gameOf` oyun satırını kilitledikten sonra yapılır. Kilitten önce yapılsaydı aynı anda gelen iki teslim de geçerdi.

### 6. Takıma slogan alanı ekle (zor, baştan sona)

1. Yeni dosya `apps/api/migrations/015_team_slogan.sql` (015 doluysa sıradaki numara):
   ```sql
   -- Takım sloganı
   ALTER TABLE teams ADD COLUMN slogan text NOT NULL DEFAULT '' CHECK (length(slogan) <= 80);
   ```
2. `npm run db:migrate`, ardından `npm run db:types`. İkincisi çalışmazsa `apps/api/src/db/types.ts` dosyasında `Teams` içine (satır 787 civarı) `slogan: Generated<string>;` yaz.
3. `packages/shared/src/jam.ts`: satır 29, `teamSchema` içine `slogan: text(80).default('')`; satır 35, `TeamSummary` içine `slogan: string;`.
4. `apps/api/src/jam/jam.service.ts`, satır 81, `updateTeam`: `set` içine `slogan: v.slogan`.
5. `apps/api/src/jam/teams.service.ts`, satır 31, `teamSummaries`: dönen nesneye `slogan: t.slogan`.
6. `apps/web/src/pages/team.tsx`: satır 37'de `{t.profile && ...` öncesine `{t.slogan && <p><em>{t.slogan}</em></p>}`; satır 51'de `useForm` değerlerine `slogan: t.slogan`; satır 52'de "Takım adı" alanından sonra `<Field label="Slogan" {...f.field('slogan')} />`.

**Dene:** Mini Jam'de takımı olan bir kampçı hesabıyla (`kampci18@ogrenci.example.com`) takım sayfasını aç, "Takım bilgilerini düzenle" düğmesine bas, sloganı yazıp "Takımı kaydet" de. Slogan sayfanın üstünde görünür.

**Geri al:** `git restore .` yeni dosyayı silmez, migrasyon dosyasını kendin sil. Veritabanında da şunları çalıştır:

```sql
ALTER TABLE teams DROP COLUMN slogan;
DELETE FROM schema_migrations WHERE name = '015_team_slogan.sql';
```

Bunun yerine `npm run db:reset` de olur; o bilgisayardaki bütün verileri siler.

**Anlat:** Sıra hep aynıdır: tablo, tip, ortak şema, servis, ekran. Uzunluk sınırı iki yerdedir; şema anlaşılır mesaj verir, veritabanı son güvencedir.

## Savunma günü

- Site, uçbirimler ve editör önceden açık olsun. Demo hesaplarıyla bir kez giriş yap.
- Değişiklik istendiğinde önce hangi katmanlara dokunacağını söyle, sonra yaz.
- Takılırsan hatayı sesli oku. `npm run typecheck` ve tarayıcının Ağ sekmesi çoğu sorunu gösterir.
- Yapay zekâ kullandığın sorulursa açıkça söyle. Yönerge buna izin veriyor; ölçülen, kodu anlayıp savunabilmendir.
- Bilmediğin bir şey sorulursa uydurma. Dosyayı aç, birlikte oku.
