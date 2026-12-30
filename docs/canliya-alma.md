# Canlıya alma (VPS)

Uygulama, veritabanı ve HTTPS tek sunucuda, Docker içinde çalışır. Sunucudaki işlerin hepsi `deploy/` klasöründeki betiklerle yapılır. Sunucu kiralamadan yayınlamak için: [Render](canliya-alma-render.md).

```mermaid
flowchart LR
  Z[Ziyaretçi] -- HTTPS 443 --> C[Caddy: sertifika ve yönlendirme]
  C -- iç ağ --> A[Uygulama: Node.js]
  A -- iç ağ --> D[(PostgreSQL 16)]
  A --> F[(Yüklenen dosyalar)]
  A -- SMTP 587 --> M[E-posta servisi]
```

## 1. Gerekenler

| Ne | Özellik |
|---|---|
| VPS | Ubuntu 24.04, 2 işlemci, 4 GB bellek, 40 GB disk, bir IPv4 adresi, root erişimi. 2 GB bellekle de çalışır, derleme yavaşlar |
| Alan adı | HTTPS için zorunludur; IP adresiyle kurulmaz. Ücretli alan adı şart değildir, duckdns.org ücretsiz ad verir |
| E-posta | Gmail uygulama şifresi (2 Adımlı Doğrulama açık hesapta https://myaccount.google.com/apppasswords) veya Brevo gibi bir SMTP hesabı. Sonradan da eklenebilir |

## 2. SSH anahtarı (kendi bilgisayarında)

```bash
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519
pbcopy < ~/.ssh/id_ed25519.pub
```

İkinci komut açık anahtarı panoya kopyalar. VPS'i oluştururken **SSH key** alanına yapıştır. Alan yoksa sunucu açıldıktan sonra `ssh-copy-id root@SUNUCU_IP` çalıştır. `.pub` ile bitmeyen dosya gizlidir, kimseye verilmez.

## 3. Alan adı

Alan adı panelinde bir **A** kaydı aç, değer olarak sunucunun IPv4 adresini yaz. **AAAA** kaydı ekleme. Kayıt yayılınca şu komut sunucunun adresini gösterir:

```bash
dig +short ALAN_ADIN
```

## 4. Kurulum

Sunucuya bağlan:

```bash
ssh root@SUNUCU_IP
```

Sunucu `ubuntu` kullanıcısı verdiyse onunla bağlanıp `sudo -i` yaz. Sonra:

```bash
apt-get update && apt-get install -y git
git clone https://github.com/kaanxdgn/baun-gamejam.git /opt/gamejam
bash /opt/gamejam/deploy/kur.sh
```

Betik alan adını, demo hesaplarının şifresini ve istersen SMTP bilgilerini sorar. Kalan her şeyi kendisi yapar: Docker, güvenlik duvarı, otomatik güvenlik güncellemeleri, gizli anahtarlar, HTTPS sertifikası, gece yedeği. Yarıda kalırsa yeniden çalıştırılabilir; var olan ayarlar ve veriler korunur.

Örnek etkinliklerin tarihleri kurulum gününe göre yazılır: Mini Jam'in sonuçları 24 gün sonra açıklanır, Güz Oyun Kampı'nın eğitimi 26, Kış Game Jam'in başvurusu 40 gün daha sürer. Teslimden çok önce kurduysan bu tarihleri etkinliğin yönetim ekranından ileri al.

Demo şifresi bilgisayarındakinden farklı olmalıdır. Sonradan değiştirmek var olan hesapların şifresini değiştirmez.

E-postayı sonradan ayarlamak için: `bash /opt/gamejam/deploy/kur.sh eposta`. Bilgileri sorar ve bir deneme e-postası gönderir. Kişisel Gmail günde yaklaşık 500 alıcıyla sınırlıdır; büyük duyurular için Brevo gibi bir servis kullan.

## 5. Şifreyle girişi kapat

Önce yeni bir pencerede `ssh root@SUNUCU_IP` ile **şifre sorulmadan** girebildiğini doğrula. Giremiyorsan bu adımı yapma, sunucuya erişimin kesilir.

```bash
printf 'PasswordAuthentication no\n' > /etc/ssh/sshd_config.d/00-gamejam.conf
sshd -t && systemctl reload ssh
```

## 6. Denetim

- `https://ALAN_ADIN/api/health` açılıyor mu?
- `http://` adresi `https://` adresine gidiyor mu?
- Demo hesaplarıyla giriş yapılıyor, Mini Jam'deki tarayıcı oyunu açılıyor mu?
- "Şifremi unuttum" e-postası geliyor mu? Kendi e-postanla bir hesap gerekir (Yönetim > Kullanıcılar).
- GitHub'daki **Actions** sekmesinde iki iş de yeşil mi?

## Güncelleme

`main` dalına gönderilen her değişiklik kendiliğinden yayına alınır:

1. Bilgisayarında değişikliği yap, commit et, `git push`.
2. GitHub Actions testleri çalıştırır.
3. Sunucu iki dakikada bir GitHub'a bakar. Testler geçtiyse yedek alır, yeni sürümü derler ve yayına koyar. Testler geçmezse site değişmez.

Sunucu yalnızca herkese açık depoyu okur; GitHub'a sunucu şifresi veya anahtarı konmaz. Ne yaptığını görmek için (sunucuda): `journalctl -u gamejam-otomatik -n 40 --no-pager`. Durdurmak: `systemctl disable --now gamejam-otomatik.timer`. Açılmayan bir sürüm yeniden denenmez, düzeltmeyi yeni commit olarak gönder.

Testleri beklemeden elle güncellemek için kendi bilgisayarından:

```bash
ssh root@SUNUCU_IP bash /opt/gamejam/deploy/guncelle.sh
```

Betik önce yedek alır, yeni sürümü derler ve yayına koyar. Site çökmüşse yedek alınamaz ve betik durur; o durumda komutun başına `YEDEKSIZ=1` ekle (`ssh root@SUNUCU_IP YEDEKSIZ=1 bash /opt/gamejam/deploy/guncelle.sh`). Derleme bozuksa site hiç değişmez; yeni sürüm açılmazsa önceki sürüm geri gelir. Migrasyonlar geri alınmaz, veri bozulduysa yedekten dönülür.

## Yedek

Her gece 03.30'da `/opt/gamejam/yedekler` klasörüne yedek alınır; son 7 gün ve son 4 pazar saklanır. Yedekler aynı sunucudadır, bu yüzden haftada bir kendi bilgisayarına kopyala:

```bash
scp -r root@SUNUCU_IP:/opt/gamejam/yedekler ~/gamejam-yedekleri
```

Yedekler kişisel veri içerir, şifreli diskte tutulur. Elle yedek ve geri dönüş (sunucuda):

```bash
bash /opt/gamejam/deploy/yedekle.sh
bash /opt/gamejam/deploy/geri-yukle.sh yedekler/YEDEK_ADI
```

Geri dönüş yedeği yeni bir veritabanına yükler, doğrular ve siteyi ona geçirir. Eski veritabanı silinmez.

## Sorun olursa

| Belirti | Bak |
|---|---|
| Site açılmıyor | `docker ps` üç parçayı da göstermeli: web, app, db |
| Sertifika alınamıyor | `docker logs gamejam-web-1 --tail 30`. Çoğunlukla A kaydı yanlıştır veya sağlayıcının panelinde 80 ve 443 kapalıdır |
| Sunucu hatası | `docker logs gamejam-app-1 --tail 50` |
| Disk doldu | `df -h`, sonra `docker system prune` (veriler silinmez; `--volumes` ekleme) |
| Yeniden başlatma | `docker restart gamejam-app-1`. Sunucu yeniden başlayınca site kendiliğinden açılır |

`docker compose down -v` veritabanını ve dosyaları siler, kullanma.

## Aynı sunucuda başka site

80 ve 443 kapılarını bu projenin Caddy'si kullanır. Başka bir site kendi klasöründe (ör. `/opt/staj`) ve kendi veritabanıyla çalışır, `siteler` Docker ağına bağlanır, adresini `/opt/siteler/AD.caddy` dosyasıyla bildirir. Dosyayı ekledikten sonra: `docker exec gamejam-web-1 caddy reload --config /etc/caddy/Caddyfile`.

## Güvenlik

- Dışarıya yalnızca SSH, 80 ve 443 açıktır. Veritabanı internete çıkışı olmayan iç ağdadır.
- Uygulama root olmayan kullanıcıyla, yazılamayan dosya sisteminde çalışır.
- Ayarlar ve anahtarlar yalnızca sunucudaki `deploy/.env` dosyasındadır; root dışında okunamaz, depoya girmez.
- Şifre denemeleri hem uygulamada hem SSH'te (fail2ban) sınırlanır.
- Gerçek öğrenci başvurusu alınacaksa sunucunun ülkesi ve saklama süreleri için üniversitenin KVKK birimine danışılır.
