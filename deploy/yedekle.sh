#!/usr/bin/env bash
# Yedek alır, eskileri siler: son 7 günün hepsi, son 4 haftanın pazar yedekleri kalır.
. "$(dirname "$0")/ortak.sh"
kurulu
dc exec -T app node apps/api/dist/src/tools/backup.js /yedekler
simdi="$(date +%s)"
for y in "$KOK"/yedekler/yedek-*; do
  [ -d "$y" ] || continue
  gun="$(basename "$y" | cut -c7-16)"; an="$(date -d "$gun" +%s 2>/dev/null)" || continue
  yas=$(((simdi - an) / 86400))
  if [ "$yas" -gt 28 ] || { [ "$yas" -gt 7 ] && [ "$(date -d "$gun" +%u)" != 7 ]; }; then rm -rf "$y"; echo "Eski yedek silindi: $(basename "$y")"; fi
done
