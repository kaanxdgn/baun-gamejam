# API belgesi

Bu dosya `npm run docs:api` ile koddan üretilir, elle düzenlenmez. 224 uç noktanın erişim kuralı ve girdi şeması, çalışan uygulamanın kullandığı tanımlardan okunur. Aynı içeriğin araçlarla açılabilen hâli: [openapi.json](openapi.json).

## Ortak kurallar

- Adresler `/api` ile başlar, gövde JSON'dur. Dosya yüklenen uçlar `multipart/form-data` kullanır; varsa diğer alanlar `data` alanında JSON metni olarak gelir.
- Oturum, `HttpOnly` çerezle taşınır. Yazma isteklerinde `GET /api/auth/me` yanıtındaki `csrfToken`, `x-csrf-token` başlığıyla gönderilir.
- Etkinlik rolü yalnızca adresteki `:eventId` için geçerlidir. Sistem yöneticisi, organizatörün yapabildiği her şeyi yapar. Kaynak sahipliği (kendi takımı, kendi puanı, kendi başvurusu) ayrıca denetlenir.
- Sayfalı listeler `page` ve `pageSize` alır; `{ items, total, page, pageSize }` döner.
- Hata biçimi her yerde aynıdır: `{ "error": { "code", "message", "fields", "requestId" } }`. 400 doğrulama, 401 oturum yok, 403 yetki yok, 404 bulunamadı, 409 iş kuralı çakışması, 429 istek sınırı.

## Sağlık

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/health` | Sunucu ve veritabanı çalışıyor mu | Herkes |  |

## Kimlik ve oturum

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `POST /api/auth/register` | Üniversite e-postasıyla kayıt; yanıt hesabın varlığını ele vermez | Herkes | email: metin; fullName: metin (≤120) |
| `POST /api/auth/forgot-password` | Şifre sıfırlama bağlantısı iste | Herkes | email: metin |
| `POST /api/auth/complete-token` | Tek kullanımlık bağlantıyla şifre belirle | Herkes | token: metin (≤200); password: metin (≤128) |
| `POST /api/auth/login` | Giriş yap, oturum çerezi al | Herkes | email: metin; password: metin (≤128) |
| `POST /api/auth/logout` | Oturumu kapat | Giriş yapmış herkes |  |
| `POST /api/auth/change-password` | Şifre değiştir, diğer oturumları kapat | Giriş yapmış herkes | currentPassword: metin (≤128); newPassword: metin (≤128) |
| `GET /api/auth/me` | Oturum bilgisi, roller ve CSRF anahtarı | Herkes |  |
| `PATCH /api/auth/profile` | Profili güncelle | Giriş yapmış herkes | fullName: metin (≤120); phone: metin veya boş; bio: metin (≤1000) veya boş; githubUrl: bağlantı (≤500) veya boş; portfolioUrl: bağlantı (≤500) veya boş |
| `GET /api/auth/sessions` | Açık oturumlar | Giriş yapmış herkes |  |
| `DELETE /api/auth/sessions/:sessionId` | Kendi oturumunu kapat | Giriş yapmış herkes |  |

## Sistem yönetimi

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/admin/users` | Kullanıcıları ara ve listele | Sistem yöneticisi | Sorgu: page: tam sayı; pageSize: tam sayı; search: metin (≤100); status: `pending` / `active` / `disabled`; sort: `created_at` / `full_name` / `email`; dir: `asc` / `desc` |
| `POST /api/admin/users` | Hesap aç, etkinleştirme e-postası gönder | Sistem yöneticisi | email: metin; fullName: metin (≤120) |
| `PATCH /api/admin/users/:userId/status` | Hesabı aç veya kapat | Sistem yöneticisi | status: `active` / `disabled`; reason: metin (≤500) |
| `DELETE /api/admin/users/:userId/sessions` | Kişinin bütün oturumlarını kapat | Sistem yöneticisi |  |
| `PUT /api/admin/users/:userId/admin` | Sistem yöneticisi yap | Sistem yöneticisi |  |
| `DELETE /api/admin/users/:userId/admin` | Yöneticiliği kaldır | Sistem yöneticisi |  |
| `GET /api/admin/audit` | Denetim kayıtları | Sistem yöneticisi | Sorgu: page: tam sayı; pageSize: tam sayı; action: metin (≤60) |
| `GET /api/admin/settings` | Genel ayarlar | Sistem yöneticisi |  |
| `PUT /api/admin/settings` | Genel ayarları kaydet | Sistem yöneticisi | retention: nesne; studentEmailDomains: metin listesi |
| `GET /api/admin/faculties` | Fakülte ve bölümler | Sistem yöneticisi |  |
| `POST /api/admin/faculties` | Fakülte ekle | Sistem yöneticisi | name: metin (≤150) |
| `POST /api/admin/departments` | Bölüm ekle | Sistem yöneticisi | name: metin (≤150); facultyId: kimlik |
| `PATCH /api/admin/faculties/:facultyId` | Fakülteyi listeye al veya çıkar | Sistem yöneticisi | isActive: evet/hayır |
| `PATCH /api/admin/departments/:departmentId` | Bölümü listeye al veya çıkar | Sistem yöneticisi | isActive: evet/hayır |
| `GET /api/admin/emails` | E-posta kuyruğu | Sistem yöneticisi | Sorgu: page: tam sayı; pageSize: tam sayı; filter: `all` / `problem` |
| `POST /api/admin/emails/:emailId/retry` | E-postayı yeniden dene | Sistem yöneticisi |  |

