#!/usr/bin/env bash
# VPS'e ilk kurulum. Ubuntu'da root olarak çalıştırılır: bash deploy/kur.sh
# Yeniden çalıştırmak güvenlidir: var olan ayarlar ve veriler korunur. E-postayı sonradan ayarlamak için: bash deploy/kur.sh eposta
. "$(dirname "$0")/ortak.sh"
[ "$(id -u)" = 0 ] || dur "root olarak çalıştır: sudo bash deploy/kur.sh"
. /etc/os-release
[ "${ID:-}" = ubuntu ] || dur "Bu betik Ubuntu içindir (22.04, 24.04 veya yenisi). Sende: ${PRETTY_NAME:-bilinmiyor}"

sor() { local y; read -r -p "$1" y </dev/tty; printf '%s' "$y"; }
gizli() { local y; read -r -s -p "$1" y </dev/tty; printf '\n' >/dev/tty; printf '%s' "$y"; }
evet() { case "$(sor "$1 (e/h): ")" in e|E|evet|Evet) return 0 ;; *) return 1 ;; esac; }
url_kodla() { local LC_ALL=C s="$1" i c; for ((i = 0; i < ${#s}; i++)); do c="${s:i:1}"; case "$c" in [a-zA-Z0-9._~-]) printf '%s' "$c" ;; *) printf '%%%02X' "'$c" ;; esac; done; }
adres_sor() { local a; while :; do a="$(sor "$1")"; [[ "$a" =~ ^[^\ \'\"\<\>@]+@[^\ \'\"\<\>@]+\.[a-zA-Z]+$ ]] && break; uyari "Geçerli bir e-posta adresi yaz." >/dev/tty; done; printf '%s' "$a"; }
eposta_sor() {
  local sunucu kullanici anahtar gonderen
  if [ "$(sor 'E-postalar nereden gitsin? 1) Gmail  2) Brevo veya başka SMTP: ')" = 2 ]; then
    sunucu="$(sor 'SMTP sunucusu [smtp-relay.brevo.com]: ')"; kullanici="$(sor 'SMTP kullanıcı adı: ')"; anahtar="$(gizli 'SMTP anahtarı (yazarken görünmez): ')"; gonderen="$(adres_sor 'Gönderen adres (doğruladığın adres): ')"
  else
    sunucu=smtp.gmail.com; gonderen="$(adres_sor 'Gmail adresi: ')"; kullanici="$gonderen"
    while :; do anahtar="$(gizli 'Uygulama şifresi (16 harf, yazarken görünmez): ' | tr -d ' ')"; [[ "$anahtar" =~ ^[a-zA-Z]{16}$ ]] && break; uyari "16 harf olmalı. Normal Gmail şifren değil: https://myaccount.google.com/apppasswords"; done
  fi
  SMTP_URL="smtp://$(url_kodla "$kullanici"):$(url_kodla "$anahtar")@${sunucu:-smtp-relay.brevo.com}:587"; MAIL_FROM="BAUN Game Jam <$gonderen>"
}

# bash deploy/kur.sh eposta: yalnızca e-posta ayarını değiştirir.
if [ "${1:-}" = eposta ]; then
  kurulu; eposta_sor
  yeni="$(grep -vE '^(SMTP_URL|MAIL_FROM)=' "$AYAR")"
  ( umask 077; printf "%s\nSMTP_URL='%s'\nMAIL_FROM='%s'\n" "$yeni" "$SMTP_URL" "$MAIL_FROM" >"$AYAR" )
  dc --progress quiet up -d app; bekle || dur "Uygulama açılamadı: docker logs gamejam-app-1 --tail 40"
  dc exec -T app node apps/api/dist/src/tools/mail-setup.js --dene "$(adres_sor 'Deneme e-postası kime gitsin?: ')" || dur "Ayar yazıldı ama deneme gönderilemedi. Bilgileri düzeltmek için yeniden çalıştır: bash deploy/kur.sh eposta"
  tamam "E-posta ayarlandı."; exit 0
fi

if [ ! -f "$AYAR" ]; then
  adim "Ayarlar"
  while :; do
    ALAN_ADI="$(sor 'Alan adı (ör. gamejam.example.com): ' | tr -d ' ' | tr '[:upper:]' '[:lower:]' | sed -E 's#^https?://##; s#/.*$##')"
    [[ "$ALAN_ADI" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] && break
    uyari "Bu bir alan adına benzemiyor. IP adresi olmaz, HTTPS için ad gerekir."
  done
  SEED_DEMO=0; SEED_PASSWORD=''
  if evet "Örnek etkinlikler ve demo hesapları eklensin mi? Teslim için gerekir"; then
    SEED_DEMO=1
    while :; do
      SEED_PASSWORD="$(gizli 'Demo hesaplarının ortak şifresi (en az 10 karakter, yazarken görünmez): ')"
      if [ "${#SEED_PASSWORD}" -lt 10 ]; then uyari "En az 10 karakter olmalı."; continue; fi
      case "$SEED_PASSWORD" in *"'"*|*'\'*) uyari "Tek tırnak ve ters bölü kullanma."; continue ;; esac
      [ "$(gizli 'Bir daha yaz: ')" = "$SEED_PASSWORD" ] && break
      uyari "İkisi aynı değil."
    done
  fi
  SMTP_URL=kapali; MAIL_FROM='BAUN Game Jam <noreply@example.com>'
  if evet "E-posta gönderimi şimdi ayarlansın mı? Gmail uygulama şifren veya SMTP bilgilerin hazırsa evet de"; then eposta_sor; fi
  ( umask 077; cat >"$AYAR" <<AYARLAR
# kur.sh üretti. Gizlidir: paylaşma, depoya ekleme.
ALAN_ADI='$ALAN_ADI'
VERITABANI='gamejam'
DB_SIFRE='$(openssl rand -hex 24)'
APP_SECRET='$(openssl rand -hex 32)'
SEED_DEMO='$SEED_DEMO'
SEED_PASSWORD='$SEED_PASSWORD'
SMTP_URL='$SMTP_URL'
MAIL_FROM='$MAIL_FROM'
AYARLAR
  )
  tamam "Ayarlar deploy/.env dosyasına yazıldı."
else
  tamam "Var olan ayarlar kullanılıyor (deploy/.env)."
fi

adim "Paketler ve güvenlik güncellemeleri"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
apt-get update -q
apt-get install -y -q ca-certificates curl git openssl python3 ufw fail2ban unattended-upgrades
if ! docker compose version >/dev/null 2>&1; then apt-get install -y -q docker.io docker-compose-v2 docker-buildx; fi
systemctl enable --now docker fail2ban
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' >/etc/apt/apt.conf.d/20auto-upgrades

# Derleme yaklaşık 2 GB bellek ister; küçük sunucuda takas alanı açılır.
if [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 3500 ] && [ -z "$(swapon --noheadings --show)" ]; then
  adim "2 GB takas alanı"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
fi

adim "Güvenlik duvarı: yalnızca SSH, 80 ve 443 açık"
# Şu an bağlı olunan SSH kapısı da açılır, sunucuyla bağlantı kopmaz.
for kapi in $( { sshd -T 2>/dev/null | awk '/^port /{print $2}'; printf '%s\n' "${SSH_CONNECTION:-}" | awk '{print $4}'; echo 22; } | sort -un); do ufw allow "$kapi/tcp" >/dev/null; done
ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null

ALAN_ADI="$(deger ALAN_ADI)"
adim "Alan adı denetimi"
adres="$(getent ahostsv4 "$ALAN_ADI" | awk 'NR==1{print $1}' || true)"
benim="$(ip -4 -o addr show scope global | awk '{sub(/\/.*/, "", $4); print $4}') $(curl -4 -fsS -m 8 https://api.ipify.org 2>/dev/null || true)"
if [ -n "$adres" ] && printf '%s\n' $benim | grep -qxF "$adres"; then tamam "$ALAN_ADI bu sunucuyu gösteriyor ($adres)."
else
  uyari "$ALAN_ADI şu an ${adres:-hiçbir yeri} gösteriyor. Alan adı panelinde A kaydını bu sunucunun IP adresine yönlendir."
  uyari "Kayıt yayılmadan HTTPS sertifikası alınamaz. Kurulum sürebilir, sertifika kayıt düzelince kendiliğinden alınır."
  evet "Yine de devam edilsin mi" || dur "A kaydını düzeltince yeniden çalıştır: bash deploy/kur.sh"
fi

adim "Uygulama derleniyor (birkaç dakika sürer)"
install -d -m 700 -o 1000 -g 1000 "$KOK/yedekler"
dc build
adim "Başlatılıyor"
dc --progress quiet up -d
bekle || { dc logs --tail 40 app; dur "Uygulama açılamadı. Yukarıdaki son satırlara bak."; }

adim "Her gece 03.30'da yedek"
cat >/etc/systemd/system/gamejam-yedek.service <<BIRIM
[Unit]
Description=Game Jam yedegi
After=docker.service
[Service]
Type=oneshot
ExecStart=/bin/bash $KOK/deploy/yedekle.sh
BIRIM
cat >/etc/systemd/system/gamejam-yedek.timer <<'BIRIM'
[Unit]
Description=Game Jam gece yedegi
[Timer]
OnCalendar=*-*-* 03:30:00 Europe/Istanbul
Persistent=true
[Install]
WantedBy=timers.target
BIRIM
systemctl daemon-reload
systemctl enable --now gamejam-yedek.timer

adim "GitHub'a gönderilen değişiklikler kendiliğinden yayına alınır"
cat >/etc/systemd/system/gamejam-otomatik.service <<BIRIM
[Unit]
Description=Game Jam otomatik guncelleme
After=docker.service network-online.target
Wants=network-online.target
[Service]
Type=oneshot
Environment=HOME=/root
TimeoutStartSec=45min
ExecStart=/bin/bash $KOK/deploy/otomatik.sh
BIRIM
cat >/etc/systemd/system/gamejam-otomatik.timer <<'BIRIM'
[Unit]
Description=Game Jam otomatik guncelleme denetimi
[Timer]
OnBootSec=2min
OnUnitInactiveSec=2min
[Install]
WantedBy=timers.target
BIRIM
systemctl daemon-reload
systemctl enable --now gamejam-otomatik.timer

adim "HTTPS denetimi"
for _ in $(seq 1 30); do if curl -fsS -m 5 ${CURL_EK:-} "https://$ALAN_ADI/api/health" >/dev/null 2>&1; then acik=1; break; fi; sleep 3; done
if [ "${acik:-0}" = 1 ]; then tamam "Hazır: https://$ALAN_ADI"
else uyari "Uygulama çalışıyor ama https://$ALAN_ADI henüz açılmıyor. A kaydını denetle, sonra şuna bak: docker logs gamejam-web-1 --tail 30"; fi
