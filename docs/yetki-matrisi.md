# Yetki matrisi

Bu dosya `npm run docs:matrix` ile koddan üretilir, elle düzenlenmez.

Etkinlik rolleri yalnızca verildikleri etkinlikte geçerlidir: başka bir etkinliğin organizatörü 7 etkinlik uç noktasının hiçbirine erişemez. Kuralı tanımlanmamış uç nokta herkese kapalıdır.

| Yöntem | Adres | Ziyaretçi | Rolsüz hesap | Sistem yöneticisi | Organizatör | Eğitmen | Yardımcı eğitmen | Jüri | Katılımcı | Başvuru sahibi |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| GET | `/api/health` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/register` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/forgot-password` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/complete-token` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/login` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/logout` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/auth/change-password` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/auth/me` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PATCH | `/api/auth/profile` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/auth/sessions` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| DELETE | `/api/auth/sessions/:sessionId` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/admin/users` |  |  | ✓ |  |  |  |  |  |  |
| POST | `/api/admin/users` |  |  | ✓ |  |  |  |  |  |  |
| PATCH | `/api/admin/users/:userId/status` |  |  | ✓ |  |  |  |  |  |  |
| DELETE | `/api/admin/users/:userId/sessions` |  |  | ✓ |  |  |  |  |  |  |
| PUT | `/api/admin/users/:userId/admin` |  |  | ✓ |  |  |  |  |  |  |
| DELETE | `/api/admin/users/:userId/admin` |  |  | ✓ |  |  |  |  |  |  |
| GET | `/api/admin/audit` |  |  | ✓ |  |  |  |  |  |  |
| GET | `/api/admin/settings` |  |  | ✓ |  |  |  |  |  |  |
| PUT | `/api/admin/settings` |  |  | ✓ |  |  |  |  |  |  |
| GET | `/api/admin/emails` |  |  | ✓ |  |  |  |  |  |  |
| POST | `/api/admin/emails/:emailId/retry` |  |  | ✓ |  |  |  |  |  |  |
| GET | `/api/public/events` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/events/:slug` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/events` |  |  | ✓ |  |  |  |  |  |  |
| GET | `/api/events/:eventId` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ |  |  |
| PATCH | `/api/events/:eventId` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/status` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/roles` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/roles` |  |  | ✓ | ✓ |  |  |  |  |  |
| DELETE | `/api/events/:eventId/roles/:roleId` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/audit` |  |  | ✓ | ✓ |  |  |  |  |  |

## Matriste görünmeyen ek kurallar

- Kişi yalnızca kendi profilini, şifresini ve oturumlarını yönetir.
- Organizatör rolünü yalnızca sistem yöneticisi verir veya geri alır.
- Etkinliği arşivden yalnızca sistem yöneticisi, gerekçe yazarak çıkarır.
- Taslak etkinliğin sayfasını yalnızca organizatörü ve sistem yöneticisi görür; diğerleri "bulunamadı" yanıtı alır.
- Sistem yöneticisi kendi hesabını kapatamaz ve kendi yetkisini değiştiremez.
- `GET /api/events` yalnızca kişinin görevli olduğu etkinlikleri döndürür.
