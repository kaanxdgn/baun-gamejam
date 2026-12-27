import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DEFAULT_FIELDS, type Role } from '@gj/shared';
import { hashPassword } from '../common/crypto';
import { API_ROOT, loadEnvFile } from '../config';
import { writeFields } from '../events/config.service';
import { createDatabase, type Trx } from './database';
import { samplePdf } from './sample-pdf';

/** Bütün kişiler, numaralar ve adresler uydurmadır. E-postalar gerçek kimseye ulaşmayan example.com altındadır. */
const PEOPLE = {
  yonetici: 'Defne Aksoy', organizator: 'Mert Yalçın', organizator2: 'Selin Korkmaz', egitmen: 'Ozan Demirtaş', egitmen2: 'İrem Şahin',
  yardimci: 'Kaan Uçar', juri: 'Nazlı Erdem', juri2: 'Tolga Bilgin', katilimci: 'Ece Yıldırım',
} as const;
type Person = keyof typeof PEOPLE;

const FACULTIES: Record<string, string[]> = {
  'Mühendislik Fakültesi': ['Bilgisayar Mühendisliği', 'Elektrik-Elektronik Mühendisliği', 'Endüstri Mühendisliği', 'Makine Mühendisliği'],
  'Güzel Sanatlar Fakültesi': ['Resim', 'Görsel İletişim Tasarımı'],
  'Fen-Edebiyat Fakültesi': ['Matematik', 'Fizik'],
  'Mimarlık Fakültesi': ['Mimarlık'],
};

const DAY = 86_400_000;
const at = (days: number, hour = 9) => { const d = new Date(Date.now() + days * DAY); d.setUTCHours(hour - 3, 0, 0, 0); return d; };

const RULES = 'Takımlar organizatörler tarafından oluşturulur.\nOyun, yarışma süresi içinde geliştirilir. Hazır kütüphane ve lisansı uygun varlıklar kullanılabilir, teslimde belirtilir.\nTeslim, son tarihten önce platform üzerinden yapılır.\nHerkes etkinlik boyunca saygılı davranır.';

