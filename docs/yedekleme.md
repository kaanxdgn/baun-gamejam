# Yedekleme ve geri yükleme

## Ne yedeklenir?

`npm run backup` tek klasör oluşturur:

| Dosya | İçerik |
|---|---|
| `veritabani.dump` | `pg_dump` çıktısı. `STORAGE=database` ise yüklenen dosyalar da bunun içindedir |
| `dosyalar/` | `STORAGE=disk` iken yüklenen dosyalar |
| `liste.json` | Tablo başına satır sayısı ve her dosyanın SHA-256 özeti |

Açılmış oyun klasörleri yedeğe girmez, ZIP'ten yeniden üretilir.

Bilgisayarda sunucuyla aynı sürüm `pg_dump` yoksa araç Docker'dakini kullanır. Bu yüzden Docker Desktop açık olmalıdır.

## Yedek alma

```
npm run backup
npm run backup -- /baska/klasor
```

Göreli yol proje klasörüne göre okunur. Varsayılan yer `apps/api/var/yedekler` klasörüdür ve depoya girmez. Yedek site çalışırken alınabilir; döküm ve satır sayıları aynı anı gösterir. Canlı veritabanını yedeklemek için `DATABASE_URL` değerini yalnızca o komut için ver:

```
DATABASE_URL="<canlı bağlantı>" npm run backup
```

## Geri yükleme

Hedef boş olmalıdır; araç dolu veritabanının üzerine yazmaz. Bu bilgisayardaki Docker'da boş bir veritabanı açıp yüklemek için:

```
docker compose exec db createdb -U gamejam gamejam_geri
RESTORE_DATABASE_URL=postgres://gamejam:gamejam@localhost:5433/gamejam_geri npm run restore -- apps/api/var/yedekler/YEDEK_ADI
```

Genel biçimi:

```
RESTORE_DATABASE_URL="<yeni ve boş veritabanı>" npm run restore -- <yedek klasörü>
```

Araç önce özetleri denetler, sonra tek transaction içinde yükler ve satır sayılarını karşılaştırır. Bozuk veya eksik yedek yüklenmez. Başarılı olunca uygulamanın `DATABASE_URL` değeri yeni veritabanına çevrilir.

Yedekten dönünce, yedekten sonra silinen hesaplar geri gelir. Silme isteklerinin listesi tutulmalı ve bu hesaplar Yönetim ekranından yeniden silinmelidir. Saklama süresi dolanları saatlik iş kendisi temizler.

## Sıklık

| Zaman | Yapılacak |
|---|---|
| Etkinlik sürerken | Her gün |
| Diğer zamanlar | Haftada bir |
| Migrasyondan, teslim bitişinden ve arşivlemeden hemen önce | Ek yedek |
| Üç ayda bir | Boş veritabanına geri yükleme provası |

Son 7 günlük ve son 4 haftalık yedek saklanır, eskileri silinir. Yedek kişisel veri içerir: şifreli diskte tutulur, depoya veya herkese açık bir yere konmaz. VPS'te yedek her gece kendiliğinden alınır ve eskiler silinir ([ayrıntı](canliya-alma.md#yedek)). Etkinlik sırasında yedeği her gün bilgisayara da kopyala; sunucu kaybolursa oradaki yedekler de kaybolur.

## Prova sonucu

29 Aralık 2026'da VPS betikleri Docker üzerinde denendi: yedek alındı, veri bilerek bozuldu, `geri-yukle.sh` ile dönüldü; bozuk yedek reddedildi ve site eski veritabanıyla açıldı. Aynı deneme GitHub'daki otomatik testlerde her gönderimde yinelenir.

28 Aralık 2026'da örnek veri yüklü üretim kopyasıyla denendi: 72 tablo ve 2.445 satır yedeklendi, boş veritabanına yüklendi, sayılar eşleşti. Yedek 0,5 saniye, geri yükleme 0,7 saniye sürdü; canlı veritabanında ağ yüzünden daha uzun sürer. İkinci yükleme denemesi "hedef boş değil" diyerek durdu. `backup.test.ts` aynı işi diskteki dosyalar ve bozuk yedekle her test çalışmasında yineler.
