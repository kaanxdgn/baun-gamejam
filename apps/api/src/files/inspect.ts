import { inflateSync } from 'node:zlib';
import { badRequest } from '../common/errors';

const reject = (field: string, message: string) => badRequest('file_rejected', message, { [field]: message });
// Zararlı yazılım tarayıcılarının standart zararsız deneme imzası; parçalı yazılır ki bu dosyanın kendisi işaretlenmesin.
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!'].join('');

/** Uzantıya ve tarayıcının bildirdiği türe güvenilmez, dosyanın içeriğine bakılır. */
export function inspectPdf(data: Buffer, field: string) {
  if (!/^%PDF-[12]\.\d/.test(data.subarray(0, 8).toString('latin1')) || !data.subarray(-2048).includes('%%EOF')) throw reject(field, 'Bu dosya geçerli bir PDF değil');
  if (data.includes(EICAR)) throw reject(field, 'Dosya güvenlik kontrolünden geçemedi');
  const text = visibleStructure(data);
  if (/\/Encrypt\b/.test(text)) throw reject(field, 'Şifreli PDF kabul edilmiyor. Dosyayı açıp "PDF olarak kaydet" ile yeniden kaydet');
  if (/\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia)\b/.test(text)) throw reject(field, 'PDF içinde çalıştırılabilir içerik veya ek dosya var. Dosyayı açıp "PDF olarak kaydet" ile yeniden kaydet');
}

/** Akış içerikleri (resim, yazı) atılır; sıkıştırılmış nesne akışları açılıp metne eklenir. /J#61vaScript gibi gizlemeler çözülür. */
function visibleStructure(data: Buffer) {
  const parts: string[] = [];
  let at = 0, budget = 30 * 1024 * 1024;
  for (;;) {
    const start = data.indexOf('stream', at);
    if (start < 0) { parts.push(data.toString('latin1', at)); break; }
    parts.push(data.toString('latin1', at, start));
    const end = data.indexOf('endstream', start + 6);
    if (end < 0) break;
    const dict = data.toString('latin1', Math.max(at, start - 600), start);
    if (/\/ObjStm\b/.test(dict) && /FlateDecode/.test(dict)) {
      let from = start + 6;
      while (data[from] === 13 || data[from] === 10) from++;
      try { const out = inflateSync(data.subarray(from, end), { maxOutputLength: Math.max(1, budget) }); budget -= out.length; parts.push(out.toString('latin1')); }
      catch { throw badRequest('file_rejected', 'PDF okunamadı. Dosyayı açıp yeniden kaydet', { transcript: 'PDF okunamadı. Dosyayı açıp yeniden kaydet' }); }
    }
    at = end + 9;
  }
  return parts.join(' ').replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}
