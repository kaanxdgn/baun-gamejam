import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CERTIFICATE_KINDS, type CertificateKind, DEFAULT_FIELDS, type EventRole, type Role } from '@gj/shared';
import { sql } from 'kysely';
import sharp from 'sharp';
import { CertificatesService } from '../certificates/certificates.service';
import { hashPassword } from '../common/crypto';
import { API_ROOT, type Config, loadEnvFile } from '../config';
import { notify } from '../mail/notices';
import { readCriteria, writeFields } from '../events/config.service';
import { createDatabase, type Database, type Trx } from './database';
import { explainDb } from './explain';
import { buildTeams } from '../jam/team-builder';
import { evaluationTotals } from '../jam/games.service';
import { rankGames } from '../jam/ranking';
import { slugify } from '../events/slug';
import { samplePdf } from './sample-pdf';
import { sampleGame } from './sample-zip';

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
  let archived = '';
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
        days: [-6, 40, 46, 54, 59, 60, 62, 64], programmers: 16, designers: 8, colors: ['#5b2a86', '#ff8f5e', '#fbf7ff', '#22113a'],
      });
      const running = await event(trx, ids.yonetici, {
        slug: `guz-oyun-kampi-${year}`, name: 'Güz Oyun Kampı', year, tagline: 'Eğitim kampı devam ediyor',
        description: 'Programcı ve tasarımcıların birlikte çalıştığı güz dönemi kampı. Eğitimler tamamlandığında karma takımlar kurulur ve Game Jam başlar.',
        days: [-40, -20, -14, -2, 26, 27, 29, 31], programmers: 16, designers: 8, colors: ['#0b6e4f', '#f2c14e', '#f6fbf4', '#10291f'],
      });
      const done = await event(trx, ids.yonetici, {
        slug: `ilk-adim-game-jam-${year - 1}`, name: 'İlk Adım Game Jam', year: year - 1, tagline: 'Sekiz takım, sekiz oyun',
        description: 'Platformdaki ilk etkinlik. Eğitim kampının ardından sekiz takım 48 saatte birer oyun tamamladı.',
        days: [-420, -400, -395, -385, -380, -379, -377, -375], programmers: 16, designers: 8, colors: ['#b3261e', '#2fc4b2', '#fff8f6', '#33100d'],
      });

      const mini = await event(trx, ids.yonetici, {
        slug: `mini-jam-${year}`, name: 'Mini Jam', year, tagline: 'Oyunlar teslim edildi, jüri değerlendiriyor',
        description: 'Hafta sonuna sığan küçük yarışma. Teslim edilen oyunları tarayıcıda oynayabilir ve favorine oy verebilirsin.',
        days: [-60, -50, -45, -40, -36, -6, -3, 24], programmers: 16, designers: 8, colors: ['#0f4c75', '#f9b233', '#f5fafe', '#0b2436'],
      });

      const staff: [Person, Role][] = [['organizator', 'organizer'], ['organizator2', 'organizer'], ['egitmen', 'instructor'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['juri2', 'jury']];
      // Aynı kişinin farklı etkinliklerde farklı rolleri: Selin Korkmaz kış etkinliğinde jüri, güzde organizatör.
      await grant(trx, open, [['organizator', 'organizer'], ['egitmen', 'instructor'], ['yardimci', 'assistant_instructor'], ['organizator2', 'jury'], ['juri', 'jury']], ids);
      await grant(trx, running, [['organizator2', 'organizer'], ['egitmen2', 'instructor'], ['yardimci', 'assistant_instructor'], ['juri', 'jury'], ['katilimci', 'participant']], ids);
      await grant(trx, mini, [['organizator', 'organizer'], ['egitmen', 'instructor'], ['juri', 'jury'], ['juri2', 'jury']], ids);
      await grant(trx, done, [...staff, ['katilimci', 'participant']], ids);
      const passwordOf = { password_hash: passwordHash, status: 'active' as const, email_verified_at: new Date() };
      const students: string[] = [];
      for (const [n, name] of STUDENTS.entries()) students.push((await trx.insertInto('users').values({ email: `ogrenci${n + 1}@ogrenci.example.com`, full_name: name, ...passwordOf }).returning('id').executeTakeFirstOrThrow()).id);
      await applicants(trx, done, students.slice(0, 6), 'rejected', [], 0);
      // İlk öğrenci başvurusuzdur; başvuru formu onunla denenebilir.
      await applicants(trx, open, students.slice(1), 'submitted', [ids.organizator], 1);
      const campers = [ids.katilimci];
      for (const [n, name] of CAMPERS.entries()) campers.push((await trx.insertInto('users').values({ email: `kampci${n + 1}@ogrenci.example.com`, full_name: name, ...passwordOf }).returning('id').executeTakeFirstOrThrow()).id);
      await applicants(trx, running, campers, 'accepted', [], 99);
      await camp(trx, running, ids, campers);
      await creative(trx, running, campers.slice(0, 21));
      await trx.insertInto('jam_themes').values({ event_id: running, title: 'Geri dönen her şey', description: 'Bu metin yarışma başlayana kadar yalnızca organizatörlere görünür.', reveal_at: at(27, 10) }).execute();
      for (const [eventId, day, kind] of [[mini, -46, 'judging'], [done, -396, 'finished']] as const) {
        await applicants(trx, eventId, campers, 'accepted', [], 99, day);
        await jam(trx, eventId, kind, ids, campers);
        await pastCamp(trx, eventId, kind === 'judging' ? -40 : -385, ids, campers);
      }
      for (const [eventId, day, people] of [[open, -5, students.slice(1, 4)], [running, -2, campers], [mini, -5, campers], [done, -378, campers]] as const) await community(trx, eventId, day, eventId === running ? ids.organizator2 : ids.organizator, [...people], eventId === open);
      await trx.updateTable('events').set({ status: 'archived', archived_at: at(-370) }).where('id', '=', done).execute();
      archived = done;
    });
    // Belgeler uygulamanın kendi kurallarıyla düzenlenir. Örnek kişilere posta gitmez, kuyruk kapatılır.
    const certificates = new CertificatesService(db, { APP_URL: '' } as Config);
    for (const kind of Object.keys(CERTIFICATE_KINDS) as CertificateKind[]) await certificates.issueAll(null, archived, kind);
    await db.updateTable('email_outbox').set({ status: 'sent', sent_at: new Date() }).execute();
  } finally {
    await db.destroy();
  }
}

