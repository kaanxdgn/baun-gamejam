import { inflateSync } from 'node:zlib';
import type { MaterialKind } from '@gj/shared';
import { badRequest } from '../common/errors';

const reject = (field: string, message: string) => badRequest('file_rejected', message, { [field]: message });
// Zararlı yazılım tarayıcılarının standart zararsız deneme imzası; parçalı yazılır ki bu dosyanın kendisi işaretlenmesin.
const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!'].join('');

/** Uzantıya ve tarayıcının bildirdiği türe güvenilmez, dosyanın içeriğine bakılır. */
export function inspectPdf(data: Buffer, field: string) {
  if (!/^%PDF-[12]\.\d/.test(data.subarray(0, 8).toString('latin1')) || !data.subarray(-2048).includes('%%EOF')) throw reject(field, 'Bu dosya geçerli bir PDF değil');
  if (data.includes(EICAR)) throw reject(field, 'Dosya güvenlik kontrolünden geçemedi');
  const names = decodeNames(data);
  const text = `${visibleStructure(names)} ${objectStreams(data, names, field)}`;
  // Uzun adlar akışların içinde de aranır: sahte bir "stream" sözcüğüyle tarama dışına itilemezler. Kısa /JS sıkıştırılmış veride rastgele çıkabilir.
  const all = names.toString('latin1');
  if (/\/Encrypt\b/.test(text) || /\/Encrypt\b/.test(all)) throw reject(field, 'Şifreli PDF kabul edilmiyor. Dosyayı açıp "PDF olarak kaydet" ile yeniden kaydet');
  if (/\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia)\b/.test(text) || /\/(JavaScript|Launch|EmbeddedFiles?|RichMedia)\b/.test(all)) throw reject(field, 'PDF içinde çalıştırılabilir içerik veya ek dosya var. Dosyayı açıp "PDF olarak kaydet" ile yeniden kaydet');
}

/** /J#61vaScript gibi gizlemeleri çözer. */
function decodeNames(data: Buffer) {
  const hex = (c: number) => (c >= 48 && c <= 57 ? c - 48 : (c | 32) >= 97 && (c | 32) <= 102 ? (c | 32) - 87 : -1);
  const out = Buffer.allocUnsafe(data.length);
  let n = 0;
  for (let i = 0; i < data.length; i++) {
    const high = data[i] === 35 && i + 2 < data.length ? hex(data[i + 1]) : -1, low = high < 0 ? -1 : hex(data[i + 2]);
    if (low < 0) out[n++] = data[i]; else { out[n++] = high * 16 + low; i += 2; }
  }
  return out.subarray(0, n);
}

/** Akış içerikleri (resim, yazı) atılır. */
function visibleStructure(data: Buffer) {
  const parts: string[] = [];
  let at = 0;
  for (;;) {
    const start = data.indexOf('stream', at), end = start < 0 ? -1 : data.indexOf('endstream', start + 6);
    if (end < 0) { parts.push(data.toString('latin1', at)); break; }
    parts.push(data.toString('latin1', at, start));
    at = end + 9;
  }
  return parts.join(' ');
}

/** Sıkıştırılmış nesne akışlarını açar. Açılamayan, alışılmadık biçimde kodlanan veya adı gizlenen akış varsa dosya reddedilir. */
function objectStreams(data: Buffer, names: Buffer, field: string) {
  const unreadable = () => reject(field, 'PDF okunamadı. Dosyayı açıp yeniden kaydet');
  const count = (b: Buffer) => { let n = 0; for (let at = b.indexOf('/ObjStm'); at >= 0; at = b.indexOf('/ObjStm', at + 7)) n++; return n; };
  if (count(names) !== count(data)) throw unreadable();
  const parts: string[] = [];
  let budget = 30 * 1024 * 1024, done = 0;
  for (let at = data.indexOf('/ObjStm'); at >= 0; at = data.indexOf('/ObjStm', at + 7)) {
    const start = data.indexOf('stream', at);
    const end = start < 0 || at < done ? -1 : data.indexOf('endstream', start + 6);
    if (end < 0) throw unreadable();
    let from = start + 6;
    while (data[from] === 13 || data[from] === 10) from++;
    try { const out = inflateSync(data.subarray(from, end), { maxOutputLength: Math.max(1, budget) }); budget -= out.length; parts.push(decodeNames(out).toString('latin1')); }
    catch { throw unreadable(); }
    done = end;
  }
  return parts.join(' ');
}

// Windows ad sonundaki nokta ve boşluğu atar: "kur.bat." açılınca "kur.bat" olur.
const EXECUTABLE = /\.(exe|dll|scr|pif|cpl|com|bat|cmd|msi|ps1|vbs|vbe|jse|wsf|wsh|hta|lnk|jar|apk|app|dmg|pkg)[. ]*$/i;
const SOURCE_TEXT = /\.(txt|md|json|csv|xml|ya?ml|c|h|cpp|hpp|cs|java|py|js|ts|gd|shader|glsl|hlsl|lua|rs|go|kt|swift|sql)$/i;

