import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { loadEnvFile } from '../config';
import { explainDb } from '../db/explain';
import { countRows, digest, givenPath, pgTool, serverMajor, uploadRoot } from './backup';

interface Manifest { pg: number; dump: string; rows: Record<string, number>; files: Record<string, string> }
/** Yalnızca boş veritabanına yükler; dolu bir veritabanının üzerine yazmaz. Bozuk veya eksik yedek yüklenmeden reddedilir. */
export async function restore(dir: string, url: string) {
  if (!existsSync(join(dir, 'liste.json'))) throw new Error(`Burada yedek yok (liste.json bulunamadı): ${dir}`);
  const m = JSON.parse(readFileSync(join(dir, 'liste.json'), 'utf8')) as Manifest;
  const dump = readFileSync(join(dir, 'veritabani.dump'));
  if (digest(dump) !== m.dump) throw new Error('Veritabanı dökümü bozulmuş, yüklenmedi.');
  for (const [name, hash] of Object.entries(m.files)) if (!existsSync(join(dir, 'dosyalar', name)) || digest(readFileSync(join(dir, 'dosyalar', name))) !== hash) throw new Error(`Yedekteki dosya eksik veya bozuk: ${name}`);
  const major = await serverMajor(url);
  if (major < m.pg) throw new Error(`Yedek PostgreSQL ${m.pg} sürümünden alınmış, hedef ${major}. Hedefte en az ${m.pg} sürümü gerekir.`);
  const c = new Client({ connectionString: url });
  await c.connect();
  const tables = Number((await c.query("SELECT count(*) AS n FROM pg_tables WHERE schemaname = 'public'")).rows[0].n);
  await c.end();
  if (tables) throw new Error(`Hedef veritabanı boş değil (${tables} tablo). Yedek yalnızca yeni ve boş bir veritabanına yüklenir.`);
  pgTool('pg_restore', url, ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction'], major, dump);
  mkdirSync(uploadRoot(), { recursive: true });
  for (const name of Object.keys(m.files)) cpSync(join(dir, 'dosyalar', name), join(uploadRoot(), name));
  const check = new Client({ connectionString: url });
  await check.connect();
  const now = await countRows(check).finally(() => check.end()), wrong = Object.keys(m.rows).filter((t) => now[t] !== m.rows[t]);
  if (wrong.length) throw new Error(`Satır sayısı yedekle uyuşmuyor: ${wrong.join(', ')}`);
  return { tables: Object.keys(now).length, rows: Object.values(now).reduce((a, b) => a + b, 0), files: Object.keys(m.files).length };
}

if (require.main === module) {
  loadEnvFile();
  const dir = process.argv[2], url = process.env.RESTORE_DATABASE_URL;
  if (!dir || !url) { console.error('Kullanım: RESTORE_DATABASE_URL=postgres://… npm run restore -- <yedek klasörü>'); process.exit(1); }
  restore(givenPath(dir), url).then((r) => console.log(`Geri yüklendi ve doğrulandı: ${r.tables} tablo, ${r.rows} satır, ${r.files} dosya.`), (e) => { console.error(explainDb(e)); process.exit(1); });
}