## Etkinlikler

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/public/events` | Yayındaki ve arşivdeki etkinlikler | Herkes |  |
| `GET /api/public/archive` | Arşivde ara | Herkes | Sorgu: q: metin (≤100); year: tam sayı |
| `GET /api/public/events/:slug` | Etkinlik sayfasının bütün içeriği | Herkes |  |
| `GET /api/events` | Görevli olunan etkinlikler | Giriş yapmış herkes |  |
| `POST /api/events` | Etkinlik oluştur veya kopyala | Sistem yöneticisi | name: metin (≤160); year: tam sayı; copyFromId: kimlik veya boş |
| `GET /api/events/:eventId` | Etkinliğin yönetim bilgisi | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri |  |
| `PATCH /api/events/:eventId` | Etkinliği güncelle (sürüm denetimli) | Organizatör | name: metin (≤160); year: tam sayı; tagline: metin (≤200) veya boş; description: metin (≤10000); location: metin (≤300); contactEmail: metin veya boş; contactPhone: metin veya boş; rules: metin (≤20000); applicationStartsAt: tarih-saat veya boş; applicationEndsAt: tarih-saat veya boş; confirmationDeadline: tarih-saat veya boş; trainingStartsAt: tarih-saat veya boş; trainingEndsAt: tarih-saat veya boş; jamStartsAt: tarih-saat veya boş; jamEndsAt: tarih-saat veya boş; resultsAt: tarih-saat veya boş; programmerQuota: tam sayı; designerQuota: tam sayı; version: tam sayı |
| `POST /api/events/:eventId/status` | Yayınla, taslağa çevir, arşivle | Organizatör | status: `draft` / `published` / `archived`; reason: metin (≤500) veya boş |
| `GET /api/events/:eventId/roles` | Görevliler | Organizatör |  |
| `POST /api/events/:eventId/roles` | Görev ver | Organizatör | email: metin; role: `organizer` / `instructor` / `assistant_instructor` / `jury` |
| `DELETE /api/events/:eventId/roles/:roleId` | Görevi kaldır | Organizatör |  |
| `GET /api/events/:eventId/audit` | Etkinliğin denetim kayıtları | Organizatör | Sorgu: page: tam sayı; pageSize: tam sayı; action: metin (≤60) |

## Etkinlik yapılandırması

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `PUT /api/events/:eventId/theme` | Temayı kaydet | Organizatör | colorPrimary: metin; colorAccent: metin; colorSurface: metin; colorText: metin; fontHeading: `bricolage` / `instrument` / `bitter` / `unbounded`; fontBody: `bricolage` / `instrument` / `bitter` / `unbounded`; layout: `countdown` / `about` / `schedule` / `rules` / `instructors` / `organizers` / `sponsors` / `faq` listesi |
| `POST /api/events/:eventId/images/:slot` | Logo, kapak veya arka plan yükle | Organizatör | Dosya (`image`) |
| `DELETE /api/events/:eventId/images/:slot` | Görseli kaldır | Organizatör |  |
| `PUT /api/events/:eventId/faqs` | Sık sorulan soruları kaydet | Organizatör | faqs: nesne listesi |
| `PUT /api/events/:eventId/settings` | Etkinlik ayarlarını kaydet | Organizatör | visibility: nesne; selection: nesne; creative: nesne; teams: nesne; jury: nesne; voting: nesne; media: nesne; reminders: nesne; attendance: nesne |
| `GET /api/events/:eventId/application-fields` | Başvuru formu alanları | Organizatör |  |
| `PUT /api/events/:eventId/application-fields` | Form alanlarını kaydet | Organizatör | fields: nesne listesi |
| `GET /api/events/:eventId/criteria/:scope` | Değerlendirme kriterleri | Organizatör |  |
| `PUT /api/events/:eventId/criteria/:scope` | Kriterleri kaydet (ağırlık toplamı 100) | Organizatör | criteria: nesne listesi |
| `GET /api/events/:eventId/emails` | Etkinliğin e-posta kuyruğu | Organizatör | Sorgu: page: tam sayı; pageSize: tam sayı; filter: `all` / `problem` |
| `POST /api/events/:eventId/emails/:emailId/retry` | E-postayı yeniden dene | Organizatör |  |

## Aday işlemleri

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/my-applications` | Kendi başvurularım | Giriş yapmış herkes |  |
| `GET /api/events/:eventId/application-form` | Başvuru formu ve varsa kendi başvurum | Giriş yapmış herkes |  |
| `POST /api/events/:eventId/my-application` | Başvur (transkript PDF) | Giriş yapmış herkes | Dosya (`transcript`). fullName: metin (≤120); phone: metin; studentNo: metin; facultyId: kimlik; departmentId: kimlik; classYear: tam sayı; gpa: sayı; category: `programmer` / `designer`; answers: nesne |
| `PUT /api/events/:eventId/my-application` | Süre içinde başvuruyu güncelle | Giriş yapmış herkes | Dosya (`transcript`). fullName: metin (≤120); phone: metin; studentNo: metin; facultyId: kimlik; departmentId: kimlik; classYear: tam sayı; gpa: sayı; category: `programmer` / `designer`; answers: nesne |
| `DELETE /api/events/:eventId/my-application` | Başvuruyu geri çek | Giriş yapmış herkes |  |
| `GET /api/events/:eventId/my-application/transcript` | Kendi transkriptimi indir | Giriş yapmış herkes |  |
| `POST /api/events/:eventId/my-invitation` | Daveti onayla veya reddet | Giriş yapmış herkes | accept: evet/hayır |