/** ZIP'in dosya listesini okur, içini açmaz. Liste okunamıyorsa dosya reddedilir. */
function zipEntries(data: Buffer): string[] | null {
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > data.length) return null;
  const count = data.readUInt16LE(end + 10);
  let at = data.readUInt32LE(end + 16);
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > data.length || data.readUInt32LE(at) !== 0x02014b50) return null;
    const n = data.readUInt16LE(at + 28);
    names.push(data.toString('utf8', at + 46, at + 46 + n));
    at += 46 + n + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  // Sayı gerçekte olduğundan az yazılmışsa kalan dosyalar denetimden kaçardı.
  if (at + 4 <= data.length && data.readUInt32LE(at) === 0x02014b50) return null;
  return names.length ? names : null;
}

export function inspectMaterial(data: Buffer, name: string, kind: MaterialKind): { mime: string; ext: string } {
  const field = 'file';
  if (data.includes(EICAR)) throw reject(field, 'Dosya güvenlik kontrolünden geçemedi');
  const head = data.subarray(0, 5).toString('latin1');
  if ((kind === 'pdf' || kind === 'slides') && head === '%PDF-') { inspectPdf(data, field); return { mime: 'application/pdf', ext: 'pdf' }; }
  if ((kind === 'slides' || kind === 'source') && head.startsWith('PK')) {
    const entries = zipEntries(data);
    if (!entries) throw reject(field, 'Dosya bozuk veya okunamıyor');
    if (entries.some((e) => EXECUTABLE.test(e) || /vbaProject\.bin$/i.test(e))) throw reject(field, 'Dosyanın içinde çalıştırılabilir içerik veya makro var');
    const deck = entries.includes('[Content_Types].xml') && entries.some((e) => e.startsWith('ppt/'));
    if (kind === 'slides' && deck) return { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' };
    if (kind === 'source') return { mime: 'application/zip', ext: 'zip' };
  }
  if (kind === 'source' && SOURCE_TEXT.test(name) && !data.includes(0)) return { mime: 'text/plain; charset=utf-8', ext: name.split('.').at(-1)!.toLowerCase() };
  if (kind === 'video' && data.subarray(4, 8).toString('latin1') === 'ftyp') return { mime: 'video/mp4', ext: 'mp4' };
  const allowed: Partial<Record<MaterialKind, string>> = { pdf: 'PDF', slides: 'PDF veya PPTX', source: 'ZIP veya düz metin kaynak dosyası', video: 'MP4' };
  throw reject(field, allowed[kind] ? `Bu tür için ${allowed[kind]} yükle` : 'Bu tür için dosya yüklenemez');
}

/** Masaüstü oyunu .exe ve .dll içerebilir; betik ve kurulum dosyası içeremez. Dosya sunucuda hiçbir zaman çalıştırılmaz. */
const LAUNCHERS = /\.(scr|pif|cpl|com|bat|cmd|msi|ps1|vbs|vbe|jse|wsf|wsh|hta|lnk|reg|jar)[. ]*$/i;
export function inspectBuild(data: Buffer, html5: boolean) {
  if (data.includes(EICAR)) throw reject('file', 'Dosya güvenlik kontrolünden geçemedi');
  const entries = data.subarray(0, 2).toString('latin1') === 'PK' ? zipEntries(data) : null;
  if (!entries) throw reject('file', 'Oyunu ZIP dosyası olarak yükle');
  if (entries.some((e) => e.startsWith('/') || /^[a-z]:/i.test(e) || e.includes('\\') || e.split('/').includes('..'))) throw reject('file', 'ZIP içinde güvensiz dosya yolu var');
  if (entries.some((e) => LAUNCHERS.test(e))) throw reject('file', 'ZIP içinde betik veya kurulum dosyası olamaz');
  if (html5 && !entries.some((e) => /(^|\/)index\.html$/i.test(e))) throw reject('file', 'Tarayıcıda oynanacak oyunun ZIP dosyasında index.html olmalı');
}

/**
 * MP4 değilse null döner. Konum, cihaz ve çekim bilgisi taşıyan kutuların (udta, meta, uuid) türü "free" yapılır ve içeriği sıfırlanır.
 * Boyut değişmediği için videonun iç adresleri bozulmaz.
 */
export function cleanVideo(source: Buffer): Buffer | null {
  if (source.length < 16 || source.toString('latin1', 4, 8) !== 'ftyp' || /^(hei|hev|avi|mif|msf)/.test(source.toString('latin1', 8, 12))) return null;
  const data = Buffer.from(source);
  let movie = false;
  const walk = (from: number, to: number, depth: number) => {
    for (let at = from; at + 8 <= to;) {
      const type = data.toString('latin1', at + 4, at + 8);
      let size = data.readUInt32BE(at), head = 8;
      if (size === 1) { if (at + 16 > to) throw reject('file', 'Video bozuk veya okunamıyor'); size = Number(data.readBigUInt64BE(at + 8)); head = 16; }
      if (size === 0) size = to - at;
      if (size < head || at + size > to) throw reject('file', 'Video bozuk veya okunamıyor');
      if (type === 'moov') movie = true;
      if (type === 'udta' || type === 'meta' || type === 'uuid') { data.write('free', at + 4, 'latin1'); data.fill(0, at + head, at + size); }
      else if (depth < 4 && (type === 'moov' || type === 'trak' || type === 'mdia')) walk(at + head, at + size, depth + 1);
      at += size;
    }
  };
  walk(0, data.length, 0);
  if (!movie) throw reject('file', 'Video bozuk veya okunamıyor');
  return data;
}
