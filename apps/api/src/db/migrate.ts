import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { API_ROOT, loadEnvFile } from '../config';
import { explainDb } from './explain';

/** migrations klasöründeki SQL dosyalarını sırayla ve her birini kendi transaction'ında uygular. */
export async function migrate(url: string, log: (m: string) => void = console.log) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    // İki sunucu aynı anda açılırsa biri bekler.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const applied = new Map((await client.query('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
    const dir = join(API_ROOT, 'migrations');
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = readFileSync(join(dir, name), 'utf8').replace(/\r\n/g, '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) throw new Error(`${name} uygulandıktan sonra değiştirilmiş. Yeni bir migrasyon dosyası ekle.`);
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum]);
        await client.query('COMMIT');
        log(`uygulandı: ${name}`);
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      }
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  loadEnvFile();
  migrate(process.env.DATABASE_URL!).then(() => console.log('Veritabanı güncel.'), (e) => { console.error(explainDb(e)); process.exit(1); });
}