## Başvuru değerlendirme ve seçim

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/applications` | Başvuruları süz, sırala, sayfala | Organizatör | Sorgu: page: tam sayı; pageSize: tam sayı; search: metin (≤100); status: `submitted` / `accepted` / `waitlisted` / `rejected` / `withdrawn`; category: `programmer` / `designer`; classYear: tam sayı; facultyId: kimlik; review: `mine` / `missing`; repeat: `yes`; sort: `created_at` / `full_name` / `gpa` |
| `GET /api/events/:eventId/applications-export` | Başvuruları CSV aktar | Organizatör | Sorgu: page: tam sayı; pageSize: tam sayı; search: metin (≤100); status: `submitted` / `accepted` / `waitlisted` / `rejected` / `withdrawn`; category: `programmer` / `designer`; classYear: tam sayı; facultyId: kimlik; review: `mine` / `missing`; repeat: `yes`; sort: `created_at` / `full_name` / `gpa` |
| `GET /api/events/:eventId/applications/:applicationId` | Başvuru ayrıntısı | Organizatör |  |
| `GET /api/events/:eventId/applications/:applicationId/transcript` | Transkripti indir (denetim kaydına yazılır) | Organizatör |  |
| `GET /api/events/:eventId/applications/:applicationId/github` | GitHub profil özeti | Organizatör |  |
| `PUT /api/events/:eventId/applications/:applicationId/review` | Puan ve özel not ver | Organizatör | scores: nesne; privateNote: metin (≤3000) |
| `PUT /api/events/:eventId/applications/:applicationId/verification` | Öğrenci durumunu onayla | Organizatör | verified: evet/hayır; version: tam sayı |
| `POST /api/events/:eventId/applications/:applicationId/decision` | Gerekçeli manuel karar | Organizatör | status: `accepted` / `waitlisted` / `rejected`; reason: metin (≤500) |
| `GET /api/events/:eventId/selection` | Seçim ön izlemesi | Organizatör |  |
| `POST /api/events/:eventId/selection` | Seçimi uygula | Organizatör | token: metin (≤64) |

## Genel dosyalar

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/public/files/:fileId` | Herkese açık görsel | Herkes |  |

