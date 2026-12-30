import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { ROLE_LABELS } from '@gj/shared';
import { z } from 'zod';
import type { AccessRule } from '../common/access';
import { ZodPipe } from '../common/zod';
import { API_ROOT } from '../config';
import { listRoutes, type RouteInfo } from './routes';

const TITLES: Record<string, string> = { Health: 'Sağlık', Auth: 'Kimlik ve oturum', Admin: 'Sistem yönetimi', Events: 'Etkinlikler', EventConfig: 'Etkinlik yapılandırması', Applicant: 'Aday işlemleri', Review: 'Başvuru değerlendirme ve seçim', Files: 'Genel dosyalar', Training: 'Eğitimler', Attendance: 'Yoklama', Fees: 'Ücret ve hakediş', Teams: 'Takımlar ve yarışma yönetimi', TeamSpace: 'Takım alanı', Games: 'Oyunlar ve oylama', Jury: 'Jüri ve sonuçlar', Notices: 'Duyuru, bildirim, e-posta metinleri', Media: 'Paylaşımlar', Certificates: 'Belgeler', Finance: 'Sponsor, bütçe, kaynaklar', Reports: 'Raporlar', Privacy: 'Kişisel veriler' };
/** Her denetleyicinin yöntemleri, sınıftaki adıyla. Eksik açıklama üretimi durdurur; yeni uç nokta belgesiz kalamaz. */
const TEXT: Record<string, Record<string, string>> = {
  Health: { check: 'Sunucu ve veritabanı çalışıyor mu' },
  Auth: { register: 'Üniversite e-postasıyla kayıt; yanıt hesabın varlığını ele vermez', forgot: 'Şifre sıfırlama bağlantısı iste', completeToken: 'Tek kullanımlık bağlantıyla şifre belirle', login: 'Giriş yap, oturum çerezi al', logout: 'Oturumu kapat', changePassword: 'Şifre değiştir, diğer oturumları kapat', me: 'Oturum bilgisi, roller ve CSRF anahtarı', profile: 'Profili güncelle', listSessions: 'Açık oturumlar', revokeSession: 'Kendi oturumunu kapat' },
  Admin: { users: 'Kullanıcıları ara ve listele', createUser: 'Hesap aç, etkinleştirme e-postası gönder', setStatus: 'Hesabı aç veya kapat', revokeSessions: 'Kişinin bütün oturumlarını kapat', grantAdmin: 'Sistem yöneticisi yap', revokeAdmin: 'Yöneticiliği kaldır', audit: 'Denetim kayıtları', settings: 'Genel ayarlar', saveSettings: 'Genel ayarları kaydet', faculties: 'Fakülte ve bölümler', addFaculty: 'Fakülte ekle', addDepartment: 'Bölüm ekle', setFaculty: 'Fakülteyi listeye al veya çıkar', setDepartment: 'Bölümü listeye al veya çıkar', emails: 'E-posta kuyruğu', retryEmail: 'E-postayı yeniden dene' },
  Events: { listPublic: 'Yayındaki ve arşivdeki etkinlikler', archive: 'Arşivde ara', getPublic: 'Etkinlik sayfasının bütün içeriği', list: 'Görevli olunan etkinlikler', create: 'Etkinlik oluştur veya kopyala', get: 'Etkinliğin yönetim bilgisi', update: 'Etkinliği güncelle (sürüm denetimli)', setStatus: 'Yayınla, taslağa çevir, arşivle', roles: 'Görevliler', assignRole: 'Görev ver', removeRole: 'Görevi kaldır', audit: 'Etkinliğin denetim kayıtları' },
  EventConfig: { theme: 'Temayı kaydet', image: 'Logo, kapak veya arka plan yükle', removeImage: 'Görseli kaldır', faqs: 'Sık sorulan soruları kaydet', settings: 'Etkinlik ayarlarını kaydet', fields: 'Başvuru formu alanları', saveFields: 'Form alanlarını kaydet', criteria: 'Değerlendirme kriterleri', saveCriteria: 'Kriterleri kaydet (ağırlık toplamı 100)', emails: 'Etkinliğin e-posta kuyruğu', retryEmail: 'E-postayı yeniden dene' },
  Applicant: { list: 'Kendi başvurularım', form: 'Başvuru formu ve varsa kendi başvurum', submit: 'Başvur (transkript PDF)', update: 'Süre içinde başvuruyu güncelle', withdraw: 'Başvuruyu geri çek', transcript: 'Kendi transkriptimi indir', respond: 'Daveti onayla veya reddet' },
  Review: { list: 'Başvuruları süz, sırala, sayfala', export: 'Başvuruları CSV aktar', detail: 'Başvuru ayrıntısı', transcript: 'Transkripti indir (denetim kaydına yazılır)', github: 'GitHub profil özeti', review: 'Puan ve özel not ver', verify: 'Öğrenci durumunu onayla', decision: 'Gerekçeli manuel karar', preview: 'Seçim ön izlemesi', apply: 'Seçimi uygula' },
  Files: { get: 'Herkese açık görsel' },
  Training: { list: 'Eğitim programı', create: 'Eğitim ekle', detail: 'Eğitim, materyaller, sorular', update: 'Eğitimi güncelle, katılımcılara bildir', cancel: 'Eğitimi iptal et', addMaterial: 'Materyal ekle', removeMaterial: 'Materyali sil', download: 'Materyal dosyasını indir', ask: 'Soru sor', answer: 'Soruyu yanıtla', removeQuestion: 'Soruyu sil', rate: 'Eğitimi değerlendir', createSession: 'Yoklama oturumu aç' },
  Attendance: { summary: 'Katılımcıların devam durumu', export: 'Devam listesini CSV aktar', mine: 'Kendi devam durumum', roster: 'Yoklama listesi', qr: 'Kısa ömürlü QR kodu üret', record: 'Elle yoklama gir veya düzelt', checkIn: 'QR ile yoklamaya katıl' },
  Fees: { report: 'Ücretler ve hakedişler', export: 'Hakedişleri CSV aktar', setRate: 'Saat ücreti belirle', removeRate: 'Ücreti kaldır', mine: 'Kendi hakedişlerim', actual: 'Gerçekleşen süreyi bildir', approve: 'Süreyi onayla, ücreti sabitle', payment: 'Ödeme durumunu ilerlet', adjust: 'Gerekçeli düzeltme' },
  Teams: { myCreative: 'Kendi yaratıcı girdilerim', saveCreative: 'Yaratıcı girdileri kaydet', creativeProgress: 'Kimin girdisi eksik (içerik gösterilmez)', leave: 'Etkinlikten ayrıl', remove: 'Katılımcıyı çıkar', list: 'Takımlar', admin: 'Takım yönetimi ve geçmiş', generate: 'Rastgele takım önerisi üret', apply: 'Öneriyi uygula', move: 'Üyenin takımını değiştir', add: 'Boş takım ekle', removeTeam: 'Boş takımı sil', info: 'Yarışma bilgisi; tema açıklanmadan metni dönmez', theme: 'Yarışma temasını kaydet', extend: 'Süreyi uzat', progress: 'Takımların ilerlemesi', support: 'Destek talepleri', updateSupport: 'Talebi üstlen veya çöz' },
  TeamSpace: { space: 'Takım alanının tamamı', update: 'Takım bilgilerini güncelle', logo: 'Logo yükle', duty: 'Üyenin görev tanımı', addTask: 'Görev ekle', updateTask: 'Görevi güncelle', removeTask: 'Görevi sil', addDevlog: 'Devlog ekle', removeDevlog: 'Kendi devlogunu sil', ask: 'Destek iste', saveGame: 'Oyun bilgilerini kaydet', cover: 'Kapak yükle', addShot: 'Ekran görüntüsü ekle', removeShot: 'Ekran görüntüsünü sil', submit: 'Yeni sürüm teslim et (ZIP veya bağlantı)', finalize: 'Jüriye gidecek sürümü seç' },
  Games: { publish: 'Oyunu yayınla veya kaldır', file: 'Sürüm dosyasını indir (üye, organizatör, jüri)', play: 'Süreli, imzalı oynama adresi al', listPublic: 'Yayındaki oyunlar', getPublic: 'Oyun sayfası', downloadPublic: 'Yayındaki oyunu indir', playPublic: 'Yayındaki oyun için oynama adresi', results: 'Açıklanmış sonuçlar ve ödüller', voteState: 'Oylama açık mı, oyum nerede', vote: 'Oy ver veya değiştir' },
  Jury: { list: 'Değerlendirilecek oyunlar', detail: 'Oyun ve yalnızca kendi puanım', evaluate: 'Taslak kaydet veya onayla', progress: 'Jüri ilerlemesi', admin: 'Sonuç yönetimi', awards: 'Ödülleri kaydet', calculate: 'Sonuçları hesapla', finalize: 'Sonuçları kesinleştir' },
  Notices: { list: 'Bildirimlerim', unread: 'Okunmamış sayısı', read: 'Okundu işaretle', announcements: 'Rolüme açık duyurular', add: 'Duyuru yaz veya planla', update: 'Planlanmış duyuruyu düzenle', remove: 'Duyuruyu sil', templates: 'E-posta metinleri', saveTemplate: 'Etkinliğe özel metni kaydet', resetTemplate: 'Varsayılan metne dön', globalTemplates: 'Genel e-posta metinleri', saveGlobal: 'Genel metni kaydet', resetGlobal: 'Genel metni sıfırla' },
  Media: { list: 'Galeri (albüm, tür, tarih, takım süzgeci)', detail: 'Paylaşım, yorumlar, etiketler', file: 'Fotoğraf veya video (aralık isteği destekler)', thumb: 'Küçük görsel', report: 'Uygunsuz içeriği bildir', create: 'Fotoğraf veya video paylaş', tags: 'Etiketlenebilecek kişi ve takımlar', update: 'Paylaşımı düzenle', remove: 'Paylaşımı sil', like: 'Beğen', unlike: 'Beğeniyi geri al', untag: 'Kendi etiketimi kaldır', comment: 'Yorum yaz', removeComment: 'Yorumu sil', reports: 'Bildirilen ve gizlenen paylaşımlar', moderate: 'Gizle, geri getir veya bildirimi kapat', addAlbum: 'Albüm ekle', removeAlbum: 'Albümü sil' },
  Certificates: { verify: 'Belge numarasını doğrula', mine: 'Belgelerim', myPdf: 'Kendi belgemin PDF’i', list: 'Düzenlenen belgeler ve adaylar', issue: 'Koşulu sağlayanlara düzenle', issueOne: 'Gerekçeyle tek belge düzenle', revoke: 'Belgeyi iptal et', pdf: 'Belge PDF’i', templates: 'Belge şablonları', saveTemplate: 'Şablonu ve koşulları kaydet', preview: 'Örnek PDF' },
  Finance: { sponsors: 'Sponsorlar ve tutarları', addSponsor: 'Sponsor ekle', updateSponsor: 'Sponsoru güncelle', removeSponsor: 'Sponsoru sil', logo: 'Sponsor logosu yükle', budget: 'Bütçe, eğitmen maliyeti dahil', addCategory: 'Harcama kategorisi ekle', updateCategory: 'Kategoriyi güncelle', removeCategory: 'Kategoriyi sil', addEntry: 'Gelir veya gider ekle', updateEntry: 'Kaydı güncelle', removeEntry: 'Kaydı sil', resources: 'Alan, ekipman, ikram ve görevler', addWorkspace: 'Çalışma alanı ekle', updateWorkspace: 'Alanı güncelle veya takıma ver', addEquipment: 'Ekipman ekle', updateEquipment: 'Ekipmanı güncelle', allocate: 'Ekipmanı takıma veya alana teslim et', giveBack: 'Ekipmanı geri al', addCatering: 'Öğün ekle', updateCatering: 'Öğünü güncelle', addTask: 'Organizatör görevi ekle', updateTask: 'Görevi güncelle', removeResource: 'Kaynak kaydını sil' },
  Reports: { faculties: 'Rapor süzgeci için fakülteler', report: 'Rapor tabloları', download: 'Raporu CSV, Excel veya PDF indir', years: 'Yıllar arası karşılaştırma', downloadYears: 'Karşılaştırmayı indir' },
  Privacy: { periods: 'Veri saklama süreleri', export: 'Hakkımdaki veriyi indir', eraseSelf: 'Hesabımı ve kişisel verilerimi sil', erase: 'Kişinin kişisel verilerini sil' },
};
const access = (r?: AccessRule) => (!r ? 'Kapalı' : r.kind === 'public' ? 'Herkes' : r.kind === 'user' ? 'Giriş yapmış herkes' : r.kind === 'admin' ? 'Sistem yöneticisi' : r.roles.map((x) => ROLE_LABELS[x]).join(', '));