export async function seed(url: string, password: string) {
  const db = createDatabase(url);
  try {
    const passwordHash = await hashPassword(password);
    await db.transaction().execute(async (trx) => {
      if (await trx.selectFrom('users').select('id').limit(1).executeTakeFirst()) throw new Error('Veritabanı boş değil, örnek veri eklenmedi.');
      const ids = {} as Record<Person, string>;
      for (const [key, name] of Object.entries(PEOPLE))
        ids[key as Person] = (await trx.insertInto('users').values({ email: `${key}@example.com`, full_name: name, password_hash: passwordHash, status: 'active', email_verified_at: new Date() }).returning('id').executeTakeFirstOrThrow()).id;
      await trx.insertInto('role_assignments').values({ user_id: ids.yonetici, role: 'system_admin' }).execute();
      await trx.insertInto('app_settings').values({ key: 'general', value: JSON.stringify({ studentEmailDomains: ['ogr.balikesir.edu.tr', 'ogrenci.example.com'] }) }).execute();
      for (const [name, departments] of Object.entries(FACULTIES)) {
        const f = await trx.insertInto('faculties').values({ name }).returning('id').executeTakeFirstOrThrow();
        await trx.insertInto('departments').values(departments.map((d) => ({ faculty_id: f.id, name: d }))).execute();
      }

      const year = new Date().getFullYear();
      const open = await event(trx, ids.yonetici, {
        slug: `kis-game-jam-${year + 1}`, name: 'Kış Game Jam', year: year + 1, tagline: 'Beş günlük eğitim, 48 saatlik geliştirme',
        description: 'Oyun geliştirmeye yeni başlayanlar ve bir oyunu baştan sona bitirmek isteyenler için hazırlanan kamp ve yarışma. Eğitimlerde oyun motoru, bölüm tasarımı ve piksel sanatı işlenir; ardından takımlar 48 saat boyunca kendi oyununu geliştirir.',
        days: [-6, 12, 18, 26, 31, 32, 34, 36], programmers: 16, designers: 8, colors: ['#5b2a86', '#ff8f5e', '#fbf7ff', '#22113a'],
      });
      const running = await event(trx, ids.yonetici, {
        slug: `guz-oyun-kampi-${year}`, name: 'Güz Oyun Kampı', year, tagline: 'Eğitim kampı devam ediyor',
        description: 'Programcı ve tasarımcıların birlikte çalıştığı güz dönemi kampı. Eğitimler tamamlandığında karma takımlar kurulur ve Game Jam başlar.',
        days: [-40, -20, -14, -2, 4, 5, 7, 9], programmers: 16, designers: 8, colors: ['#0b6e4f', '#f2c14e', '#f6fbf4', '#10291f'],
      });
      const done = await event(trx, ids.yonetici, {
        slug: `ilk-adim-game-jam-${year - 1}`, name: 'İlk Adım Game Jam', year: year - 1, tagline: 'Sekiz takım, sekiz oyun',
        description: 'Platformdaki ilk etkinlik. Eğitim kampının ardından sekiz takım 48 saatte birer oyun tamamladı.',
        days: [-420, -400, -395, -385, -380, -379, -377, -375], programmers: 16, designers: 8, colors: ['#b3261e', '#2fc4b2', '#fff8f6', '#33100d'],
      });

      const staff: [Person, Role][] = [['organizator', 'organizer'], ['organizator2', 'organizer'], ['egitmen', 'instructor'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['juri2', 'jury']];
      // Aynı kişinin farklı etkinliklerde farklı rolleri: Selin Korkmaz kış etkinliğinde jüri, güzde organizatör.
      await grant(trx, open, [['organizator', 'organizer'], ['egitmen', 'instructor'], ['yardimci', 'assistant_instructor'], ['organizator2', 'jury'], ['juri', 'jury']], ids);
      await grant(trx, running, [['organizator2', 'organizer'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['katilimci', 'participant']], ids);
      await grant(trx, done, [...staff, ['katilimci', 'participant']], ids);
      const passwordOf = { password_hash: passwordHash, status: 'active' as const, email_verified_at: new Date() };
      const students: string[] = [];
      for (const [n, name] of STUDENTS.entries()) students.push((await trx.insertInto('users').values({ email: `ogrenci${n + 1}@ogrenci.example.com`, full_name: name, ...passwordOf }).returning('id').executeTakeFirstOrThrow()).id);
      await applicants(trx, done, students.slice(0, 6), 'rejected', []);
      // İlk öğrenci başvurusuzdur; başvuru formu onunla denenebilir.
      await applicants(trx, open, students.slice(1), 'submitted', [ids.organizator]);
      await trx.updateTable('events').set({ status: 'archived', archived_at: at(-370) }).where('id', '=', done).execute();
    });
  } finally {
    await db.destroy();
  }
}

const STUDENTS = ['Zeynep Aydın', 'Emir Kılıç', 'Elif Çetin', 'Yusuf Koç', 'Azra Polat', 'Kerem Özkan', 'Melis Güneş', 'Baran Tekin', 'Duru Aslan', 'Arda Şimşek', 'Nehir Avcı', 'Efe Bozkurt', 'Lina Yavuz', 'Can Erdoğdu', 'Mira Taş', 'Ali Rüzgâr'];

async function applicants(trx: Trx, eventId: string, userIds: string[], status: 'submitted' | 'rejected', reviewers: string[]) {
  const departments = await trx.selectFrom('departments').select(['id', 'faculty_id', 'name']).orderBy('name').execute();
  const criteria = await trx.selectFrom('evaluation_criteria').select('id').where('event_id', '=', eventId).where('scope', '=', 'application').execute();
  const root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  await mkdir(root, { recursive: true });
  for (const [i, userId] of userIds.entries()) {
    const u = await trx.selectFrom('users').select(['email', 'full_name']).where('id', '=', userId).executeTakeFirstOrThrow();
    const n = Number(u.email.match(/\d+/)![0]);
    const designer = n % 3 === 0;
    const d = designer ? departments.find((x) => x.name === 'Görsel İletişim Tasarımı')! : departments[n % departments.length];
    const gpa = 2.1 + ((n * 37) % 18) / 10;
    const pdf = samplePdf(['ORNEK TRANSKRIPT', 'Bu belge deneme verisidir, gercek bir ogrenciye ait degildir.', `Ogrenci no: ${2099100000 + n}`, `Genel not ortalamasi: ${gpa.toFixed(2)}`]);
    const key = `${randomUUID()}.pdf`;
    await writeFile(join(root, key), pdf, { mode: 0o600 });
    const file = await trx.insertInto('files').values({ owner_id: userId, event_id: eventId, purpose: 'transcript', visibility: 'private', original_name: 'ornek-transkript.pdf', storage_key: key, mime_type: 'application/pdf', size_bytes: pdf.length, sha256: createHash('sha256').update(pdf).digest() }).returning('id').executeTakeFirstOrThrow();
    const verified = i % 4 !== 3;
    const { id } = await trx.insertInto('applications').values({
      event_id: eventId, user_id: userId, full_name: u.full_name, student_no: String(2099100000 + n), phone: `0500 000 00 ${String(n).padStart(2, '0')}`, email: u.email, faculty_id: d.faculty_id, department_id: d.id, class_year: 1 + (n % 4), gpa,
      category: designer ? 'designer' : 'programmer', transcript_file_id: file.id, status, previously_rejected: status === 'submitted' && n <= 6, student_verified_at: verified ? new Date() : null,
      experience: n % 2 ? 'Bir derste küçük bir platform oyunu yaptım.' : null, tools: designer ? 'Figma, Aseprite, Blender' : 'C#, Unity, Git', motivation: 'Bir oyunu ekiple baştan sona tamamlamak ve bitirmeyi öğrenmek istiyorum.',
    }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('role_assignments').values({ user_id: userId, role: 'applicant', event_id: eventId }).execute();
    for (const reviewer of i % 5 === 4 ? [] : reviewers) {
      const r = await trx.insertInto('application_reviews').values({ application_id: id, reviewer_id: reviewer }).returning('id').executeTakeFirstOrThrow();
      await trx.insertInto('application_scores').values(criteria.map((c, k) => ({ review_id: r.id, criterion_id: c.id, score: 4 + ((n * 5 + k * 3) % 7) }))).execute();
    }
  }
}

interface EventSeed { slug: string; name: string; year: number; tagline: string; description: string; days: number[]; programmers: number; designers: number; colors: [string, string, string, string] }
async function event(trx: Trx, adminId: string, e: EventSeed) {
  const [d0, d1, d2, d3, d4, d5, d6, d7] = e.days;
  const { id } = await trx.insertInto('events').values({
    slug: e.slug, name: e.name, year: e.year, tagline: e.tagline, description: e.description, location: 'Çağış Yerleşkesi, Mühendislik Fakültesi', contact_email: 'gamejam@example.com', rules: RULES,
    status: 'published', published_at: at(d0 - 7), created_by: adminId, application_starts_at: at(d0), application_ends_at: at(d1, 23), confirmation_deadline: at(d2, 23), training_starts_at: at(d3),
    training_ends_at: at(d4, 17), jam_starts_at: at(d5, 10), jam_ends_at: at(d6, 10), results_at: at(d7, 18), programmer_quota: e.programmers, designer_quota: e.designers,
  }).returning('id').executeTakeFirstOrThrow();
  await trx.insertInto('event_themes').values({ event_id: id, color_primary: e.colors[0], color_accent: e.colors[1], color_surface: e.colors[2], color_text: e.colors[3] }).execute();
  await trx.insertInto('event_faqs').values([
    { event_id: id, sort_order: 1, question: 'Daha önce oyun yapmadım, başvurabilir miyim?', answer: 'Evet. Eğitimler temel seviyeden başlar.' },
    { event_id: id, sort_order: 2, question: 'Takımımı kendim kurabilir miyim?', answer: 'Hayır. Takımlar, programcı ve tasarımcı dengesi gözetilerek rastgele oluşturulur.' },
    { event_id: id, sort_order: 3, question: 'Bilgisayar getirmem gerekiyor mu?', answer: 'Kendi bilgisayarını getirmen önerilir. İhtiyacı olanlar için sınırlı sayıda laboratuvar bilgisayarı ayrılır.' },
  ]).execute();
  await writeFields(trx, id, DEFAULT_FIELDS);
  await trx.insertInto('evaluation_criteria').values([
    { event_id: id, scope: 'application', name: 'Motivasyon', weight: 40, sort_order: 1 }, { event_id: id, scope: 'application', name: 'Teknik veya tasarım birikimi', weight: 35, sort_order: 2 }, { event_id: id, scope: 'application', name: 'Akademik durum', weight: 25, sort_order: 3 },
    { event_id: id, scope: 'jury', name: 'Oynanış', weight: 35, sort_order: 1 }, { event_id: id, scope: 'jury', name: 'Görsel ve ses', weight: 25, sort_order: 2 }, { event_id: id, scope: 'jury', name: 'Temaya uygunluk', weight: 20, sort_order: 3 }, { event_id: id, scope: 'jury', name: 'Teknik uygulama', weight: 20, sort_order: 4 },
  ]).execute();
  return id;
}
async function grant(trx: Trx, eventId: string, list: [Person, Role][], ids: Record<Person, string>) {
  await trx.insertInto('role_assignments').values(list.map(([p, role]) => ({ user_id: ids[p], role, event_id: eventId }))).execute();
}

if (require.main === module) {
  loadEnvFile();
  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 10) { console.error('SEED_PASSWORD en az 10 karakter olmalı.'); process.exit(1); }
  seed(process.env.DATABASE_URL!, password).then(
    () => console.log(`Örnek veri eklendi. Hesaplar: ${Object.keys(PEOPLE).map((p) => `${p}@example.com`).join(', ')}, ogrenci1@ogrenci.example.com - ogrenci16@ogrenci.example.com. Şifre: .env içindeki SEED_PASSWORD.`),
    (e) => { console.error(e.message); process.exit(1); });
}