## Eğitimler

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/trainings` | Eğitim programı | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `POST /api/events/:eventId/trainings` | Eğitim ekle | Organizatör | title: metin (≤200); description: metin (≤10000); location: metin (≤200); startsAt: tarih-saat; endsAt: tarih-saat; staff: nesne listesi; version: tam sayı |
| `GET /api/events/:eventId/trainings/:trainingId` | Eğitim, materyaller, sorular | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `PATCH /api/events/:eventId/trainings/:trainingId` | Eğitimi güncelle, katılımcılara bildir | Organizatör | title: metin (≤200); description: metin (≤10000); location: metin (≤200); startsAt: tarih-saat; endsAt: tarih-saat; staff: nesne listesi; version: tam sayı |
| `POST /api/events/:eventId/trainings/:trainingId/cancel` | Eğitimi iptal et | Organizatör |  |
| `POST /api/events/:eventId/trainings/:trainingId/materials` | Materyal ekle | Organizatör, Eğitmen, Yardımcı eğitmen | Dosya (`file`). kind: `note` / `slides` / `pdf` / `source` / `video` / `link`; title: metin (≤200); body: metin (≤20000) veya boş; url: bağlantı (≤500) veya boş |
| `DELETE /api/events/:eventId/trainings/:trainingId/materials/:materialId` | Materyali sil | Organizatör, Eğitmen, Yardımcı eğitmen |  |
| `GET /api/events/:eventId/trainings/:trainingId/materials/:materialId/file` | Materyal dosyasını indir | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `POST /api/events/:eventId/trainings/:trainingId/questions` | Soru sor | Katılımcı | body: metin (≤3000) |
| `POST /api/events/:eventId/trainings/:trainingId/questions/:questionId/answers` | Soruyu yanıtla | Organizatör, Eğitmen, Yardımcı eğitmen | body: metin (≤3000) |
| `DELETE /api/events/:eventId/trainings/:trainingId/questions/:questionId` | Soruyu sil | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `PUT /api/events/:eventId/trainings/:trainingId/rating` | Eğitimi değerlendir | Katılımcı | rating: tam sayı; comment: metin (≤1000) veya boş |
| `POST /api/events/:eventId/trainings/:trainingId/sessions` | Yoklama oturumu aç | Organizatör, Eğitmen, Yardımcı eğitmen | label: metin (≤80); startsAt: tarih-saat; lateAfter: tarih-saat; closesAt: tarih-saat |

## Yoklama

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/attendance` | Katılımcıların devam durumu | Organizatör |  |
| `GET /api/events/:eventId/attendance-export` | Devam listesini CSV aktar | Organizatör |  |
| `GET /api/events/:eventId/my-attendance` | Kendi devam durumum | Katılımcı |  |
| `GET /api/events/:eventId/sessions/:sessionId` | Yoklama listesi | Organizatör, Eğitmen, Yardımcı eğitmen |  |
| `POST /api/events/:eventId/sessions/:sessionId/qr` | Kısa ömürlü QR kodu üret | Organizatör, Eğitmen, Yardımcı eğitmen |  |
| `PUT /api/events/:eventId/sessions/:sessionId/records/:userId` | Elle yoklama gir veya düzelt | Organizatör, Eğitmen, Yardımcı eğitmen | status: `present` / `late` / `excused` / `absent`; note: metin (≤300) veya boş; reason: metin (≤500) veya boş |
| `POST /api/attendance/check-in` | QR ile yoklamaya katıl | Giriş yapmış herkes | token: metin (≤200) |

## Ücret ve hakediş

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/fees` | Ücretler ve hakedişler | Organizatör |  |
| `GET /api/events/:eventId/fees-export` | Hakedişleri CSV aktar | Organizatör |  |
| `PUT /api/events/:eventId/fee-rates` | Saat ücreti belirle | Organizatör | userId: kimlik; role: `instructor` / `assistant_instructor`; trainingId: kimlik veya boş; hourlyRate: sayı |
| `DELETE /api/events/:eventId/fee-rates/:rateId` | Ücreti kaldır | Organizatör |  |
| `GET /api/events/:eventId/my-earnings` | Kendi hakedişlerim | Organizatör, Eğitmen, Yardımcı eğitmen |  |
| `PUT /api/events/:eventId/earnings/:earningId/actual` | Gerçekleşen süreyi bildir | Organizatör, Eğitmen, Yardımcı eğitmen | minutes: tam sayı |
| `POST /api/events/:eventId/earnings/:earningId/approve` | Süreyi onayla, ücreti sabitle | Organizatör | minutes: tam sayı |
| `POST /api/events/:eventId/earnings/:earningId/payment` | Ödeme durumunu ilerlet | Organizatör | status: `approved` / `paid`; paidAt: tarih-saat veya boş; note: metin (≤500) veya boş |
| `POST /api/events/:eventId/earnings/:earningId/adjust` | Gerekçeli düzeltme | Organizatör | minutes: tam sayı; hourlyRate: sayı; reason: metin (≤500) |

## Takımlar ve yarışma yönetimi

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/my-creative` | Kendi yaratıcı girdilerim | Katılımcı |  |
| `PUT /api/events/:eventId/my-creative` | Yaratıcı girdileri kaydet | Katılımcı | values: nesne |
| `GET /api/events/:eventId/creative-progress` | Kimin girdisi eksik (içerik gösterilmez) | Organizatör |  |
| `POST /api/events/:eventId/leave` | Etkinlikten ayrıl | Katılımcı | reason: metin (≤500) |
| `POST /api/events/:eventId/participants/:userId/remove` | Katılımcıyı çıkar | Organizatör | reason: metin (≤500) |
| `GET /api/events/:eventId/teams` | Takımlar | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `GET /api/events/:eventId/teams-admin` | Takım yönetimi ve geçmiş | Organizatör |  |
| `POST /api/events/:eventId/teams-generate` | Rastgele takım önerisi üret | Organizatör |  |
| `POST /api/events/:eventId/teams-apply` | Öneriyi uygula | Organizatör | generationId: kimlik; reason: metin (≤500) veya boş |
| `POST /api/events/:eventId/teams-move` | Üyenin takımını değiştir | Organizatör | userId: kimlik; teamId: kimlik veya boş; reason: metin (≤500) |
| `POST /api/events/:eventId/teams` | Boş takım ekle | Organizatör | name: metin (≤60) |
| `DELETE /api/events/:eventId/teams/:teamId` | Boş takımı sil | Organizatör |  |
| `GET /api/events/:eventId/jam` | Yarışma bilgisi; tema açıklanmadan metni dönmez | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `PUT /api/events/:eventId/jam-theme` | Yarışma temasını kaydet | Organizatör | title: metin (≤200); description: metin (≤3000); revealAt: tarih-saat |
| `POST /api/events/:eventId/extensions` | Süreyi uzat | Organizatör | teamId: kimlik veya boş; newDeadline: tarih-saat; reason: metin (≤500) |
| `GET /api/events/:eventId/jam-progress` | Takımların ilerlemesi | Organizatör |  |
| `GET /api/events/:eventId/support` | Destek talepleri | Organizatör, Eğitmen, Yardımcı eğitmen |  |
| `PATCH /api/events/:eventId/support/:requestId` | Talebi üstlen veya çöz | Organizatör, Eğitmen, Yardımcı eğitmen | status: `in_progress` / `resolved`; resolution: metin (≤3000) veya boş |

