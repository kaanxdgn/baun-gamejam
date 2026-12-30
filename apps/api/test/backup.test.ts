import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Client } from 'pg';
import { API_ROOT } from '../src/config';
import { samplePdf } from '../src/db/sample-pdf';
import { FilesService } from '../src/files/files.service';
import { backup, givenPath } from '../src/tools/backup';
import { restore } from '../src/tools/restore';
import { startApp, type TestApp } from './helpers';

let t: TestApp;
const url = process.env.DATABASE_URL!, copy = `${url.split('?')[0]}_geri`, name = new URL(copy).pathname.slice(1);
const admin = async (q: string) => { const c = new Client({ connectionString: url }); await c.connect(); await c.query(q); await c.end(); };
before(async () => { t = await startApp(); await admin(`DROP DATABASE IF EXISTS "${name}"`); await admin(`CREATE DATABASE "${name}"`); });
after(async () => { await t.close(); await admin(`DROP DATABASE IF EXISTS "${name}"`); });

/** Bilgisayarda ne pg_dump ne Docker varsa test atlanır. */
const skip = spawnSync('pg_dump', ['--version']).status !== 0 && spawnSync('docker', ['info']).status !== 0;
test('yedek boş veritabanına geri yüklenir; satırlar, dosyalar ve kilitler aynen gelir; dolu veya bozuk hedef reddedilir', { skip }, async () => {
  const files = t.app.get(FilesService, { strict: false });
  const e = await t.event({ status: 'published' }), u = await t.user();
  await files.storeTranscript(t.db, { buffer: samplePdf(['yedek']), originalname: 'y.pdf' }, { ownerId: u.id, eventId: e }, async (f) => f);
  await t.db.insertInto('audit_logs').values({ action: 'deneme' }).execute();
  await t.db.updateTable('events').set({ status: 'archived' }).where('id', '=', e).execute();
  const { dir } = await backup(url, mkdtempSync(join(tmpdir(), 'gj-yedek-')));
  await assert.rejects(restore(dir, url), /boş değil/);
  const kept = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'gj-geri-'));
  try {
    const r = await restore(dir, copy);
    assert.ok(r.files >= 1 && readdirSync(process.env.UPLOAD_DIR).length === r.files);
  } finally { process.env.UPLOAD_DIR = kept; }
  const c = new Client({ connectionString: copy });
  await c.connect();
  try {
    await assert.rejects(c.query("DELETE FROM audit_logs WHERE action = 'deneme'"), /degistirilemez/);
    await assert.rejects(c.query('UPDATE events SET name = $1 WHERE id = $2', ['x', e]), /arsivlenmis/);
  } finally { await c.end(); }
  writeFileSync(join(dir, 'veritabani.dump'), 'bozuk');
  await assert.rejects(restore(dir, copy), /bozulmuş/);
  rmSync(dir, { recursive: true });
});

test('yedek alınırken siteye yazılsa da satır sayıları döküme uyar', { skip }, async () => {
  const c = new Client({ connectionString: url }), dir = mkdtempSync(join(tmpdir(), 'gj-yaris-'));
  await c.connect();
  await admin(`DROP DATABASE IF EXISTS "${name}"`); await admin(`CREATE DATABASE "${name}"`);
  const kept = process.env.UPLOAD_DIR;
  // pg_dump çalışırken bu süreç bekler; bu yüzden ayrı bir süreç, durdurulana kadar satır ekler.
  const writer = spawn(process.execPath, ['-e', `const c = new (require('pg').Client)(process.env.DATABASE_URL); c.connect().then(async () => { for (;;) await c.query("INSERT INTO audit_logs (action) VALUES ('yaris')"); })`], { cwd: API_ROOT, stdio: 'ignore' });
  const done = new Promise((r) => writer.on('exit', r));
  try {
    for (let n = 0; n < 100 && !Number((await c.query("SELECT count(*) AS n FROM audit_logs WHERE action = 'yaris'")).rows[0].n); n++) await new Promise((r) => setTimeout(r, 20));
    const b = await backup(url, dir);
    assert.equal(writer.exitCode, null, 'yazma yedek bitene kadar sürmeliydi');
    process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 'gj-geri-'));
    await restore(b.dir, copy);
  } finally { process.env.UPLOAD_DIR = kept; writer.kill(); await done; await c.end(); rmSync(dir, { recursive: true }); }
});

test('göreli klasör yolu komutun verildiği yere göre okunur; yedek olmayan klasör açıkça söylenir', async () => {
  const kept = process.env.INIT_CWD;
  process.env.INIT_CWD = '/proje';
  try { assert.equal(givenPath('yedekler/a'), '/proje/yedekler/a'); assert.equal(givenPath('/baska/a'), '/baska/a'); } finally { if (kept === undefined) delete process.env.INIT_CWD; else process.env.INIT_CWD = kept; }
  await assert.rejects(restore(join(tmpdir(), 'olmayan-yedek'), copy), /Burada yedek yok/);
});
