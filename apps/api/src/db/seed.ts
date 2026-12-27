import type { Role } from '@gj/shared';
import { hashPassword } from '../common/crypto';
import { loadEnvFile } from '../config';
import { createDatabase, type Trx } from './database';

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
      await trx.insertInto('app_settings').values({ key: 'general', value: JSON.stringify({ studentEmailDomains: ['ogr.balikesir.edu.tr'] }) }).execute();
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
        slug: `bahar-game-jam-${year - 1}`, name: 'Bahar Game Jam', year: year - 1, tagline: 'Sekiz takım, sekiz oyun',
        description: 'İlk kez düzenlenen bahar etkinliği. Eğitim kampının ardından sekiz takım 48 saatte birer oyun tamamladı.',
        days: [-420, -400, -395, -385, -380, -379, -377, -375], programmers: 16, designers: 8, colors: ['#b3261e', '#2fc4b2', '#fff8f6', '#33100d'],
      });

      const staff: [Person, Role][] = [['organizator', 'organizer'], ['organizator2', 'organizer'], ['egitmen', 'instructor'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['juri2', 'jury']];
      // Aynı kişinin farklı etkinliklerde farklı rolleri: Selin Korkmaz kış etkinliğinde jüri, güzde organizatör.
      await grant(trx, open, [['organizator', 'organizer'], ['egitmen', 'instructor'], ['yardimci', 'assistant_instructor'], ['organizator2', 'jury'], ['juri', 'jury']], ids);
      await grant(trx, running, [['organizator2', 'organizer'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['katilimci', 'participant']], ids);
      await grant(trx, done, [...staff, ['katilimci', 'participant']], ids);
      await trx.updateTable('events').set({ status: 'archived', archived_at: at(-370) }).where('id', '=', done).execute();
    });
  } finally {
    await db.destroy();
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
  await trx.insertInto('application_fields').values([
    { event_id: id, key: 'github_url', label: 'GitHub adresi', field_type: 'url', sort_order: 1 }, { event_id: id, key: 'portfolio_url', label: 'Portfolyo adresi', field_type: 'url', sort_order: 2 },
    { event_id: id, key: 'experience', label: 'Önceki oyun geliştirme deneyimi', field_type: 'textarea', sort_order: 3 }, { event_id: id, key: 'tools', label: 'Bildiğin teknoloji ve araçlar', field_type: 'textarea', sort_order: 4 },
    { event_id: id, key: 'motivation', label: 'Neden katılmak istiyorsun?', field_type: 'textarea', sort_order: 5 },
  ]).execute();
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
    () => console.log(`Örnek veri eklendi. Hesaplar: ${Object.keys(PEOPLE).map((p) => `${p}@example.com`).join(', ')}. Şifre: .env içindeki SEED_PASSWORD.`),
    (e) => { console.error(e.message); process.exit(1); });
}