## Takım alanı

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/teams/:teamId` | Takım alanının tamamı | Organizatör, Eğitmen, Yardımcı eğitmen, Katılımcı |  |
| `PATCH /api/events/:eventId/teams/:teamId` | Takım bilgilerini güncelle | Katılımcı | name: metin (≤60); profile: metin (≤1000); repoUrl: bağlantı (≤500) veya boş |
| `POST /api/events/:eventId/teams/:teamId/logo` | Logo yükle | Katılımcı | Dosya (`image`) |
| `PUT /api/events/:eventId/teams/:teamId/members/:memberId` | Üyenin görev tanımı | Katılımcı | duty: metin (≤120) veya boş |
| `POST /api/events/:eventId/teams/:teamId/tasks` | Görev ekle | Katılımcı | title: metin (≤200); description: metin (≤2000); assigneeId: kimlik veya boş; status: `todo` / `doing` / `done` |
| `PUT /api/events/:eventId/teams/:teamId/tasks/:taskId` | Görevi güncelle | Katılımcı | title: metin (≤200); description: metin (≤2000); assigneeId: kimlik veya boş; status: `todo` / `doing` / `done` |
| `DELETE /api/events/:eventId/teams/:teamId/tasks/:taskId` | Görevi sil | Katılımcı |  |
| `POST /api/events/:eventId/teams/:teamId/devlogs` | Devlog ekle | Katılımcı | title: metin (≤150); body: metin (≤5000) |
| `DELETE /api/events/:eventId/teams/:teamId/devlogs/:devlogId` | Kendi devlogunu sil | Katılımcı |  |
| `POST /api/events/:eventId/teams/:teamId/support` | Destek iste | Katılımcı | subject: metin (≤150); body: metin (≤3000) |
| `PUT /api/events/:eventId/teams/:teamId/game` | Oyun bilgilerini kaydet | Katılımcı | name: metin (≤120); description: metin (≤5000); genre: metin (≤80) veya boş; engine: metin (≤80) veya boş; technologies: metin (≤40) listesi; instructions: metin (≤3000); videoUrl: bağlantı (≤500) veya boş |
| `POST /api/events/:eventId/teams/:teamId/game/cover` | Kapak yükle | Katılımcı | Dosya (`image`) |
| `POST /api/events/:eventId/teams/:teamId/game/screenshots` | Ekran görüntüsü ekle | Katılımcı | Dosya (`image`) |
| `DELETE /api/events/:eventId/teams/:teamId/game/screenshots/:fileId` | Ekran görüntüsünü sil | Katılımcı |  |
| `POST /api/events/:eventId/teams/:teamId/submissions` | Yeni sürüm teslim et (ZIP veya bağlantı) | Katılımcı | Dosya (`file`). notes: metin (≤3000); sourceUrl: bağlantı (≤500) veya boş; downloadUrl: bağlantı (≤500) veya boş; html5: evet/hayır |
| `POST /api/events/:eventId/teams/:teamId/submissions/:submissionId/final` | Jüriye gidecek sürümü seç | Katılımcı |  |

## Oyunlar ve oylama

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `PUT /api/events/:eventId/games/:gameId/published` | Oyunu yayınla veya kaldır | Organizatör | published: evet/hayır |
| `GET /api/events/:eventId/submissions/:submissionId/file` | Sürüm dosyasını indir (üye, organizatör, jüri) | Organizatör, Katılımcı, Jüri |  |
| `GET /api/events/:eventId/submissions/:submissionId/play` | Süreli, imzalı oynama adresi al | Organizatör, Katılımcı, Jüri |  |
| `GET /api/public/events/:slug/games` | Yayındaki oyunlar | Herkes |  |
| `GET /api/public/events/:slug/games/:gameSlug` | Oyun sayfası | Herkes |  |
| `GET /api/public/games/:gameId/file` | Yayındaki oyunu indir | Herkes |  |
| `GET /api/public/games/:gameId/play` | Yayındaki oyun için oynama adresi | Herkes |  |
| `GET /api/public/events/:slug/results` | Açıklanmış sonuçlar ve ödüller | Herkes |  |
| `GET /api/public/events/:slug/vote` | Oylama açık mı, oyum nerede | Herkes |  |
| `POST /api/events/:eventId/vote` | Oy ver veya değiştir | Giriş yapmış herkes | gameId: kimlik |

## Jüri ve sonuçlar

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/jury/games` | Değerlendirilecek oyunlar | Jüri |  |
| `GET /api/events/:eventId/jury/games/:gameId` | Oyun ve yalnızca kendi puanım | Jüri |  |
| `PUT /api/events/:eventId/jury/games/:gameId` | Taslak kaydet veya onayla | Jüri | scores: nesne; feedback: metin (≤5000); submit: evet/hayır |
| `GET /api/events/:eventId/jury-progress` | Jüri ilerlemesi | Organizatör |  |
| `GET /api/events/:eventId/results` | Sonuç yönetimi | Organizatör |  |
| `PUT /api/events/:eventId/awards` | Ödülleri kaydet | Organizatör | awards: nesne listesi |
| `POST /api/events/:eventId/results` | Sonuçları hesapla | Organizatör | allowMissing: evet/hayır |
| `POST /api/events/:eventId/results/finalize` | Sonuçları kesinleştir | Organizatör |  |

