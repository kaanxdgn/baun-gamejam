import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sql } from 'kysely';
import { API_ROOT, loadEnvFile } from '../config';
import { createDatabase, type Database } from '../db/database';
import { explainDb } from '../db/explain';
import { ESKI_BASLIKLAR, galeriResmi, galeriSahnesi } from '../db/ornek-galeri';
import { ORNEK_OYUNLAR, ornekOyun, oyunZip, sahneResmi } from '../db/ornek-oyunlar';

const ESKI_NASIL = 'Sol ve sağ ok tuşları veya fare.';
interface Yeni { key: string; data: Buffer }

/**
 * Örnek oyunların derlemesini ve kapağını, örnek galeri resimlerini yerinde yeniler.
 * Örnek kayıt üç işaretle tanınır: sahibi example.com hesabıdır, dosya etkinlikle aynı işlemde (aynı created_at) oluşmuştur, adı örnek veridekiyle aynıdır.
 * Kullanıcının yüklediği dosya etkinlikten sonra oluştuğu için hiçbir zaman eşleşmez.
 */
export async function ornekleriYenile(db: Database, root: string, inDatabase: boolean) {
  const sahip = sql<boolean>`u.email LIKE '%example.com' AND f.created_at = e.created_at AND f.deleted_at IS NULL`;
  const oyunlar = (await sql<{ id: string; event_id: string; name: string; archived: boolean; owner_id: string; created_at: string; submission: string; cover: string | null; cover_ok: boolean; instructions: string; shots: string }>`
    SELECT g.id, g.event_id, g.name, e.status = 'archived' AS archived, f.owner_id, f.created_at::text, s.id AS submission, g.cover_file_id AS cover, g.instructions,
      EXISTS (SELECT 1 FROM files k WHERE k.id = g.cover_file_id AND k.original_name = 'kapak.webp' AND k.created_at = e.created_at) AS cover_ok,
      (SELECT count(*) FROM game_screenshots x JOIN files k ON k.id = x.file_id WHERE x.game_id = g.id AND k.created_at <> e.created_at) AS shots
    FROM games g JOIN events e ON e.id = g.event_id JOIN game_submissions s ON s.game_id = g.id JOIN files f ON f.id = s.build_file_id JOIN users u ON u.id = f.owner_id
    WHERE ${sahip} AND f.purpose = 'game_build' AND f.original_name LIKE '%.zip' AND g.name IN (${sql.join(ORNEK_OYUNLAR.map((o) => o.ad))})`.execute(db)).rows;
  const paylasimlar = (await sql<{ id: string; event_id: string; caption: string; owner_id: string; created_at: string; archived: boolean; bitti: boolean; takim: boolean }>`
    SELECT p.id, p.event_id, p.caption, f.owner_id, f.created_at::text, e.status = 'archived' AS archived, coalesce(e.results_at < e.created_at, false) AS bitti,
      EXISTS (SELECT 1 FROM games g WHERE g.event_id = e.id AND g.created_at = e.created_at) AS takim
    FROM media_posts p JOIN events e ON e.id = p.event_id JOIN files f ON f.id = p.file_id JOIN users u ON u.id = f.owner_id
    WHERE ${sahip} AND f.purpose = 'media' AND f.original_name = 'ornek.webp'`.execute(db)).rows;

  await mkdir(root, { recursive: true });
  const yazilan: string[] = [], hazir = async (data: Buffer, ext: string): Promise<Yeni> => { const key = `${randomUUID()}.${ext}`; await writeFile(join(root, key), data, { mode: 0o600, flag: 'wx' }); yazilan.push(key); return { key, data }; };
  const silinecek: string[] = [];
  let resim = 0;
  try {
    // Çizim uzun sürer; veritabanı işlemi ancak bütün dosyalar hazırken açılır.
    const oyunIsi: { o: (typeof oyunlar)[number]; poz: number; zip: Yeni; gorsel: Yeni[] }[] = [];
    const galeriIsi: { p: (typeof paylasimlar)[number]; r: Awaited<ReturnType<typeof galeriResmi>>; buyuk: Yeni; kucuk: Yeni }[] = [];
    for (const o of oyunlar) { const poz = o.archived ? 1 : 0; oyunIsi.push({ o, poz, zip: await hazir(oyunZip(o.name), 'zip'), gorsel: await Promise.all([0, 1, 2].map(async (k) => hazir(await sahneResmi(o.name, k), 'webp'))) }); }
    for (const p of paylasimlar) {
      const tur = p.bitti ? 2 : p.takim ? 1 : 0, sira = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => p.caption === ESKI_BASLIKLAR[i] || p.caption === galeriSahnesi(i, tur).baslik);
      if (sira === undefined) continue; // Açıklaması değiştirilmiş paylaşım kullanıcınındır.
      const r = await galeriResmi(sira, tur); galeriIsi.push({ p, r, buyuk: await hazir(r.buyuk, 'webp'), kucuk: await hazir(r.kucuk, 'webp') });
    }
    await db.transaction().execute(async (trx) => {
      const ekle = async (y: Yeni, s: { owner_id: string; event_id: string; created_at: string }, purpose: string, visibility: 'public' | 'team' | 'event', name: string) => {
        const { id } = await trx.insertInto('files').values({ owner_id: s.owner_id, event_id: s.event_id, purpose, visibility, original_name: name, storage_key: y.key, mime_type: y.key.endsWith('zip') ? 'application/zip' : 'image/webp', size_bytes: y.data.length, sha256: createHash('sha256').update(y.data).digest(), created_at: sql<Date>`${s.created_at}::timestamptz` as never }).returning('id').executeTakeFirstOrThrow();
        if (inDatabase) await trx.insertInto('file_blobs').values({ storage_key: y.key, data: y.data }).execute();
        return id;
      };
      const kaldir = async (id: string | null) => { if (!id) return; const f = await trx.updateTable('files').set({ deleted_at: new Date() }).where('id', '=', id).returning('storage_key').executeTakeFirst(); if (f) { silinecek.push(f.storage_key); await trx.deleteFrom('file_blobs').where('storage_key', '=', f.storage_key).execute(); } };
      // Arşiv kilidi yalnızca bu işlem boyunca, yalnızca örnek kapaklar için açılır; işlem bitince ya da geri alınınca kilit yerindedir.
      const arsiv = oyunIsi.some((x) => x.o.archived);
      if (arsiv) await sql`ALTER TABLE games DISABLE TRIGGER games_archive_guard`.execute(trx);
      for (const { o, poz, zip, gorsel } of oyunIsi) {
        const eski = await trx.selectFrom('game_submissions').select('build_file_id').where('id', '=', o.submission).executeTakeFirstOrThrow();
        await trx.updateTable('game_submissions').set({ build_file_id: await ekle(zip, o, 'game_build', 'team', `${o.name}.zip`), html5_status: 'pending', html5_error: null }).where('id', '=', o.submission).execute();
        await kaldir(eski.build_file_id);
        const alan = { ...(o.instructions === ESKI_NASIL && { instructions: ornekOyun(o.name).nasil }), ...(o.cover_ok && { cover_file_id: await ekle(gorsel[poz], o, 'game_cover', 'public', 'kapak.webp') }) };
        if (Object.keys(alan).length) await trx.updateTable('games').set(alan).where('id', '=', o.id).execute();
        if (o.cover_ok) await kaldir(o.cover); else silinecek.push(gorsel[poz].key);
        if (Number(o.shots)) { for (const k of [0, 1, 2]) if (k !== poz) silinecek.push(gorsel[k].key); continue; }
        const once = await trx.deleteFrom('game_screenshots').where('game_id', '=', o.id).returning('file_id').execute();
        for (const s of once) await kaldir(s.file_id);
        for (const k of [0, 1, 2]) if (k !== poz) await trx.insertInto('game_screenshots').values({ game_id: o.id, file_id: await ekle(gorsel[k], o, 'game_screenshot', 'public', `ekran-${k + 1}.webp`), sort_order: k }).execute();
      }
      if (arsiv) await sql`ALTER TABLE games ENABLE TRIGGER games_archive_guard`.execute(trx);
      for (const { p, r, buyuk, kucuk } of galeriIsi) {
        const eski = await trx.selectFrom('media_posts').select(['file_id', 'thumbnail_file_id']).where('id', '=', p.id).executeTakeFirstOrThrow();
        await trx.updateTable('media_posts').set({ file_id: await ekle(buyuk, p, 'media', 'event', 'ornek.webp'), thumbnail_file_id: await ekle(kucuk, p, 'media', 'event', 'ornek.webp'), caption: r.baslik, width: r.en, height: r.boy }).where('id', '=', p.id).execute();
        await kaldir(eski.file_id); await kaldir(eski.thumbnail_file_id); resim++;
      }
    });
  } catch (e) { for (const k of yazilan) await rm(join(root, k), { force: true }); throw e; }
  for (const k of silinecek) await rm(join(root, k), { force: true });
  // Açılmış eski oyun klasörü silinir; sunucu yeni ZIP'i birkaç saniye içinde kendisi açar.
  for (const o of oyunlar) await rm(join(root, 'games', o.submission), { recursive: true, force: true });
  return { oyun: oyunlar.length, resim };
}

if (require.main === module) {
  loadEnvFile();
  const db = createDatabase(process.env.DATABASE_URL!), root = process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads');
  console.log('Örnek oyunlar ve resimler hazırlanıyor, bir dakika kadar sürebilir…');
  ornekleriYenile(db, root, process.env.STORAGE === 'database').then(
    (r) => console.log(r.oyun + r.resim ? `${r.oyun} örnek oyun ve ${r.resim} galeri resmi yenilendi. Sunucu açıksa sayfayı yenilemen yeter; oyunlar birkaç saniyede hazır olur.` : 'Örnek oyun veya resim bulunamadı, hiçbir şey değiştirilmedi.'),
    (e) => { console.error(explainDb(e)); process.exitCode = 1; }).finally(() => db.destroy());
}
