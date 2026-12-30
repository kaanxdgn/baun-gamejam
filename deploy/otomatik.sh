#!/usr/bin/env bash
# GitHub'daki main dalını izler: yeni sürümün testleri geçtiyse guncelle.sh ile yayına alır. Zamanlayıcı 2 dakikada bir çalıştırır.
. "$(dirname "$0")/ortak.sh"
kurulu
cd "$KOK" || exit 1
git fetch -q origin main
yeni="$(git rev-parse origin/main)"
[ "$yeni" != "$(git rev-parse HEAD)" ] || exit 0
git merge-base --is-ancestor HEAD "$yeni" || dur "GitHub'daki geçmiş sunucudakinden ayrılmış (push --force?). Otomatik güncelleme yapılmadı."
# Açılmayan sürüm yeniden denenmez; düzeltip yeni commit göndermek gerekir.
son="$KOK/deploy/.son-deneme"
if [ "$(cat "$son" 2>/dev/null || true)" = "$yeni" ]; then exit 0; fi
depo="$(git remote get-url origin | sed -E 's#^(https://github.com/|git@github.com:)##; s#\.git$##')"
durum="$(curl -fsS -m 20 "${GITHUB_API:-https://api.github.com}/repos/$depo/commits/$yeni/check-runs" | python3 -c '
import json, sys
isler = json.load(sys.stdin)["check_runs"]
if not isler or any(i["status"] != "completed" for i in isler): print("bekliyor")
else: print("gecti" if all(i["conclusion"] in ("success", "skipped", "neutral") for i in isler) else "kaldi")')" || dur "GitHub test sonucu okunamadı, sonra yeniden denenecek."
case "$durum" in
  gecti) ;;
  kaldi) uyari "${yeni:0:7}: testler geçmedi, site değiştirilmedi. Bak: https://github.com/$depo/actions"; exit 0 ;;
  *) printf '%s\n' "${yeni:0:7}: testlerin bitmesi bekleniyor."; exit 0 ;;
esac
printf '%s\n' "$yeni" >"$son"
HEDEF="$yeni" bash deploy/guncelle.sh
