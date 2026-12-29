import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { API_ROOT, loadEnvFile } from '../src/config';
import { migrate } from '../src/db/migrate';

/** Yalnızca adı "test" içeren veritabanını siler ve yeniden kurar. */
export async function resetTestDatabase() {
  loadEnvFile();
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.includes('test')) throw new Error('TEST_DATABASE_URL gerekli ve veritabanı adı "test" içermeli; bu veritabanı silinir.');
  const c = new Client({ connectionString: url });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await c.end();
  await migrate(url, () => {});
  return url;
}

/** Test veritabanını sıfırlar, migrasyonları uygular, testleri (veya adı verilen dosyaları: npm test -- auth jam) çalıştırır ve reports/api-tests.xml raporunu yazar. */
async function main() {
  const url = await resetTestDatabase();
  const reports = resolve(API_ROOT, '../../reports');
  mkdirSync(reports, { recursive: true });
  const files = readdirSync(__dirname).filter((f) => f.endsWith('.test.js') && (process.argv.length < 3 || process.argv.slice(2).some((a) => f.startsWith(a)))).map((f) => join(__dirname, f));
  const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${join(reports, 'api-tests.xml')}`, ...files],
    { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'gj-test-')) } });
  process.exit(r.status ?? 1);
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