## Duyuru, bildirim, e-posta metinleri

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/notifications` | Bildirimlerim | Giriş yapmış herkes | Sorgu: page: tam sayı; unread: `0` / `1` |
| `GET /api/notifications/unread` | Okunmamış sayısı | Giriş yapmış herkes |  |
| `POST /api/notifications/read` | Okundu işaretle | Giriş yapmış herkes | ids: kimlik listesi |
| `GET /api/events/:eventId/announcements` | Rolüme açık duyurular | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı, Başvuru sahibi |  |
| `POST /api/events/:eventId/announcements` | Duyuru yaz veya planla | Organizatör | title: metin (≤150); body: metin (≤5000); audience: `organizer` / `instructor` / `assistant_instructor` / `jury` / `participant` / `applicant` listesi; isPublic: evet/hayır; sendEmail: evet/hayır; publishAt: tarih-saat veya boş |
| `PUT /api/events/:eventId/announcements/:announcementId` | Planlanmış duyuruyu düzenle | Organizatör | title: metin (≤150); body: metin (≤5000); audience: `organizer` / `instructor` / `assistant_instructor` / `jury` / `participant` / `applicant` listesi; isPublic: evet/hayır; sendEmail: evet/hayır; publishAt: tarih-saat veya boş |
| `DELETE /api/events/:eventId/announcements/:announcementId` | Duyuruyu sil | Organizatör |  |
| `GET /api/events/:eventId/email-templates` | E-posta metinleri | Organizatör |  |
| `PUT /api/events/:eventId/email-templates/:key` | Etkinliğe özel metni kaydet | Organizatör | subject: metin (≤200); body: metin (≤10000) |
| `DELETE /api/events/:eventId/email-templates/:key` | Varsayılan metne dön | Organizatör |  |
| `GET /api/admin/email-templates` | Genel e-posta metinleri | Sistem yöneticisi |  |
| `PUT /api/admin/email-templates/:key` | Genel metni kaydet | Sistem yöneticisi | subject: metin (≤200); body: metin (≤10000) |
| `DELETE /api/admin/email-templates/:key` | Genel metni sıfırla | Sistem yöneticisi |  |

## Paylaşımlar

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/public/events/:slug/media` | Galeri (albüm, tür, tarih, takım süzgeci) | Herkes | Sorgu: page: tam sayı; album: kimlik; team: kimlik; type: `image` / `video`; from: tarih; to: tarih |
| `GET /api/public/media/:postId` | Paylaşım, yorumlar, etiketler | Herkes |  |
| `GET /api/public/media/:postId/file` | Fotoğraf veya video (aralık isteği destekler) | Herkes |  |
| `GET /api/public/media/:postId/thumb` | Küçük görsel | Herkes |  |
| `POST /api/media/:postId/report` | Uygunsuz içeriği bildir | Giriş yapmış herkes | reason: metin (≤500) |
| `POST /api/events/:eventId/media` | Fotoğraf veya video paylaş | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı | Dosya (`file`). caption: metin (≤500); albumId: kimlik veya boş; isPublic: evet/hayır; users: kimlik listesi; teams: kimlik listesi |
| `GET /api/events/:eventId/media-tags` | Etiketlenebilecek kişi ve takımlar | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `PUT /api/events/:eventId/media/:postId` | Paylaşımı düzenle | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı | caption: metin (≤500); albumId: kimlik veya boş; isPublic: evet/hayır; users: kimlik listesi; teams: kimlik listesi |
| `DELETE /api/events/:eventId/media/:postId` | Paylaşımı sil | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `PUT /api/events/:eventId/media/:postId/like` | Beğen | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `DELETE /api/events/:eventId/media/:postId/like` | Beğeniyi geri al | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `DELETE /api/events/:eventId/media/:postId/my-tag` | Kendi etiketimi kaldır | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `POST /api/events/:eventId/media/:postId/comments` | Yorum yaz | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı | body: metin (≤1000) |
| `DELETE /api/events/:eventId/media-comments/:commentId` | Yorumu sil | Organizatör, Eğitmen, Yardımcı eğitmen, Jüri, Katılımcı |  |
| `GET /api/events/:eventId/media-reports` | Bildirilen ve gizlenen paylaşımlar | Organizatör |  |
| `POST /api/events/:eventId/media/:postId/moderate` | Gizle, geri getir veya bildirimi kapat | Organizatör | action: `hide` / `restore` / `dismiss`; reason: metin (≤500) veya boş |
| `POST /api/events/:eventId/albums` | Albüm ekle | Organizatör | name: metin (≤80) |
| `DELETE /api/events/:eventId/albums/:albumId` | Albümü sil | Organizatör |  |