type Json = Record<string, any>;
/** Doğrulama şemaları uç noktanın kendi tanımından okunur; belge ile kodun ayrışması mümkün değildir. */
function schemas(r: RouteInfo) {
  const args = (Reflect.getMetadata(ROUTE_ARGS_METADATA, r.controller, r.name) ?? {}) as Record<string, { data?: unknown; pipes: unknown[] }>;
  const out: { body?: Json; query?: Json; multipart: boolean } = { multipart: /image|file|transcript/.test(JSON.stringify(Object.keys(args))) };
  for (const [key, a] of Object.entries(args)) {
    const pipe = a.pipes.find((p): p is ZodPipe => p instanceof ZodPipe);
    const kind = Number(key.split(':')[0]);
    if (pipe && (kind === 3 || kind === 4)) out[kind === 3 ? 'body' : 'query'] = z.toJSONSchema(pipe.schema, { unrepresentable: 'any', io: 'output' }) as Json;
    if (kind === 8) out.multipart = true;
  }
  return out;
}
const kindOf = (s: Json): string => (s.enum ? s.enum.map((x: unknown) => `\`${x}\``).join(' / ') : s.const !== undefined ? `\`${s.const}\`` : s.anyOf ? s.anyOf.map(kindOf).join(' veya ') : s.type === 'array' ? `${kindOf(s.items ?? {})} listesi` : s.type === 'object' ? 'nesne' : s.format === 'uuid' ? 'kimlik' : s.format === 'date-time' ? 'tarih-saat' : s.format === 'date' ? 'tarih' : s.format === 'uri' ? 'bağlantı' : ({ string: 'metin', integer: 'tam sayı', number: 'sayı', boolean: 'evet/hayır', null: 'boş' } as Json)[s.type] ?? 'değer') + (s.maxLength ? ` (≤${s.maxLength})` : '');
const fields = (s?: Json) => (s?.properties ? Object.entries(s.properties as Record<string, Json>).map(([k, v]) => `${k}: ${kindOf(v)}`).join('; ') : '');

