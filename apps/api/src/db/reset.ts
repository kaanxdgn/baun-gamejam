import { Client } from 'pg';
import { loadEnvFile } from '../config';
import { explainDb } from './explain';
import { migrate } from './migrate';
import { seed } from './seed';

/** Yalnızca geliştirme: bütün verileri siler, tabloları ve örnek veriyi yeniden kurar. */
async function main() {
  loadEnvFile();
  const url = process.env.DATABASE_URL!;
  if (!url) throw new Error('DATABASE_URL yok');
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('Bu komut yalnızca bu bilgisayardaki geliştirme veritabanında çalışır.');
  if ((process.env.SEED_PASSWORD ?? '').length < 10) throw new Error('SEED_PASSWORD en az 10 karakter olmalı.');
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await c.end();
  await migrate(url);
  await seed(url, process.env.SEED_PASSWORD!);
  console.log('Veritabanı sıfırlandı, örnek veri eklendi.');
}
main().catch((e) => { console.error(explainDb(e)); process.exit(1); });
