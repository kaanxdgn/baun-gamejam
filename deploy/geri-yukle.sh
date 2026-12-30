#!/usr/bin/env bash
# Bir yedeği yeni ve boş bir veritabanına yükler, doğrulanırsa siteyi ona geçirir. Eski veritabanı silinmez.
# Kullanım: bash deploy/geri-yukle.sh yedekler/yedek-2027-01-05-00-30-00
. "$(dirname "$0")/ortak.sh"
kurulu
cd "$KOK" || exit 1
if [ $# -ne 1 ]; then echo "Hangi yedek? Örnek: bash deploy/geri-yukle.sh yedekler/<ad>"; echo "Var olan yedekler:"; ls -1 yedekler; exit 1; fi
ad="$(basename "$1")"; [ -f "yedekler/$ad/liste.json" ] || dur "Yedek bulunamadı: yedekler/$ad"
yeni="gamejam_$(date +%Y%m%d_%H%M%S)"; eski="$(deger VERITABANI)"
adim "Uygulama durduruluyor"
dc --progress quiet stop app
geri_ac() { dc exec -T db dropdb -U gamejam --if-exists "$yeni" || true; dc --progress quiet up -d app; }
adim "Yedek yeni veritabanına yükleniyor: $yeni"
dc exec -T db createdb -U gamejam "$yeni" || { geri_ac; dur "Yeni veritabanı açılamadı. Site eski veritabanıyla yeniden açıldı. Bakmak için: docker logs gamejam-db-1 --tail 30"; }
if ! dc run --rm --no-deps -T -e RESTORE_DATABASE_URL="postgres://gamejam:$(deger DB_SIFRE)@db:5432/$yeni" app node apps/api/dist/src/tools/restore.js "/yedekler/$ad"; then geri_ac; dur "Yedek yüklenemedi. Site eski veritabanıyla yeniden açıldı."; fi
sed -i "s/^VERITABANI=.*/VERITABANI='$yeni'/" "$AYAR"
dc --progress quiet up -d app
bekle || dur "Uygulama açılmadı. Eski veritabanına dönmek için deploy/.env içinde VERITABANI='$eski' yaz, sonra şunu çalıştır: bash deploy/kur.sh"
tamam "Site yedekteki haline döndü. Eski veritabanı duruyor: $eski"