## Belgeler

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/public/certificates/:serial` | Belge numarasını doğrula | Herkes |  |
| `GET /api/my-certificates` | Belgelerim | Giriş yapmış herkes |  |
| `GET /api/my-certificates/:certificateId/pdf` | Kendi belgemin PDF’i | Giriş yapmış herkes |  |
| `GET /api/events/:eventId/certificates` | Düzenlenen belgeler ve adaylar | Organizatör |  |
| `POST /api/events/:eventId/certificates` | Koşulu sağlayanlara düzenle | Organizatör | kind: `participant` / `instructor` / `assistant_instructor` / `jury` / `award` |
| `POST /api/events/:eventId/certificates/one` | Gerekçeyle tek belge düzenle | Organizatör | kind: `participant` / `instructor` / `assistant_instructor` / `jury` / `award`; userId: kimlik; awardId: kimlik veya boş; reason: metin (≤500) |
| `POST /api/events/:eventId/certificates/:certificateId/revoke` | Belgeyi iptal et | Organizatör | reason: metin (≤500) |
| `GET /api/events/:eventId/certificates/:certificateId/pdf` | Belge PDF’i | Organizatör |  |
| `GET /api/events/:eventId/certificate-templates` | Belge şablonları | Organizatör |  |
| `PUT /api/events/:eventId/certificate-templates/:kind` | Şablonu ve koşulları kaydet | Organizatör | title: metin (≤80); body: metin (≤600); auto: evet/hayır; minAttendance: tam sayı; requireSubmission: evet/hayır; signName: metin (≤80); signTitle: metin (≤80) |
| `GET /api/events/:eventId/certificate-templates/:kind/preview` | Örnek PDF | Organizatör |  |

## Sponsor, bütçe, kaynaklar

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/sponsors` | Sponsorlar ve tutarları | Organizatör |  |
| `POST /api/events/:eventId/sponsors` | Sponsor ekle | Organizatör | name: metin (≤120); website: bağlantı (≤500) veya boş; tier: metin (≤60); cash: sayı; inKind: metin (≤500) |
| `PUT /api/events/:eventId/sponsors/:sponsorId` | Sponsoru güncelle | Organizatör | name: metin (≤120); website: bağlantı (≤500) veya boş; tier: metin (≤60); cash: sayı; inKind: metin (≤500) |
| `DELETE /api/events/:eventId/sponsors/:sponsorId` | Sponsoru sil | Organizatör |  |
| `POST /api/events/:eventId/sponsors/:sponsorId/logo` | Sponsor logosu yükle | Organizatör | Dosya (`image`) |
| `GET /api/events/:eventId/budget` | Bütçe, eğitmen maliyeti dahil | Organizatör |  |
| `POST /api/events/:eventId/budget-categories` | Harcama kategorisi ekle | Organizatör | name: metin (≤80); planned: sayı |
| `PUT /api/events/:eventId/budget-categories/:categoryId` | Kategoriyi güncelle | Organizatör | name: metin (≤80); planned: sayı |
| `DELETE /api/events/:eventId/budget-categories/:categoryId` | Kategoriyi sil | Organizatör |  |
| `POST /api/events/:eventId/budget-entries` | Gelir veya gider ekle | Organizatör | direction: `income` / `expense`; categoryId: kimlik veya boş; sponsorId: kimlik veya boş; amount: sayı; description: metin (≤300); occurredOn: tarih |
| `PUT /api/events/:eventId/budget-entries/:entryId` | Kaydı güncelle | Organizatör | direction: `income` / `expense`; categoryId: kimlik veya boş; sponsorId: kimlik veya boş; amount: sayı; description: metin (≤300); occurredOn: tarih |
| `DELETE /api/events/:eventId/budget-entries/:entryId` | Kaydı sil | Organizatör |  |
| `GET /api/events/:eventId/resources` | Alan, ekipman, ikram ve görevler | Organizatör |  |
| `POST /api/events/:eventId/resources/workspaces` | Çalışma alanı ekle | Organizatör | name: metin (≤100); capacity: tam sayı veya boş; teamId: kimlik veya boş |
| `PUT /api/events/:eventId/resources/workspaces/:id` | Alanı güncelle veya takıma ver | Organizatör | name: metin (≤100); capacity: tam sayı veya boş; teamId: kimlik veya boş |
| `POST /api/events/:eventId/resources/equipment` | Ekipman ekle | Organizatör | name: metin (≤120); serialNo: metin (≤80) veya boş; notes: metin (≤500) |
| `PUT /api/events/:eventId/resources/equipment/:id` | Ekipmanı güncelle | Organizatör | name: metin (≤120); serialNo: metin (≤80) veya boş; notes: metin (≤500) |
| `POST /api/events/:eventId/resources/equipment/:id/allocate` | Ekipmanı takıma veya alana teslim et | Organizatör | teamId: kimlik veya boş; workspaceId: kimlik veya boş |
| `POST /api/events/:eventId/resources/equipment/:id/return` | Ekipmanı geri al | Organizatör |  |
| `POST /api/events/:eventId/resources/catering` | Öğün ekle | Organizatör | servedAt: tarih-saat; title: metin (≤150); headcount: tam sayı; notes: metin (≤500) |
| `PUT /api/events/:eventId/resources/catering/:id` | Öğünü güncelle | Organizatör | servedAt: tarih-saat; title: metin (≤150); headcount: tam sayı; notes: metin (≤500) |
| `POST /api/events/:eventId/resources/organizer-tasks` | Organizatör görevi ekle | Organizatör | title: metin (≤200); description: metin (≤2000); assigneeId: kimlik veya boş; dueAt: tarih-saat veya boş; status: `todo` / `doing` / `done` |
| `PUT /api/events/:eventId/resources/organizer-tasks/:id` | Görevi güncelle | Organizatör | title: metin (≤200); description: metin (≤2000); assigneeId: kimlik veya boş; dueAt: tarih-saat veya boş; status: `todo` / `doing` / `done` |
| `DELETE /api/events/:eventId/resources/:kind/:id` | Kaynak kaydını sil | Organizatör |  |

