import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client } from 'pg';
import { API_ROOT, loadEnvFile } from '../config';
import { explainDb } from '../db/explain';

export const uploadRoot = () => (process.env.UPLOAD_DIR ? resolve(process.env.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads'));
/** pg_dump sunucudan eski sürümde olamaz. Bilgisayarda sunucuyla aynı sürüm yoksa Docker'daki PostgreSQL araçları kullanılır. Şifre komut satırına değil ortam değişkenine yazılır; süreç listesinde görünmez. */
export function pgTool(tool: 'pg_dump' | 'pg_restore', url: string, args: string[], major: number, input?: Buffer): Buffer {
  const u = new URL(url);
  const env = { PGPASSWORD: decodeURIComponent(u.password), PGSSLMODE: u.searchParams.get('sslmode') ?? 'prefer' };
  const local = Number(spawnSync(tool, ['--version']).stdout?.toString().match(/\) (\d+)/)?.[1] ?? 0) === major;
  const target = (host: string, port: string) => ['-h', host, '-p', port, '-U', decodeURIComponent(u.username), '-d', u.pathname.slice(1)];
  const r = local ? spawnSync(tool, [...target(u.hostname, u.port || '5432'), ...args], { env: { ...process.env, ...env }, input, maxBuffer: 2 ** 31 })
    : spawnSync('docker', ['run', '--rm', '-i', '-e', 'PGPASSWORD', '-e', 'PGSSLMODE', '--add-host=host.docker.internal:host-gateway', `postgres:${major}-alpine`, tool, ...target(['localhost', '127.0.0.1'].includes(u.hostname) ? 'host.docker.internal' : u.hostname, u.port || '5432'), ...args], { env: { ...process.env, ...env }, input, maxBuffer: 2 ** 31 });
  if (r.error || r.status !== 0) throw new Error(`${tool} çalışmadı: ${r.error?.message ?? r.stderr.toString().trim().slice(0, 600)}`);
  return r.stdout;
}
export const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export async function serverMajor(url: string) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try { return Math.floor(Number((await c.query('SHOW server_version_num')).rows[0].server_version_num) / 10_000); } finally { await c.end(); }
}
export async function countRows(c: Client) {
  const out: Record<string, number> = {};
  for (const { t } of (await c.query("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1")).rows) out[t] = Number((await c.query(`SELECT count(*) AS n FROM "${t}"`)).rows[0].n);
  return out;
}
/** Döküm ve satır sayıları aynı anı görür (ortak snapshot). Yedek alınırken siteye yazılsa da ikisi uyuşur. */
async function dumpAndCount(url: string, major: number) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { id } = (await c.query('SELECT pg_export_snapshot() AS id')).rows[0];
    const dump = pgTool('pg_dump', url, ['-Fc', '--no-owner', '--no-privileges', `--snapshot=${id}`], major);
    return { dump, rows: await countRows(c) };
  } finally { await c.end(); }
}
/** Komuta yazılan göreli yol. npm komutu apps/api içinde çalıştırır; yol ise proje klasörüne göre yazılır. */
export const givenPath = (path: string) => resolve(process.env.INIT_CWD ?? '.', path);

/** Yedek klasörü: veritabanı dökümü, yüklenen dosyalar ve ikisinin doğrulama listesi. */
export async function backup(url: string, parent: string) {
  const dir = join(parent, `yedek-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
  mkdirSync(join(dir, 'dosyalar'), { recursive: true, mode: 0o700 });
  const pg = await serverMajor(url), { dump, rows } = await dumpAndCount(url, pg);
  writeFileSync(join(dir, 'veritabani.dump'), dump, { mode: 0o600 });
  const root = uploadRoot(), files: Record<string, string> = {};
  // Açılmış oyun klasörleri ZIP'ten yeniden üretilir, yedeğe girmez.
  if (existsSync(root)) for (const f of readdirSync(root, { withFileTypes: true })) if (f.isFile() && /^[0-9a-f-]{36}\.\w+$/.test(f.name)) { cpSync(join(root, f.name), join(dir, 'dosyalar', f.name)); files[f.name] = digest(readFileSync(join(dir, 'dosyalar', f.name))); }
  writeFileSync(join(dir, 'liste.json'), JSON.stringify({ createdAt: new Date().toISOString(), pg, dump: digest(dump), rows, files }, null, 2), { mode: 0o600 });
  return { dir, files: Object.keys(files).length, bytes: dump.length };
}

if (require.main === module) {
  loadEnvFile();
  backup(process.env.DATABASE_URL!, process.argv[2] ? givenPath(process.argv[2]) : join(API_ROOT, 'var', 'yedekler')).then(
    (r) => console.log(`Yedek alındı: ${r.dir}\nVeritabanı ${(r.bytes / 1024).toFixed(0)} KB, ${r.files} dosya. Bu klasör kişisel veri içerir, güvenli bir yerde sakla.`),
    (e) => { console.error(explainDb(e)); process.exit(1); });
}
