# Yetki matrisi

Bu dosya `npm run docs:matrix` ile koddan üretilir, elle düzenlenmez.

Etkinlik rolleri yalnızca verildikleri etkinlikte geçerlidir: başka bir etkinliğin organizatörü 101 etkinlik uç noktasının hiçbirine erişemez. Kuralı tanımlanmamış uç nokta herkese kapalıdır.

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
| GET | `/api/admin/faculties` |  |  | ✓ |  |  |  |  |  |  |
| POST | `/api/admin/faculties` |  |  | ✓ |  |  |  |  |  |  |
| POST | `/api/admin/departments` |  |  | ✓ |  |  |  |  |  |  |
| PATCH | `/api/admin/faculties/:facultyId` |  |  | ✓ |  |  |  |  |  |  |
| PATCH | `/api/admin/departments/:departmentId` |  |  | ✓ |  |  |  |  |  |  |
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
| PUT | `/api/events/:eventId/theme` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/images/:slot` |  |  | ✓ | ✓ |  |  |  |  |  |
| DELETE | `/api/events/:eventId/images/:slot` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/faqs` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/settings` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/application-fields` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/application-fields` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/criteria/:scope` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/criteria/:scope` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/emails` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/emails/:emailId/retry` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/my-applications` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/application-form` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/events/:eventId/my-application` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PUT | `/api/events/:eventId/my-application` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| DELETE | `/api/events/:eventId/my-application` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/my-application/transcript` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/events/:eventId/my-invitation` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/applications` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/applications-export` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/applications/:applicationId` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/applications/:applicationId/transcript` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/applications/:applicationId/github` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/applications/:applicationId/review` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/applications/:applicationId/verification` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/applications/:applicationId/decision` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/selection` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/selection` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/public/files/:fileId` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/trainings` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| POST | `/api/events/:eventId/trainings` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/trainings/:trainingId` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| PATCH | `/api/events/:eventId/trainings/:trainingId` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/trainings/:trainingId/cancel` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/trainings/:trainingId/materials` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| DELETE | `/api/events/:eventId/trainings/:trainingId/materials/:materialId` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| GET | `/api/events/:eventId/trainings/:trainingId/materials/:materialId/file` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| POST | `/api/events/:eventId/trainings/:trainingId/questions` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/trainings/:trainingId/questions/:questionId/answers` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| DELETE | `/api/events/:eventId/trainings/:trainingId/questions/:questionId` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| PUT | `/api/events/:eventId/trainings/:trainingId/rating` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/trainings/:trainingId/sessions` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| GET | `/api/events/:eventId/attendance` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/attendance-export` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/my-attendance` |  |  |  |  |  |  |  | ✓ |  |
| GET | `/api/events/:eventId/sessions/:sessionId` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| POST | `/api/events/:eventId/sessions/:sessionId/qr` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| PUT | `/api/events/:eventId/sessions/:sessionId/records/:userId` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| POST | `/api/attendance/check-in` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/fees` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/fees-export` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/fee-rates` |  |  | ✓ | ✓ |  |  |  |  |  |
| DELETE | `/api/events/:eventId/fee-rates/:rateId` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/my-earnings` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| PUT | `/api/events/:eventId/earnings/:earningId/actual` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| POST | `/api/events/:eventId/earnings/:earningId/approve` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/earnings/:earningId/payment` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/earnings/:earningId/adjust` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/my-creative` |  |  |  |  |  |  |  | ✓ |  |
| PUT | `/api/events/:eventId/my-creative` |  |  |  |  |  |  |  | ✓ |  |
| GET | `/api/events/:eventId/creative-progress` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/leave` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/participants/:userId/remove` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/teams` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| GET | `/api/events/:eventId/teams-admin` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/teams-generate` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/teams-apply` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/teams-move` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/teams` |  |  | ✓ | ✓ |  |  |  |  |  |
| DELETE | `/api/events/:eventId/teams/:teamId` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/jam` |  |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |  |
| PUT | `/api/events/:eventId/jam-theme` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/extensions` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/jam-progress` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/support` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| PATCH | `/api/events/:eventId/support/:requestId` |  |  | ✓ | ✓ | ✓ | ✓ |  |  |  |
| GET | `/api/events/:eventId/teams/:teamId` |  |  | ✓ | ✓ | ✓ | ✓ |  | ✓ |  |
| PATCH | `/api/events/:eventId/teams/:teamId` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/logo` |  |  |  |  |  |  |  | ✓ |  |
| PUT | `/api/events/:eventId/teams/:teamId/members/:memberId` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/tasks` |  |  |  |  |  |  |  | ✓ |  |
| PUT | `/api/events/:eventId/teams/:teamId/tasks/:taskId` |  |  |  |  |  |  |  | ✓ |  |
| DELETE | `/api/events/:eventId/teams/:teamId/tasks/:taskId` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/devlogs` |  |  |  |  |  |  |  | ✓ |  |
| DELETE | `/api/events/:eventId/teams/:teamId/devlogs/:devlogId` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/support` |  |  |  |  |  |  |  | ✓ |  |
| PUT | `/api/events/:eventId/teams/:teamId/game` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/game/cover` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/game/screenshots` |  |  |  |  |  |  |  | ✓ |  |
| DELETE | `/api/events/:eventId/teams/:teamId/game/screenshots/:fileId` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/submissions` |  |  |  |  |  |  |  | ✓ |  |
| POST | `/api/events/:eventId/teams/:teamId/submissions/:submissionId/final` |  |  |  |  |  |  |  | ✓ |  |
| PUT | `/api/events/:eventId/games/:gameId/published` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/submissions/:submissionId/file` |  |  | ✓ | ✓ |  |  | ✓ | ✓ |  |
| GET | `/api/events/:eventId/submissions/:submissionId/play` |  |  | ✓ | ✓ |  |  | ✓ | ✓ |  |
| GET | `/api/public/events/:slug/games` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/events/:slug/games/:gameSlug` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/games/:gameId/file` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/games/:gameId/play` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/events/:slug/results` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/public/events/:slug/vote` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST | `/api/events/:eventId/vote` |  | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| GET | `/api/events/:eventId/jury/games` |  |  |  |  |  |  | ✓ |  |  |
| GET | `/api/events/:eventId/jury/games/:gameId` |  |  |  |  |  |  | ✓ |  |  |
| PUT | `/api/events/:eventId/jury/games/:gameId` |  |  |  |  |  |  | ✓ |  |  |
| GET | `/api/events/:eventId/jury-progress` |  |  | ✓ | ✓ |  |  |  |  |  |
| GET | `/api/events/:eventId/results` |  |  | ✓ | ✓ |  |  |  |  |  |
| PUT | `/api/events/:eventId/awards` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/results` |  |  | ✓ | ✓ |  |  |  |  |  |
| POST | `/api/events/:eventId/results/finalize` |  |  | ✓ | ✓ |  |  |  |  |  |

## Matriste görünmeyen ek kurallar

- Kişi yalnızca kendi profilini, şifresini ve oturumlarını yönetir.
- Organizatör rolünü yalnızca sistem yöneticisi verir veya geri alır.
- Etkinliği arşivden yalnızca sistem yöneticisi, gerekçe yazarak çıkarır.
- Taslak etkinliğin sayfasını yalnızca organizatörü ve sistem yöneticisi görür; diğerleri "bulunamadı" yanıtı alır.
- Sistem yöneticisi kendi hesabını kapatamaz ve kendi yetkisini değiştiremez.
- `GET /api/events` yalnızca kişinin görevli olduğu etkinlikleri döndürür.