/** Dosyanın form alanı: başvuruda transkript, bilgisiz yüklenen görsellerde image, diğerlerinde file. Denetleyicilerle uyuştuğunu docs.test.ts denetler. */
const fileField = (controller: string, hasData: boolean) => (controller === 'Applicant' ? 'transcript' : hasData ? 'file' : 'image');

function main() {
  const routes = listRoutes(), paths: Json = {}, lines: string[] = [];
  let group = '';
  for (const r of routes) {
    const [c, m] = r.handler.split('.'), summary = TEXT[c]?.[m];
    if (!summary) throw new Error(`API açıklaması eksik: ${r.handler}`);
    const s = schemas(r), path = r.path.replace(/:(\w+)/g, '{$1}');
    if (c !== group) { group = c; lines.push('', `## ${TITLES[c]}`, '', '| Uç nokta | İşi | Kim | Girdi |', '|---|---|---|---|'); }
    const input = [s.query && `Sorgu: ${fields(s.query)}`, s.multipart && `Dosya (\`${fileField(c, !!s.body)}\`)`, s.body && fields(s.body)].filter(Boolean).join('. ');
    lines.push(`| \`${r.method} ${r.path}\` | ${summary} | ${access(r.rule)} | ${input.replaceAll('|', '\\|')} |`);
    const strip = ({ $schema: _, ...x }: Json) => x;
    (paths[path] ??= {})[r.method.toLowerCase()] = {
      tags: [TITLES[c]], summary, operationId: `${c}_${m}`, description: `Erişim: ${access(r.rule)}`,
      parameters: [...[...r.path.matchAll(/:(\w+)/g)].map((x) => ({ name: x[1], in: 'path', required: true, schema: { type: 'string' } })), ...(s.query?.properties ? Object.entries(s.query.properties as Json).map(([name, schema]) => ({ name, in: 'query', required: false, schema })) : [])],
      ...((s.body || s.multipart) && { requestBody: { content: s.multipart ? { 'multipart/form-data': { schema: { type: 'object', properties: { ...(s.body && { data: { type: 'string', description: 'Aşağıdaki şemaya uyan JSON metni', contentSchema: strip(s.body) } }), [fileField(c, !!s.body)]: { type: 'string', format: 'binary' } } } } } : { 'application/json': { schema: strip(s.body!) } } } }),
      responses: { '2XX': { description: 'Başarılı' }, ...(r.rule?.kind !== 'public' && { 401: { $ref: '#/components/responses/Error' }, 403: { $ref: '#/components/responses/Error' } }), 400: { $ref: '#/components/responses/Error' }, 404: { $ref: '#/components/responses/Error' }, 409: { $ref: '#/components/responses/Error' }, 429: { $ref: '#/components/responses/Error' } },
      ...(r.rule?.kind !== 'public' && { security: [{ session: [], ...(r.method !== 'GET' && { csrf: [] }) }] }),
    };
  }
  const openapi = { openapi: '3.1.0', info: { title: 'BAÜN Game Jam API', version: JSON.parse(readFileSync(resolve(API_ROOT, '../../package.json'), 'utf8')).version }, servers: [{ url: '/' }], paths, components: {
    securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: '__Host-session' }, csrf: { type: 'apiKey', in: 'header', name: 'x-csrf-token' } },
    responses: { Error: { description: 'Hata', content: { 'application/json': { schema: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, fields: { type: 'object', additionalProperties: { type: 'string' } }, requestId: { type: 'string' } } } } } } } } },
  } };
  writeFileSync(resolve(API_ROOT, '../../docs/openapi.json'), JSON.stringify(openapi, null, 1) + '\n');
  writeFileSync(resolve(API_ROOT, '../../docs/api.md'), `# API belgesi

Bu dosya \`npm run docs:api\` ile koddan üretilir, elle düzenlenmez. ${routes.length} uç noktanın erişim kuralı ve girdi şeması, çalışan uygulamanın kullandığı tanımlardan okunur. Aynı içeriğin araçlarla açılabilen hâli: [openapi.json](openapi.json).

## Ortak kurallar

- Adresler \`/api\` ile başlar, gövde JSON'dur. Dosya yüklenen uçlar \`multipart/form-data\` kullanır; varsa diğer alanlar \`data\` alanında JSON metni olarak gelir.
- Oturum, \`HttpOnly\` çerezle taşınır. Yazma isteklerinde \`GET /api/auth/me\` yanıtındaki \`csrfToken\`, \`x-csrf-token\` başlığıyla gönderilir.
- Etkinlik rolü yalnızca adresteki \`:eventId\` için geçerlidir. Sistem yöneticisi, organizatörün yapabildiği her şeyi yapar. Kaynak sahipliği (kendi takımı, kendi puanı, kendi başvurusu) ayrıca denetlenir.
- Sayfalı listeler \`page\` ve \`pageSize\` alır; \`{ items, total, page, pageSize }\` döner.
- Hata biçimi her yerde aynıdır: \`{ "error": { "code", "message", "fields", "requestId" } }\`. 400 doğrulama, 401 oturum yok, 403 yetki yok, 404 bulunamadı, 409 iş kuralı çakışması, 429 istek sınırı.
${lines.join('\n')}
`);
  console.log(`API belgesi üretildi: ${routes.length} uç nokta`);
}
main();
