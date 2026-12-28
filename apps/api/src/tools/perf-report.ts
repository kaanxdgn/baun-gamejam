import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROOT } from '../config';

interface Row { name: string; rps: number; p50: number; p95: number; p99: number; errors: number; statuses?: Record<string, number> }
const root = resolve(API_ROOT, '../..');
const d = JSON.parse(readFileSync(resolve(root, 'reports/performans.json'), 'utf8')) as { date: string; machine: string; seconds: number; connections: number; tables: { table: string; n: string }[]; cached: Row[]; plain: Row[]; bursts: Row[] };
const n = (v: number) => new Intl.NumberFormat('tr-TR').format(v);
const table = (rows: Row[]) => `| Senaryo | İstek/sn | Ortanca (ms) | %97,5 (ms) | %99 (ms) | Hata |\n|---|---|---|---|---|---|\n${rows.map((r) => `| ${r.name} | ${n(r.rps)} | ${n(r.p50)} | ${n(r.p95)} | ${n(r.p99)} | ${r.errors} |`).join('\n')}`;
const file = resolve(root, 'docs/performans-raporu.md');
const old = readFileSync(file, 'utf8'), START = '<!-- ölçüm başı -->', END = '<!-- ölçüm sonu -->';
const [a, b] = [old.indexOf(START), old.indexOf(END)];
if (a < 0 || b < 0) throw new Error('performans-raporu.md içinde ölçüm işaretleri yok');
writeFileSync(file, `${old.slice(0, a + START.length)}

Ölçüm: ${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' }).format(new Date(d.date))}. Makine: ${d.machine}. Yük üreticisi, uygulama ve veritabanı aynı makinededir. Her satırda ${d.connections} eş zamanlı bağlantı, ${d.seconds} saniye.

Veri: ${d.tables.map((t) => `${t.table} ${n(Number(t.n))}`).join(', ')} satır.

### Veritabanından yanıt (önbellek kapalı)

${table(d.plain)}

### Ziyaretçi sayfaları, önbellek açık (üretimdeki ayar)

${table(d.cached)}

### Aynı anda gelen yazma istekleri

${table(d.bursts)}

${old.slice(b)}`);
console.log('Performans raporu güncellendi');
