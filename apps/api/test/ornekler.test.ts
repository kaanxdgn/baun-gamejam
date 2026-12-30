import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { sql } from 'kysely';
import sharp from 'sharp';
import { galeriSvg } from '../src/db/ornek-galeri';
import { ORNEK_OYUNLAR, oyunZip, sahneSvg } from '../src/db/ornek-oyunlar';
import { CEKIRDEK } from '../src/db/ornek-oyunlar/cekirdek';
import { createDatabase } from '../src/db/database';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { inspectBuild } from '../src/files/inspect';
import { ornekleriYenile } from '../src/tools/ornekler';

test('her örnek oyun farklıdır, rastgele tuşlarla iki dakika hatasız çalışır ve çizilir', async () => {
  assert.equal(new Set(ORNEK_OYUNLAR.map((o) => o.kod)).size, 8);
  for (const o of ORNEK_OYUNLAR) {
    inspectBuild(oyunZip(o.ad), true);
    assert.doesNotMatch(o.kod + CEKIRDEK, /localStorage|https?:|fetch\(|eval\(/, o.ad);
    const son = runInNewContext(`${CEKIRDEK}\n${o.kod}\nyeniOyun(); let n = 0;
      for (; n < 7200 && !durum.bitti; n++) { if (n % 20 === 0) { giris.x = sec([-1, 0, 1]); giris.y = sec([-1, 0, 1]); giris.adim = sec(['', 'sol', 'sag', 'yukari', 'asagi']); giris.tus = sec(['', '1', '2', '3']); giris.eylem = Math.random() < 0.5; } adimla(1 / 60); }
      ({ puan: durum.puan, can: durum.can, bitti: !!durum.bitti, t: durum.t })`) as { puan: number; can: number; bitti: boolean; t: number };
    assert.ok(Number.isFinite(son.puan) && Number.isFinite(son.can) && son.t > 1, `${o.ad} ${JSON.stringify(son)}`);
    for (const poz of [0, 1, 2]) { const svg = sahneSvg(o.ad, poz); assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${o.ad} ${poz}`); assert.equal((await sharp(Buffer.from(svg)).metadata()).width, 960); }
  }
});
test('galeri sahneleri birbirinden farklı ve geçerlidir', async () => {
  const hepsi = [0, 1, 2].flatMap((tur) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => galeriSvg(i, tur)));
  assert.equal(new Set(hepsi).size, 24);
  for (const s of hepsi) { assert.doesNotMatch(s, /NaN|undefined/); assert.ok((await sharp(Buffer.from(s)).metadata()).width); }
});
test('npm run ornekler: yalnız örnek kayıtlar yenilenir, tekrar çalışır, arşiv kilidi yerinde kalır', async () => {
  // Kendi veritabanında ve klasöründe çalışır; diğer testlerin kayıtlarına karışmaz.
  const u = new URL(process.env.DATABASE_URL!), ana = createDatabase(u.href), ad = `${u.pathname.slice(1)}_ornekler`, eskiKok = process.env.UPLOAD_DIR;
  await sql`DROP DATABASE IF EXISTS ${sql.id(ad)}`.execute(ana); await sql`CREATE DATABASE ${sql.id(ad)}`.execute(ana);
  u.pathname = `/${ad}`;
  const url = u.href, root = mkdtempSync(join(tmpdir(), 'gj-ornek-')), db = createDatabase(url);
  process.env.UPLOAD_DIR = root;
  try {
    await migrate(url, () => {});
    await seed(url, 'örnek veri deneme şifresi');
    // Eski sürümün izi: eski açıklama ve nasıl oynanır metni. Kullanıcı izi: kendi kapağı, kendi açıklaması.
    await sql`UPDATE media_posts SET caption = 'Karakter eskizleri' WHERE caption LIKE 'Karakter eskizleri%'`.execute(db);
    const mini = await db.selectFrom('games as g').innerJoin('events as e', 'e.id', 'g.event_id').select(['g.id', 'g.name', 'g.cover_file_id', 'g.event_id']).where('e.status', '=', 'published').orderBy('g.name').execute();
    const [benim, ornek] = mini;
    await sql`UPDATE games SET instructions = 'Sol ve sağ ok tuşları veya fare.' WHERE id = ${ornek.id}`.execute(db);
    await sql`UPDATE files SET created_at = now() + interval '1 hour' WHERE id = ${benim.cover_file_id}`.execute(db);
    const { rows: [paylasim] } = await sql<{ id: string; file_id: string }>`UPDATE media_posts SET caption = 'Benim açıklamam' WHERE id = (SELECT id FROM media_posts WHERE caption LIKE 'Öğle%' LIMIT 1) RETURNING id, file_id`.execute(db);
    const ozet = async () => (await sql<{ s: string }>`SELECT md5(string_agg(id::text || password_hash || full_name, ',' ORDER BY id)) AS s FROM users`.execute(db)).rows[0].s;
    const once = await ozet(), dosya = () => readdirSync(root).filter((f) => /\.(webp|zip)$/.test(f)).length, sayi = dosya();
    for (let k = 0; k < 2; k++) assert.deepEqual(await ornekleriYenile(db, root, false), { oyun: 16, resim: 23 });
    assert.equal(dosya(), sayi, 'eski dosyalar birikmez');
    assert.equal(await ozet(), once);
    const oku = (id: string) => db.selectFrom('games').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    assert.equal((await oku(benim.id)).cover_file_id, benim.cover_file_id, 'kullanıcının kapağı kalır');
    assert.notEqual((await oku(ornek.id)).cover_file_id, ornek.cover_file_id);
    assert.equal((await oku(ornek.id)).instructions, ORNEK_OYUNLAR.find((o) => o.ad === ornek.name)!.nasil);
    assert.equal((await db.selectFrom('media_posts').select('file_id').where('id', '=', paylasim.id).executeTakeFirstOrThrow()).file_id, paylasim.file_id);
    assert.equal((await db.selectFrom('media_posts').select('id').where('caption', '=', 'Karakter eskizleri').execute()).length, 0);
    for (const f of await db.selectFrom('files').select('storage_key').where('deleted_at', 'is', null).execute()) assert.ok(existsSync(`${root}/${f.storage_key}`));
    await assert.rejects(sql`UPDATE games SET name = 'x' WHERE event_id IN (SELECT id FROM events WHERE status = 'archived')`.execute(db), /arsivlenmis/);
  } finally { process.env.UPLOAD_DIR = eskiKok; await db.destroy(); await sql`DROP DATABASE IF EXISTS ${sql.id(ad)}`.execute(ana); await ana.destroy(); }
});
