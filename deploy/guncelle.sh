#!/usr/bin/env bash
# GitHub'daki main dalını (veya HEDEF ile verilen commit'i) yayına alır. Önce yedek alır; yeni sürüm açılmazsa eskisine döner.
. "$(dirname "$0")/ortak.sh"
kurulu
cd "$KOK" || exit 1
exec 8>"$KOK/deploy/.kilit"; flock -n 8 || dur "Şu anda başka bir güncelleme sürüyor. Birkaç dakika sonra yeniden dene."
[ -z "$(git status --porcelain --untracked-files=no)" ] || dur "Sunucudaki kod elle değiştirilmiş. Değişikliği bilgisayarında yapıp GitHub'a gönder. Bakmak için: git status"
if [ "${YEDEKSIZ:-0}" = 1 ]; then uyari "Yedek alınmadan güncelleniyor."
else
  adim "Yedek alınıyor"
  bash deploy/yedekle.sh || dur "Yedek alınamadı, site değişmedi. Site çöktüğü için alınamıyorsa yedeksiz güncelle: YEDEKSIZ=1 bash deploy/guncelle.sh"
fi
eski="$(git rev-parse HEAD)"
adim "Yeni sürüm indiriliyor"
git fetch -q origin main
git merge -q --ff-only "${HEDEF:-origin/main}"
docker tag gamejam-app:guncel gamejam-app:onceki
adim "Derleniyor"
if ! dc build app; then git reset -q --hard "$eski"; dur "Derleme başarısız. Site eski sürümle çalışmaya devam ediyor."; fi
adim "Yayına alınıyor"
dc --progress quiet up -d
if bekle; then
  dc exec -T web caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || true
  docker image prune -f >/dev/null
  tamam "Güncellendi: $(git log -1 --format='%h %s')"
else
  dc logs --tail 40 app
  uyari "Yeni sürüm açılmadı, önceki sürüme dönülüyor."
  git reset -q --hard "$eski"; docker tag gamejam-app:onceki gamejam-app:guncel; dc --progress quiet up -d
  if bekle; then dur "Önceki sürüm yeniden yayında. Yukarıdaki hatayı düzeltip yeniden dene."; else dur "Önceki sürüm de açılmadı. Yedekten dönmek için: bash deploy/geri-yukle.sh"; fi
fi
