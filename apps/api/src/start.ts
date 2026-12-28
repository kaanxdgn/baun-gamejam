import { loadEnvFile, readConfig } from './config';
import { createDatabase } from './db/database';
import { migrate } from './db/migrate';
import { seed, storeBlobs } from './db/seed';

/** Üretim açılışı: ayarları denetle, migrasyonları uygula, istenmişse boş veritabanına örnek veriyi ekle, sunucuyu başlat. */
async function main() {
  loadEnvFile();
  const config = readConfig();
  await migrate(config.DATABASE_URL);
  if (process.env.SEED_DEMO === '1') {
    const db = createDatabase(config.DATABASE_URL);
    const empty = !(await db.selectFrom('users').select('id').limit(1).executeTakeFirst());
    if (empty) {
      if ((process.env.SEED_PASSWORD ?? '').length < 10) throw new Error('SEED_DEMO=1 iken SEED_PASSWORD en az 10 karakter olmalı.');
      await seed(config.DATABASE_URL, process.env.SEED_PASSWORD!);
      if (config.STORAGE === 'database') await storeBlobs(db);
      console.log('Örnek veri eklendi.');
    }
    await db.destroy();
  }
  await import('./main');
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