const STUDENTS = ['Zeynep Aydın', 'Emir Kılıç', 'Elif Çetin', 'Yusuf Koç', 'Azra Polat', 'Kerem Özkan', 'Melis Güneş', 'Baran Tekin', 'Duru Aslan', 'Arda Şimşek', 'Nehir Avcı', 'Efe Bozkurt', 'Lina Yavuz', 'Can Erdoğdu', 'Mira Taş', 'Ali Rüzgâr'];

async function applicants(trx: Trx, eventId: string, userIds: string[], status: 'submitted' | 'rejected' | 'accepted', reviewers: string[], offset: number, confirmDay = -16) {
  const departments = await trx.selectFrom('departments').select(['id', 'faculty_id', 'name']).orderBy('name').execute();
  const criteria = await trx.selectFrom('evaluation_criteria').select('id').where('event_id', '=', eventId).where('scope', '=', 'application').execute();
  const root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  await mkdir(root, { recursive: true });
  for (const [i, userId] of userIds.entries()) {
    const u = await trx.selectFrom('users').select(['email', 'full_name']).where('id', '=', userId).executeTakeFirstOrThrow();
    const n = i + 1 + offset;
    const designer = n % 3 === 0;
    const d = designer ? departments.find((x) => x.name === 'Görsel İletişim Tasarımı')! : departments[n % departments.length];
    const gpa = 2.1 + ((n * 37) % 18) / 10;
    const pdf = samplePdf(['ORNEK TRANSKRIPT', 'Bu belge deneme verisidir, gercek bir ogrenciye ait degildir.', `Ogrenci no: ${2099100000 + n}`, `Genel not ortalamasi: ${gpa.toFixed(2)}`]);
    const key = `${randomUUID()}.pdf`;
    await writeFile(join(root, key), pdf, { mode: 0o600 });
    const file = await trx.insertInto('files').values({ owner_id: userId, event_id: eventId, purpose: 'transcript', visibility: 'private', original_name: 'ornek-transkript.pdf', storage_key: key, mime_type: 'application/pdf', size_bytes: pdf.length, sha256: createHash('sha256').update(pdf).digest() }).returning('id').executeTakeFirstOrThrow();
    const verified = status !== 'submitted' || i % 4 !== 3;
    const { id } = await trx.insertInto('applications').values({
      event_id: eventId, user_id: userId, full_name: u.full_name, student_no: String(2099100000 + n), phone: `0500 000 ${String(n).padStart(4, '0')}`, email: u.email, faculty_id: d.faculty_id, department_id: d.id, class_year: 1 + (n % 4), gpa,
      category: designer ? 'designer' : 'programmer', transcript_file_id: file.id, status, previously_rejected: status === 'submitted' && n <= 6, student_verified_at: verified ? new Date() : null,
      experience: n % 2 ? 'Bir derste küçük bir platform oyunu yaptım.' : null, tools: designer ? 'Figma, Aseprite, Blender' : 'C#, Unity, Git', motivation: 'Bir oyunu ekiple baştan sona tamamlamak ve bitirmeyi öğrenmek istiyorum.',
    }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('role_assignments').values({ user_id: userId, role: 'applicant', event_id: eventId }).execute();
    if (status === 'accepted') {
      await trx.insertInto('invitations').values({ application_id: id, status: 'confirmed', respond_by: at(confirmDay + 2, 23), responded_at: at(confirmDay) }).execute();
      await trx.insertInto('role_assignments').values({ user_id: userId, role: 'participant', event_id: eventId }).onConflict((oc) => oc.columns(['user_id', 'role', 'event_id']).doNothing()).execute();
    }
    for (const reviewer of i % 5 === 4 ? [] : reviewers) {
      const r = await trx.insertInto('application_reviews').values({ application_id: id, reviewer_id: reviewer }).returning('id').executeTakeFirstOrThrow();
      await trx.insertInto('application_scores').values(criteria.map((c, k) => ({ review_id: r.id, criterion_id: c.id, score: 4 + ((n * 5 + k * 3) % 7) }))).execute();
    }
  }
}

const CAMPERS = ['Deniz Karaca', 'Ada Sönmez', 'Mete Arslan', 'Ceren Uysal', 'Kuzey Doğan', 'Eylül Kaplan', 'Atlas Yücel', 'Asya Keskin', 'Poyraz Güler', 'Derin Aktaş', 'Toprak Işık', 'Nil Karataş', 'Çınar Öz', 'Bade Turan', 'Rüzgâr Ateş', 'Ela Bulut', 'Doruk Sarı', 'İpek Coşkun', 'Alp Eren Tan', 'Masal Yalın', 'Ege Sezer', 'Lara Duman', 'Onur Bayrak'];

/** Güz kampı: biten eğitimlerin yoklaması ve hakedişi, gelecek eğitimlerin programı. */
async function camp(trx: Trx, eventId: string, ids: Record<Person, string>, campers: string[]) {
  const program = [
    { day: -2, from: 10, to: 13, title: 'Unity’ye giriş', body: 'Arayüz, sahne, bileşenler ve ilk hareket kodu.' }, { day: -1, from: 10, to: 12, title: 'Piksel sanatı ve animasyon', body: 'Palet seçimi, karakter çizimi ve dört kareli yürüme döngüsü.' },
    { day: 1, from: 10, to: 13, title: 'Bölüm tasarımı', body: 'Zorluk eğrisi, öğretici bölüm ve oyuncu testleri.' }, { day: 2, from: 13, to: 16, title: 'Ses ve oyun hissi', body: 'Ses efektleri, kamera sarsıntısı ve geri bildirim.' }, { day: 3, from: 10, to: 12, title: 'Git ile takım çalışması', body: 'Dal açma, birleştirme ve sahne dosyalarında çakışma çözme.' },
    { day: 9, from: 10, to: 13, title: 'Yapay zekâ ile düşman davranışı', body: 'Durum makineleri ve basit yol bulma.' }, { day: 16, from: 10, to: 12, title: 'Arayüz tasarımı', body: 'Menü, geri bildirim ve okunabilirlik.' }, { day: 23, from: 13, to: 16, title: 'Derleme ve yayınlama', body: 'Web ve masaüstü çıktısı alma, son kontrol listesi.' },
  ];
  const staff = [{ user: ids.egitmen2, role: 'instructor' as const, rate: 60000 }, { user: ids.yardimci, role: 'assistant_instructor' as const, rate: 35000 }];
  await trx.insertInto('fee_rates').values(staff.map((s) => ({ event_id: eventId, user_id: s.user, role: s.role, hourly_rate_kurus: s.rate }))).execute();
  for (const [k, p] of program.entries()) {
    const minutes = (p.to - p.from) * 60, done = p.day < 0;
    const { id } = await trx.insertInto('trainings').values({ event_id: eventId, title: p.title, description: p.body, location: 'Mühendislik Fakültesi, Laboratuvar 2', starts_at: at(p.day, p.from), ends_at: at(p.day, p.to) }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('training_staff').values(staff.map((s) => ({ training_id: id, user_id: s.user, role: s.role }))).execute();
    await trx.insertInto('earnings').values(staff.map((s, i) => ({
      training_id: id, user_id: s.user, role: s.role, planned_minutes: minutes, ...(done && { actual_minutes: minutes }),
      ...(k === 0 && { approved_minutes: minutes, rate_kurus_snapshot: s.rate, amount_kurus: (minutes * s.rate) / 60, approved_by: ids.organizator2, approved_at: at(-1, 18), status: i === 0 ? ('paid' as const) : ('pending_payment' as const), ...(i === 0 && { paid_at: at(-1, 19), payment_note: 'Örnek ödeme' }) }),
    }))).execute();
    if (!done) continue;
    await trx.insertInto('training_materials').values([{ training_id: id, kind: 'note', title: 'Ders özeti', body: `${p.title}: derste yapılan örneği evde baştan kurup bir özellik ekle.`, created_by: ids.egitmen2 }, { training_id: id, kind: 'link', title: 'Unity belgeleri', url: 'https://docs.unity3d.com/Manual/index.html', created_by: ids.egitmen2 }]).execute();
    const s = await trx.insertInto('attendance_sessions').values({ training_id: id, label: 'Derse giriş', starts_at: at(p.day, p.from), late_after: new Date(at(p.day, p.from).getTime() + 15 * 60_000), closes_at: at(p.day, p.from + 1), processed_at: at(p.day, p.from + 1), created_by: ids.egitmen2 }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('attendance_records').values(campers.map((user_id, i) => { const status = (i + k) % 11 === 5 ? ('absent' as const) : (i + k) % 7 === 3 ? ('late' as const) : i === 8 ? ('excused' as const) : ('present' as const); return { session_id: s.id, user_id, status, source: status === 'absent' ? 'system' : status === 'excused' ? 'manual' : 'qr', recorded_at: at(p.day, p.from) }; })).execute();
    const q = await trx.insertInto('training_questions').values({ training_id: id, author_id: campers[k + 1], body: k ? 'Paletteki renk sayısını kaçta tutmalıyız?' : 'Rigidbody ile Transform hareketi arasındaki fark ne?' }).returning('id').executeTakeFirstOrThrow();
    if (!k) await trx.insertInto('training_answers').values({ question_id: q.id, author_id: ids.egitmen2, body: 'Rigidbody fizik motoruna uyar ve çarpışmaları hesaba katar, Transform nesneyi doğrudan taşır.' }).execute();
    await trx.insertInto('training_ratings').values(campers.slice(0, 6).map((user_id, i) => ({ training_id: id, user_id, rating: 3 + (i % 3), comment: i === 1 ? 'Örnekler anlaşılırdı.' : null }))).execute();
  }
}

const WORDS = ['ada', 'yankı', 'pusula', 'köprü', 'fener', 'rüzgâr', 'tohum', 'gölge', 'harita', 'saat'];
const COLORS = ['#e4572e', '#17bebb', '#ffc914', '#2e282a', '#76b041', '#6a4c93'];
async function creative(trx: Trx, eventId: string, people: string[]) {
  await trx.insertInto('creative_inputs').values(people.flatMap((user_id, i) => [
    { event_id: eventId, user_id, kind: 'kavram', position: 1, value: WORDS[i % 10] }, { event_id: eventId, user_id, kind: 'kavram', position: 2, value: WORDS[(i * 3 + 4) % 10] },
    { event_id: eventId, user_id, kind: 'renk', position: 1, value: COLORS[i % 6] }, { event_id: eventId, user_id, kind: 'renk', position: 2, value: COLORS[(i + 2) % 6] },
    { event_id: eventId, user_id, kind: 'cumle', position: 1, value: `Kahraman, kaybettiği ${WORDS[(i + 5) % 10]} için yola çıkar.` },
  ])).execute();
}

const GAMES: [team: string, game: string, genre: string, about: string][] = [
  ['Zeytin Dalı', 'Son Hasat', 'Refleks', 'Fırtına gelmeden düşen zeytinleri topla. Her sepet, bir sonraki hasadı hızlandırır.'], ['Kırık Pusula', 'Kuzeyi Unut', 'Bulmaca', 'Pusulanın yanlış yönü gösterdiği bir adada, haritayı kendi izlerinle yeniden çiz.'],
  ['Gece Vardiyası', 'Fenerci', 'Macera', 'Terk edilmiş bir feneri tek başına çalıştır ve gemileri kıyıya ulaştır.'], ['Yedi Piksel', 'Küçük Dev', 'Platform', 'Yalnızca yedi piksel boyunda bir devin şehre geri dönüşü.'],
  ['Çay Molası', 'Demlik', 'Yönetim', 'Kalabalık bir istasyonda doğru çayı doğru yolcuya yetiştir.'], ['Rüzgârgülü', 'Uçurtma Hattı', 'Uçuş', 'Uçurtmanı elektrik tellerinin arasından geçirip kayıp mektupları taşı.'],
  ['Taş Kâğıt', 'Origami Savaşı', 'Strateji', 'Katladığın kâğıtların biçimi, ordunun gücünü belirler.'], ['Mavi Ekran', 'Hata Ayıkla', 'Bulmaca', 'Bir bilgisayarın içinde dolaş, bozuk satırları bulup yerine koy.'],
];
const hex = (n: number) => COLORS[n % COLORS.length];

/** Takımlar, teslimler ve jüri puanları. judging: değerlendirme ve halk oylaması sürüyor; finished: sonuçlar kesinleşmiş. */
async function jam(trx: Trx, eventId: string, kind: 'judging' | 'finished', ids: Record<Person, string>, people: string[]) {
  const e = await trx.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirstOrThrow();
  const [starts, ends] = [e.jam_starts_at!, e.jam_ends_at!];
  const cats = await trx.selectFrom('applications as a').innerJoin('users as u', 'u.id', 'a.user_id').select(['a.user_id', 'a.category', 'u.full_name']).where('a.event_id', '=', eventId).where('a.user_id', 'in', people).execute();
  await creative(trx, eventId, people);
  const rules = { count: 8, programmers: 2, designers: 1 }, seed = `ornek-${kind}`;
  const built = buildTeams(cats.map((c) => ({ userId: c.user_id, fullName: c.full_name, category: c.category })), rules, seed);
  if (!built.ok) throw new Error(built.message);
  const generation = await trx.insertInto('team_generations').values({ event_id: eventId, seed, rules: JSON.stringify(rules), proposal: JSON.stringify({ teams: built.teams, extras: 0 }), created_by: ids.organizator, applied_at: starts }).returning('id').executeTakeFirstOrThrow();
  await trx.insertInto('jam_themes').values({ event_id: eventId, title: kind === 'judging' ? 'Yarım kalan' : 'Son bir şans', description: 'Temayı mekaniğe, hikâyeye veya görsele taşıyabilirsiniz.', reveal_at: starts }).execute();
  const root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  const file = async (data: Buffer, o: { owner: string; purpose: string; visibility: 'public' | 'team'; ext: string; mime: string; name: string }) => {
    const key = `${randomUUID()}.${o.ext}`;
    await writeFile(join(root, key), data, { mode: 0o600 });
    return (await trx.insertInto('files').values({ owner_id: o.owner, event_id: eventId, purpose: o.purpose, visibility: o.visibility, original_name: o.name, storage_key: key, mime_type: o.mime, size_bytes: data.length, sha256: createHash('sha256').update(data).digest() }).returning('id').executeTakeFirstOrThrow()).id;
  };
  const gameIds: string[] = [];
  for (const [i, t] of built.teams.entries()) {
    const [teamName, name, genre, about] = GAMES[(i + (kind === 'judging' ? 3 : 0)) % GAMES.length];
    const members = t.members.map((m) => m.userId);
    const team = await trx.insertInto('teams').values({ event_id: eventId, name: teamName, profile: 'Örnek takım.', generation_id: generation.id }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('team_members').values(t.members.map((m, k) => ({ team_id: team.id, event_id: eventId, user_id: m.userId, category: m.category, duty: m.category === 'designer' ? 'Görsel tasarım' : k ? 'Oynanış programlama' : 'Bölüm tasarımı', joined_at: starts }))).execute();
    await trx.insertInto('team_tasks').values([{ team_id: team.id, title: 'Ana döngüyü kur', status: 'done', assignee_id: members[0], created_by: members[0] }, { team_id: team.id, title: 'Ses efektlerini ekle', status: 'done', assignee_id: members[2], created_by: members[0] }]).execute();
    await trx.insertInto('devlogs').values({ team_id: team.id, author_id: members[1], title: 'İlk oynanabilir sürüm', body: 'Temel mekanik çalışıyor. Yarın zorluk ayarı ve sesler var.', created_at: new Date(starts.getTime() + 20 * 3600_000) }).execute();
    const cover = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="${hex(i)}"/><circle cx="${200 + i * 70}" cy="${190 + (i % 3) * 60}" r="${90 + i * 9}" fill="${hex(i + 2)}"/><path d="M0 540 L${260 + i * 40} ${330 - (i % 4) * 25} L560 540Z" fill="${hex(i + 4)}"/><path d="M380 540 L${650 + i * 15} ${280 + (i % 3) * 30} L960 540Z" fill="${hex(i + 1)}"/></svg>`)).webp({ quality: 85 }).toBuffer();
    const coverId = await file(cover, { owner: members[0], purpose: 'game_cover', visibility: 'public', ext: 'webp', mime: 'image/webp', name: 'kapak.webp' });
    const g = await trx.insertInto('games').values({ event_id: eventId, team_id: team.id, slug: slugify(name), name, description: about, genre, engine: 'HTML5 Canvas', technologies: ['JavaScript', 'Aseprite'], instructions: 'Sol ve sağ ok tuşları veya fare.', cover_file_id: coverId, published_at: ends, published_by: ids.organizator }).returning('id').executeTakeFirstOrThrow();
    const build = await file(sampleGame(name, hex(i)), { owner: members[0], purpose: 'game_build', visibility: 'team', ext: 'zip', mime: 'application/zip', name: `${slugify(name)}.zip` });
    await trx.insertInto('game_submissions').values([
      { game_id: g.id, version_no: 1, notes: 'İlk sürüm', source_url: 'https://github.com/example/ornek-oyun', submitted_by: members[0], submitted_at: new Date(ends.getTime() - 20 * 3600_000) },
      { game_id: g.id, version_no: 2, notes: 'Denge ayarları ve sesler', build_file_id: build, html5_status: 'pending', is_final: true, submitted_by: members[1], submitted_at: new Date(ends.getTime() - (i + 1) * 1800_000) },
    ]).execute();
    gameIds.push(g.id);
  }
  const criteria = await readCriteria(trx, eventId, 'jury');
  for (const [j, jury] of [ids.juri, ids.juri2].entries()) for (const [i, game] of gameIds.entries()) {
    if (kind === 'judging' && (j === 1 || i > 2)) continue;
    const { id } = await trx.insertInto('jury_evaluations').values({ event_id: eventId, game_id: game, jury_id: jury, feedback: 'Fikir net ve kontroller tepkili. Öğretici bölüm biraz daha kısa olabilir.' }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('jury_scores').values(criteria.map((c, k) => ({ evaluation_id: id, event_id: eventId, criterion_id: c.id, score: [7, 6, 9, 4, 8, 3, 7.5, 5][i] + ((i * k + j) % 3) - 1 }))).execute();
    await trx.updateTable('jury_evaluations').set({ status: 'submitted', submitted_at: new Date(ends.getTime() + 86_400_000) }).where('id', '=', id).execute();
  }
  if (kind === 'judging') {
    await trx.updateTable('events').set({ settings: JSON.stringify({ ...(e.settings as object), voting: { enabled: true, startsAt: ends.toISOString(), endsAt: at(22, 18).toISOString(), audience: 'all' } }) }).where('id', '=', eventId).execute();
    await trx.insertInto('awards').values([{ event_id: eventId, name: 'Birincilik', kind: 'overall', place: 1, sort_order: 0 }, { event_id: eventId, name: 'Halkın favorisi', kind: 'public_vote', sort_order: 1 }]).execute();
    return;
  }
  const totals = await evaluationTotals(trx, { eventId });
  const ranked = rankGames(gameIds.map((id, i) => ({ id, name: GAMES[i][1], evaluations: totals.filter((x) => x.gameId === id) })), criteria, 'criteria');
  await trx.insertInto('game_results').values(ranked.map((r) => ({ game_id: r.id, event_id: eventId, final_score: r.score, rank: r.rank, tie_break_note: r.note, calculated_at: new Date(ends.getTime() + 2 * 86_400_000) }))).execute();
  await trx.insertInto('public_votes').values(people.slice(0, 12).map((voter_id, i) => ({ event_id: eventId, voter_id, game_id: gameIds[i % 5 === 0 ? 1 : i % 3] }))).execute();
  const visual = (id: string) => totals.filter((x) => x.gameId === id).reduce((n, x) => n + x.parts[criteria[1].id], 0);
  const bestVisual = [...ranked].sort((a, b) => visual(b.id) - visual(a.id))[0].id;
  const favorite = (await trx.selectFrom('public_votes').select(['game_id', (eb) => eb.fn.countAll<string>().as('n')]).where('event_id', '=', eventId).groupBy('game_id').orderBy('n', 'desc').orderBy('game_id').limit(1).executeTakeFirstOrThrow()).game_id;
  await trx.insertInto('awards').values([
    ...['Birincilik', 'İkincilik', 'Üçüncülük'].map((name, i) => ({ event_id: eventId, name, kind: 'overall', place: i + 1, winner_game_id: ranked[i].id, sort_order: i })),
    { event_id: eventId, name: 'En iyi görsel ve ses', kind: 'criterion', criterion_id: criteria[1].id, winner_game_id: bestVisual, sort_order: 3 }, { event_id: eventId, name: 'Halkın favorisi', kind: 'public_vote', winner_game_id: favorite, sort_order: 4 },
  ]).execute();
  await trx.updateTable('events').set({ results_finalized_at: new Date(ends.getTime() + 2 * 86_400_000) }).where('id', '=', eventId).execute();
}

/** Biten etkinliklerin eğitim programı, yoklaması ve ödenmiş hakedişleri. */
async function pastCamp(trx: Trx, eventId: string, day: number, ids: Record<Person, string>, campers: string[]) {
  const staff = [{ user: ids.egitmen, role: 'instructor' as const, rate: 55000 }, ...((await trx.selectFrom('role_assignments').select('id').where('event_id', '=', eventId).where('user_id', '=', ids.yardimci).executeTakeFirst()) ? [{ user: ids.yardimci, role: 'assistant_instructor' as const, rate: 30000 }] : [])];
  await trx.insertInto('fee_rates').values(staff.map((s) => ({ event_id: eventId, user_id: s.user, role: s.role, hourly_rate_kurus: s.rate }))).execute();
  for (const [k, [title, from, to, body]] of ([['Oyun fikrini daraltmak', 10, 12, 'Bir fikri 48 saatte bitecek boyuta indirme.'], ['JavaScript ile ilk oyun', 10, 13, 'Oyun döngüsü, girdi ve çarpışma.'], ['Piksel sanatı atölyesi', 13, 16, 'Palet, karakter ve arka plan çizimi.'], ['Test ve yayınlama', 10, 12, 'Oyuncu testi, paketleme ve teslim.']] as const).entries()) {
    const minutes = (to - from) * 60;
    const { id } = await trx.insertInto('trainings').values({ event_id: eventId, title, description: body, location: 'Mühendislik Fakültesi, Laboratuvar 2', starts_at: at(day + k, from), ends_at: at(day + k, to) }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('training_staff').values(staff.map((s) => ({ training_id: id, user_id: s.user, role: s.role }))).execute();
    await trx.insertInto('earnings').values(staff.map((s) => ({ training_id: id, user_id: s.user, role: s.role, planned_minutes: minutes, actual_minutes: minutes, approved_minutes: minutes, rate_kurus_snapshot: s.rate, amount_kurus: (minutes * s.rate) / 60, approved_by: ids.organizator, approved_at: at(day + 5), status: 'paid' as const, paid_at: at(day + 7), payment_note: 'Örnek ödeme' }))).execute();
    const s = await trx.insertInto('attendance_sessions').values({ training_id: id, label: 'Derse giriş', starts_at: at(day + k, from), late_after: new Date(at(day + k, from).getTime() + 15 * 60_000), closes_at: at(day + k, from + 1), processed_at: at(day + k, from + 1), created_by: ids.egitmen }).returning('id').executeTakeFirstOrThrow();
    // Üç kişi devam sınırının altında kalır; katılım belgesi koşulu bu kişilerle görülür.
    await trx.insertInto('attendance_records').values(campers.map((user_id, i) => { const status = i % 8 === 7 && k > 0 ? ('absent' as const) : (i + k) % 9 === 4 ? ('late' as const) : ('present' as const); return { session_id: s.id, user_id, status, source: status === 'absent' ? 'system' : 'qr', recorded_at: at(day + k, from) }; })).execute();
    await trx.insertInto('training_ratings').values(campers.slice(0, 8).map((user_id, i) => ({ training_id: id, user_id, rating: 3 + ((i + k) % 3) }))).execute();
  }
}

/** Duyuru, galeri, sponsor, bütçe ve kaynak örnekleri. Fotoğraflar çizimdir, gerçek kişi içermez. */
async function community(trx: Trx, eventId: string, day: number, organizer: string, people: string[], upcoming: boolean) {
  const e = await trx.selectFrom('events').select(['name', 'slug']).where('id', '=', eventId).executeTakeFirstOrThrow();
  const news: { title: string; body: string; audience: EventRole[]; pub: boolean; day: number }[] = upcoming
    ? [{ title: 'Başvurular açıldı', body: 'Başvuru formunu doldururken transkriptini PDF olarak hazır bulundur.', audience: [], pub: true, day }]
    : [{ title: 'Laboratuvar girişi', body: 'Mühendislik Fakültesi’ne giriş için öğrenci kimliğini yanında getir.', audience: ['participant'], pub: false, day }, { title: `${e.name} fotoğrafları galeride`, body: 'Sen de fotoğraflarını paylaşabilir, takımını etiketleyebilirsin.', audience: ['participant', 'instructor', 'jury'], pub: true, day: day + 1 }];
  for (const n of news) {
    const { id } = await trx.insertInto('announcements').values({ event_id: eventId, title: n.title, body: n.body, audience: sql<EventRole[]>`${sql.val(n.audience)}::role_name[]` as never, is_public: n.pub, publish_at: at(n.day), dispatched_at: at(n.day), created_by: organizer }).returning('id').executeTakeFirstOrThrow();
    if (day > -100) await notify(trx, { userIds: n.audience.length ? people : [], eventId, kind: 'announcement', title: n.title, body: n.body, dedupeKey: `announcement:${id}` });
  }
  if (upcoming) await trx.insertInto('announcements').values({ event_id: eventId, title: 'Son üç gün', body: 'Başvurular üç gün sonra kapanıyor.', audience: sql<EventRole[]>`'{applicant}'::role_name[]` as never, is_public: true, publish_at: at(37), created_by: organizer }).execute();

  const sponsors: [string, string, number, string][] = [['Zeytinlik Yazılım (örnek)', 'Ana sponsor', 2_500_000, ''], ['Körfez Bilgisayar (örnek)', 'Ekipman sponsoru', 0, 'Dört dizüstü bilgisayar'], ['Kazdağı Kahve (örnek)', 'İkram sponsoru', 400_000, 'Çay ve kahve']];
  const ids: string[] = [];
  for (const [i, [name, tier, cash, kind]] of sponsors.entries()) ids.push((await trx.insertInto('sponsors').values({ event_id: eventId, name, tier, cash_kurus: cash, in_kind: kind, website: 'https://example.com', sort_order: i }).returning('id').executeTakeFirstOrThrow()).id);
  const cat: Record<string, string> = {};
  for (const [name, planned] of [['Yemek ve ikram', 1_200_000], ['Baskı ve tanıtım', 300_000], ['Ödüller', 900_000]] as const) cat[name] = (await trx.insertInto('budget_categories').values({ event_id: eventId, name, planned_kurus: planned }).returning('id').executeTakeFirstOrThrow()).id;
  await trx.insertInto('budget_entries').values([
    { event_id: eventId, direction: 'income', amount_kurus: 2_500_000, description: 'Ana sponsor desteği', sponsor_id: ids[0], occurred_on: at(day), created_by: organizer }, { event_id: eventId, direction: 'expense', amount_kurus: 145_000, description: 'Afiş ve yaka kartı', category_id: cat['Baskı ve tanıtım'], occurred_on: at(day), created_by: organizer },
    ...(upcoming ? [] : [{ event_id: eventId, direction: 'expense', amount_kurus: 780_000, description: 'Üç günlük öğle yemeği', category_id: cat['Yemek ve ikram'], occurred_on: at(day + 1), created_by: organizer }]),
  ]).execute();
  const teams = await trx.selectFrom('teams').select(['id', 'name']).where('event_id', '=', eventId).orderBy('name').execute();
  const rooms: string[] = [];
  for (const [i, name] of ['Laboratuvar 1', 'Laboratuvar 2', 'Atölye'].entries()) rooms.push((await trx.insertInto('workspaces').values({ event_id: eventId, name, capacity: 12 - i * 2, team_id: teams[i]?.id ?? null }).returning('id').executeTakeFirstOrThrow()).id);
  for (let i = 1; i <= 4; i++) {
    const q = await trx.insertInto('equipment').values({ event_id: eventId, name: i < 4 ? 'Dizüstü bilgisayar' : 'Çizim tableti', serial_no: `ORNEK-${String(i).padStart(3, '0')}` }).returning('id').executeTakeFirstOrThrow();
    if (i < 3) await trx.insertInto('equipment_allocations').values(teams[i] ? { equipment_id: q.id, team_id: teams[i].id } : { equipment_id: q.id, workspace_id: rooms[0] }).execute();
  }
  await trx.insertInto('catering_plans').values([{ event_id: eventId, served_at: at(upcoming ? 60 : day + 3, 12), title: 'Öğle yemeği', headcount: 34, notes: 'Vejetaryen seçenek var' }, { event_id: eventId, served_at: at(upcoming ? 60 : day + 3, 16), title: 'Çay ve atıştırmalık', headcount: 34 }]).execute();
  await trx.insertInto('organizer_tasks').values([{ event_id: eventId, title: 'Laboratuvar anahtarlarını al', assignee_id: organizer, due_at: at(day), status: 'done', created_by: organizer }, { event_id: eventId, title: 'Jüri yaka kartlarını bastır', assignee_id: organizer, due_at: at(Math.max(day + 4, 3)), status: day < -100 ? 'done' : 'todo', created_by: organizer }]).execute();
  if (upcoming) return;

  const root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  const save = async (data: Buffer, owner: string) => { const key = `${randomUUID()}.webp`; await writeFile(join(root, key), data, { mode: 0o600 }); return (await trx.insertInto('files').values({ owner_id: owner, event_id: eventId, purpose: 'media', visibility: 'event', original_name: 'ornek.webp', storage_key: key, mime_type: 'image/webp', size_bytes: data.length, sha256: createHash('sha256').update(data).digest() }).returning('id').executeTakeFirstOrThrow()).id; };
  const albums: string[] = [];
  for (const name of ['Eğitimler', 'Game Jam']) albums.push((await trx.insertInto('albums').values({ event_id: eventId, name }).returning('id').executeTakeFirstOrThrow()).id);
  const captions = ['Sabah oturumu başladı', 'Beyaz tahtada bölüm planı', 'Karakter eskizleri', 'Öğle arası', 'Prototip ilk kez çalıştı', 'Gece vardiyası', 'Ses kaydı', 'Son kontroller'];
  for (const [i, caption] of captions.entries()) {
    const [w, h] = i % 3 === 1 ? [1200, 1500] : [1600, 1067], author = people[(i * 3 + 1) % people.length];
    const desk = Array.from({ length: 4 }, (_, k) => `<rect x="${w * (0.08 + k * 0.23)}" y="${h * (0.52 + ((i + k) % 3) * 0.05)}" width="${w * 0.17}" height="${h * 0.14}" rx="10" fill="${hex(i + k + 1)}"/><circle cx="${w * (0.165 + k * 0.23)}" cy="${h * (0.4 + ((i + k) % 3) * 0.05)}" r="${w * 0.045}" fill="${hex(i + k + 3)}"/>`).join('');
    const full = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${hex(i + 3)}"/><rect x="${w * 0.1}" y="${h * 0.08}" width="${w * 0.8}" height="${h * 0.22}" fill="#f4f1e8"/><path d="M${w * 0.14} ${h * 0.25} L${w * 0.3} ${h * (0.12 + (i % 4) * 0.02)} L${w * 0.5} ${h * 0.22} L${w * 0.84} ${h * 0.12}" stroke="${hex(i)}" stroke-width="14" fill="none"/>${desk}<rect y="${h * 0.8}" width="${w}" height="${h * 0.2}" fill="#2e282a"/></svg>`)).webp({ quality: 82 }).toBuffer();
    const created = at(day + 1 + Math.floor(i / 3), 10 + (i % 8));
    const { id } = await trx.insertInto('media_posts').values({ event_id: eventId, album_id: albums[i < 4 ? 0 : 1], author_id: author, file_id: await save(full, author), thumbnail_file_id: await save(await sharp(full).resize({ width: 640 }).webp({ quality: 74 }).toBuffer(), author), media_type: 'image', caption, is_public: i % 4 !== 3, width: w, height: h, created_at: created > new Date() ? new Date(Date.now() - (9 - i) * 3600_000) : created }).returning('id').executeTakeFirstOrThrow();
    await trx.insertInto('media_likes').values(people.slice(i, i + 3 + (i % 5)).map((user_id) => ({ post_id: id, user_id }))).execute();
    if (i % 2 === 0) await trx.insertInto('media_comments').values({ post_id: id, author_id: people[(i + 5) % people.length], body: i ? 'Bu kareyi afişe koyalım.' : 'Harika bir gündü.' }).execute();
    await trx.insertInto('media_tags').values([...(teams[i] ? [{ post_id: id, team_id: teams[i].id }] : []), { post_id: id, user_id: people[(i + 2) % people.length] }]).execute();
    if (i === 5 && day > -100) await trx.insertInto('media_reports').values({ post_id: id, reporter_id: people[0], reason: 'Örnek bildirim: ekranda özel bir not görünüyor.' }).execute();
  }
}

/** STORAGE=database iken örnek dosyaların içeriğini veritabanına da yazar. */
export async function storeBlobs(db: Database) {
  const root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  for (const f of await db.selectFrom('files').select('storage_key').where('deleted_at', 'is', null).execute())
    await db.insertInto('file_blobs').values({ storage_key: f.storage_key, data: await readFile(join(root, f.storage_key)) }).onConflict((oc) => oc.doNothing()).execute();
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
    () => console.log(`Örnek veri eklendi. Hesaplar: ${Object.keys(PEOPLE).map((p) => `${p}@example.com`).join(', ')}, ogrenci1-16@ogrenci.example.com, kampci1-23@ogrenci.example.com. Şifre: .env içindeki SEED_PASSWORD.`),
    (e) => { console.error(explainDb(e)); process.exit(1); });
}
