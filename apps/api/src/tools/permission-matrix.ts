import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROLE_LABELS, ROLES } from '@gj/shared';
import { allows, type Auth } from '../common/access';
import { API_ROOT } from '../config';
import { listRoutes } from './routes';

const base: Auth = { sessionId: '', userId: '', fullName: '', mustChangePassword: false, roles: [] };
const columns: [string, Auth | undefined][] = [
  ['Ziyaretçi', undefined], ['Rolsüz hesap', base],
  ...ROLES.map((r): [string, Auth] => [ROLE_LABELS[r], { ...base, roles: [{ role: r, eventId: r === 'system_admin' ? null : 'e' }] }]),
];
const lines = listRoutes().map((r) => `| ${r.method} | \`${r.path}\` | ${columns.map(([, a]) => (allows(r.rule, a, 'e') ? '✓' : '')).join(' | ')} |`);
const scoped = listRoutes().filter((r) => r.rule?.kind === 'event').length;
const doc = `# Yetki matrisi

Bu dosya \`npm run docs:matrix\` ile koddan üretilir, elle düzenlenmez.

Etkinlik rolleri yalnızca verildikleri etkinlikte geçerlidir: başka bir etkinliğin organizatörü ${scoped} etkinlik uç noktasının hiçbirine erişemez. Kuralı tanımlanmamış uç nokta herkese kapalıdır.

| Yöntem | Adres | ${columns.map(([n]) => n).join(' | ')} |
|---|---|${columns.map(() => ':-:|').join('')}
${lines.join('\n')}

## Matriste görünmeyen ek kurallar

- Kişi yalnızca kendi profilini, şifresini ve oturumlarını yönetir.
- Organizatör rolünü yalnızca sistem yöneticisi verir veya geri alır.
- Etkinliği arşivden yalnızca sistem yöneticisi, gerekçe yazarak çıkarır.
- Taslak etkinliğin sayfasını yalnızca organizatörü ve sistem yöneticisi görür; diğerleri "bulunamadı" yanıtı alır.
- Sistem yöneticisi kendi hesabını kapatamaz ve kendi yetkisini değiştiremez.
- Transkripti yalnızca o etkinliğin organizatörü ve sahibi indirir.
- Eğitmen yalnızca atandığı eğitimin materyalini, yoklamasını ve sorularını yönetir; yalnızca kendi hakedişini görür.
- Kişi kendi hakedişini onaylayamaz, kendi ücretini belirleyemez veya silemez; sistem yöneticisi bu kuralın dışındadır.
- Kişi kendi başvurusunu puanlayamaz, öğrenci durumunu onaylayamaz ve sonucuna karar veremez.
- Takım alanına yalnızca güncel üyeler girer; ayrılan üyenin erişimi hemen biter.
- Jüri yalnızca kendi puanını görür ve değiştirir, onayladıktan sonra değiştiremez.
- Hesabını silmek isteyen kişi şifresini yazar; organizatör, sistem yöneticisi ve hakedişi olan kişi kendi silemez.
- \`GET /api/events\` yalnızca kişinin görevli olduğu etkinlikleri döndürür.
`;
writeFileSync(resolve(API_ROOT, '../../docs/yetki-matrisi.md'), doc);
