# shellcheck shell=bash
# Diğer betiklerin ortak parçaları. Tek başına çalıştırılmaz.
set -euo pipefail
KOK="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AYAR="$KOK/deploy/.env"
renk() { if [ -t 1 ]; then printf '\033[%sm%s\033[0m\n' "$1" "$2"; else printf '%s\n' "$2"; fi; }
adim() { renk '1;36' "==> $*"; }
tamam() { renk '1;32' "$*"; }
uyari() { renk '1;33' "$*"; }
dur() { renk '1;31' "HATA: $*" >&2; exit 1; }
dc() { docker compose --project-directory "$KOK/deploy" -f "$KOK/deploy/compose.yml" ${COMPOSE_EK:+-f "$COMPOSE_EK"} --env-file "$AYAR" "$@"; }
kurulu() { [ -f "$AYAR" ] || dur "Önce kurulumu yap: bash deploy/kur.sh"; }
deger() { sed -n "s/^$1='\(.*\)'\$/\1/p" "$AYAR" | tail -1; }
# Uygulama sağlıklı olana kadar bekler (en çok 4 dakika; ilk açılışta tablolar ve örnek veri kurulur).
bekle() {
  local durum tekrar
  for _ in $(seq 1 120); do
    read -r durum tekrar < <(docker inspect -f '{{.State.Health.Status}} {{.RestartCount}}' "$(dc ps -qa app)" 2>/dev/null || true) || true
    [ "${durum:-}" = healthy ] && return 0
    # Üst üste kapanan sürüm beklenmez.
    [ "${tekrar:-0}" -ge 4 ] && return 1
    sleep 2
  done
  return 1
}
