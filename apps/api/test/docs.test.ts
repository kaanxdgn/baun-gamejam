import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { API_ROOT } from '../src/config';
import { explainDb } from '../src/db/explain';

const ROOT = resolve(API_ROOT, '../..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? sources(join(dir, f.name)) : [join(dir, f.name)]));

test('API belgesindeki dosya alanı adları, denetleyicilerin beklediği adlardır', () => {
  const paths = JSON.parse(read('docs/openapi.json')).paths as Record<string, Record<string, { operationId: string; requestBody?: { content: Record<string, { schema: { properties: object } }> } }>>;
  const documented = Object.values(paths).flatMap((m) => Object.values(m)).flatMap((o) => {
    const form = o.requestBody?.content['multipart/form-data'];
    return form ? Object.keys(form.schema.properties).filter((k) => k !== 'data').map((k) => `${o.operationId.split('_')[0]}: ${k}`) : [];
  });
  // Ortak süsleyici (ör. @Image()) birden çok uçta kullanılır; bu yüzden denetleyici başına ad kümesi karşılaştırılır.
  const expected = { Applicant: 'transcript', EventConfig: 'image', Finance: 'image', Media: 'file', Training: 'file' } as Record<string, string>;
  for (const [c, name] of Object.entries(expected)) assert.ok(documented.includes(`${c}: ${name}`), `${c} belgede ${name} olmalı`);
  const code = new Set(sources(join(API_ROOT, 'src')).filter((f) => f.endsWith('.controller.ts')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/FileInterceptor\('(\w+)'/g)].map((m) => m[1])));
  assert.deepEqual(new Set(documented.map((d) => d.split(': ')[1])), code);
});

test('README ve docs içindeki bağlantılar var olan dosyaları, README komutları var olan betikleri gösterir', () => {
  for (const file of ['README.md', ...readdirSync(join(ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`)])
    for (const [, link] of read(file).matchAll(/\]\(([^)]+)\)/g))
      if (!/^https?:|^#/.test(link)) assert.ok(existsSync(join(ROOT, dirname(file), link.split('#')[0])), `${file}: ${link}`);
  const readme = read('README.md'), slug = (h: string) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
  const headings = [...readme.matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));
  for (const [, anchor] of readme.matchAll(/\]\(#([^)]+)\)/g)) assert.ok(headings.includes(anchor), `README başlığı yok: ${anchor}`);
  const scripts = JSON.parse(read('package.json')).scripts as Record<string, string>;
  for (const [, name] of read('README.md').matchAll(/npm run (?!-)([\w:-]+)/g)) assert.ok(scripts[name], `README'deki komut yok: ${name}`);
});

test('.env.example, sunucunun okuduğu her ayarı anlatır', () => {
  const example = read('apps/api/.env.example');
  const schema = readFileSync(join(API_ROOT, 'src/config.ts'), 'utf8');
  // Yalnızca testlerin değiştirdiği iki ayar kullanıcıyı ilgilendirmez.
  const skip = ['GITHUB_API_URL', 'RATE_LIMIT_PER_MINUTE'];
  for (const [, name] of schema.matchAll(/^ {2}([A-Z][A-Z_]+): z\./gm)) if (!skip.includes(name)) assert.match(example, new RegExp(`^${name}=`, 'm'), name);
});

test('kurulum komutları veritabanı hatasını ne yapılacağıyla anlatır', () => {
  // localhost iki adrese çözülünce Node boş iletili AggregateError verir.
  assert.match(explainDb(Object.assign(new AggregateError([], ''), { code: 'ECONNREFUSED' })), /Docker Desktop/);
  assert.match(explainDb({ code: '3D000', message: 'x' }), /DATABASE_URL/);
  assert.equal(explainDb(new Error('başka')), 'başka');
  const kept = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  try { assert.match(explainDb(new Error('no PostgreSQL user name specified')), /\.env\.example/); } finally { process.env.DATABASE_URL = kept; }
});