## Raporlar

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/events/:eventId/report-faculties` | Rapor süzgeci için fakülteler | Organizatör |  |
| `GET /api/events/:eventId/reports/:group` | Rapor tabloları | Organizatör | Sorgu: category: `programmer` / `designer`; facultyId: kimlik; classYear: tam sayı |
| `GET /api/events/:eventId/reports/:group/:format` | Raporu CSV, Excel veya PDF indir | Organizatör | Sorgu: category: `programmer` / `designer`; facultyId: kimlik; classYear: tam sayı |
| `GET /api/reports/years` | Yıllar arası karşılaştırma | Giriş yapmış herkes |  |
| `GET /api/reports/years/:format` | Karşılaştırmayı indir | Giriş yapmış herkes |  |

## Kişisel veriler

| Uç nokta | İşi | Kim | Girdi |
|---|---|---|---|
| `GET /api/public/privacy` | Veri saklama süreleri | Herkes |  |
| `GET /api/my-data` | Hakkımdaki veriyi indir | Giriş yapmış herkes |  |
| `POST /api/my-data/delete-account` | Hesabımı ve kişisel verilerimi sil | Giriş yapmış herkes | password: metin (≤128) |
| `DELETE /api/admin/users/:userId` | Kişinin kişisel verilerini sil | Sistem yöneticisi |  |
