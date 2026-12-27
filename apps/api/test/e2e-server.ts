import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { seed } from '../src/db/seed';
import { resetTestDatabase } from './run';

/** Uçtan uca testlerin sunucusu: temiz veritabanı, örnek veri, derlenmiş arayüz. */
async function main() {
  process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'gj-e2e-'));
  const url = await resetTestDatabase();
  await seed(url, process.env.E2E_PASSWORD!);
  const app = await createApp(readConfig({ ...process.env, NODE_ENV: 'development', DATABASE_URL: url, APP_URL: 'http://localhost:3100', SMTP_URL: '' }));
  await app.listen(3100);
}
main().catch((e) => { console.error(e); process.exit(1); });
