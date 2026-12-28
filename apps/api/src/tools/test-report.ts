import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROOT } from '../config';

const root = resolve(API_ROOT, '../..');
const unescape = (s: string) => s.replace(/&#(x?)([0-9a-f]+);/gi, (_, h, n) => String.fromCodePoint(parseInt(n, h ? 16 : 10))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
interface Case { name: string; group: string; seconds: number; result: 'geçti' | 'kaldı' | 'atlandı' }
function read(file: string): { cases: Case[]; date: Date } {
  const xml = readFileSync(resolve(root, 'reports', file), 'utf8');
  const cases = [...xml.matchAll(/<testcase\s([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)].map((m): Case => {
    const at = (k: string) => unescape(m[1].match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`))?.[1] ?? ''), inner = m[3] ?? '';
    return { name: at('name'), group: at('file') || at('classname'), seconds: Number(at('time')), result: /<(failure|error)/.test(inner) ? 'kaldı' : /<skipped/.test(inner) ? 'atlandı' : 'geçti' };
  });
  if (!cases.length) throw new Error(`${file} içinde test yok. Önce testleri çalıştır.`);
  return { cases, date: new Date() };
}
/** Yönergedeki kabul senaryosu -> onu doğrulayan test adının başlangıcı. Eşleşmeyen senaryo raporu durdurur. */
const KT: [string, string, string][] = [
  ['01', 'Mükerrer başvuru engellenir', 'KT-01'], ['02', 'Son kontenjan için iki eş zamanlı kabul kotayı aşmaz', 'KT-02'], ['03', 'Önceki ret tanınır', 'KT-03'], ['04', 'E-posta hatasında kabul kaydı korunur ve tekrar gönderilir', 'KT-04'],
  ['05', 'Geçici kimlik bilgisi yeniden kullanılamaz', 'aynı bağlantı eş zamanlı'], ['06', 'Başkasının transkriptine erişim engellenir', 'KT-06'], ['07', 'Yetkisiz etkinliğe erişim engellenir', 'BOLA taraması'], ['08', 'Süresi dolmuş QR reddedilir', 'KT-08'], ['09', 'Mükerrer yoklama reddedilir', 'KT-09'],
  ['10', 'Yetersiz tasarımcıda tutarsız takım üretilmez', 'KT-10'], ['11', 'Yarışma teması erken okunamaz', 'KT-11'], ['12', 'Ayrılan üyenin yetkileri güncellenir', 'KT-12'], ['13', 'Süre sonrası teslim engellenir', 'KT-13'], ['14', 'Başka jürinin puanı değiştirilemez', 'KT-14'], ['15', 'Hatalı ağırlıklar reddedilir', 'KT-15'],
  ['16', 'Onaylı hakediş korunur', 'KT-16'], ['17', 'Süre düzeltmesi denetlenir', 'KT-17'], ['18', 'Başka kişinin ücreti okunamaz', 'KT-18'], ['19', 'Zararlı veya izinsiz dosya reddedilir', 'KT-19'], ['20', 'Yeni görsel tema eskiyi etkilemez', 'KT-20'], ['21', 'GitHub kesintisinde sistem çalışır', 'KT-21'], ['22', 'İptal belge geçersizdir', 'KT-22'], ['23', 'HTML5 oyun izoledir', 'KT-23'], ['24', 'Eş zamanlı oylar tutarlı kalır', 'KT-24'],
];
const api = read('api-tests.xml'), e2e = read('e2e-tests.xml');
const count = (c: Case[], r: Case['result']) => c.filter((x) => x.result === r).length;
const time = (c: Case[]) => `${c.reduce((s, x) => s + x.seconds, 0).toFixed(0)} sn`;
const kt = KT.map(([no, text, prefix]) => { const t = api.cases.find((c) => c.name.startsWith(prefix)); if (!t) throw new Error(`KT-${no} için test bulunamadı: ${prefix}`); return `| ${no} | ${text} | ${t.name} | ${t.result} |`; });
const base = (p: string) => p.split(/[\\/]/).at(-1)!.replace(/\.(test\.js|spec\.ts)$/, '');
const grouped = (c: Case[]) => [...new Set(c.map((x) => x.group))].map((g) => `### ${base(g)}\n\n${c.filter((x) => x.group === g).map((x) => `- ${x.name} (${x.result}, ${x.seconds.toFixed(2)} sn)`).join('\n')}`).join('\n\n');
const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).stdout?.toString().trim();
writeFileSync(resolve(root, 'docs/test-raporu.md'), `# Test raporu

\`npm test\` ve \`npm run test:e2e\` çıktılarından \`npm run docs:tests\` ile üretilir. Tarih: ${new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long', timeStyle: 'short' }).format(new Date())}. Kod sürümü: ${commit}.

| Takım | Toplam | Geçti | Kaldı | Atlandı | Süre |
|---|---|---|---|---|---|
| Birim ve entegrasyon (gerçek PostgreSQL, gerçek HTTP istekleri) | ${api.cases.length} | ${count(api.cases, 'geçti')} | ${count(api.cases, 'kaldı')} | ${count(api.cases, 'atlandı')} | ${time(api.cases)} |
| Uçtan uca (Chrome, masaüstü ve mobil) | ${e2e.cases.length} | ${count(e2e.cases, 'geçti')} | ${count(e2e.cases, 'kaldı')} | ${count(e2e.cases, 'atlandı')} | ${time(e2e.cases)} |

Uçtan uca testler gezdikleri ekranlarda WCAG 2.1 A ve AA kurallarını da axe ile denetler.

## Kritik kabul testleri

| No | Beklenen davranış | Doğrulayan test | Sonuç |
|---|---|---|---|
${kt.join('\n')}

## Nasıl tekrarlanır?

1. \`docker compose up -d\`
2. \`npm install\`
3. \`npm test\` (\`TEST_DATABASE_URL\` veritabanını siler ve yeniden kurar)
4. \`npx playwright install chromium\`, sonra \`npm run test:e2e\`
5. \`npm run docs:tests\`

## Birim ve entegrasyon testleri

${grouped(api.cases)}

## Uçtan uca testler

${grouped(e2e.cases)}
`);
console.log(`Test raporu üretildi: ${api.cases.length} + ${e2e.cases.length} test`);
