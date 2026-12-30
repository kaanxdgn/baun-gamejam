import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { NextFunction, Request, Response } from 'express';
import * as yauzl from 'yauzl';
import { hmac, safeEqual } from '../common/crypto';
import type { Config } from '../config';

const MAX_FILES = 3000;
const MAX_TOTAL = 300 * 1024 * 1024;
export const PLAY_PREFIX = '/oyna';

/** Yalnızca tarayıcının okuduğu türler açılır. Hiçbiri sunucuda çalıştırılmaz. */
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', map: 'application/json', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', xml: 'application/xml', csv: 'text/csv',
  wasm: 'application/wasm', data: 'application/octet-stream', unityweb: 'application/octet-stream', pck: 'application/octet-stream', bin: 'application/octet-stream', mem: 'application/octet-stream', glb: 'model/gltf-binary', gltf: 'model/gltf+json', atlas: 'text/plain; charset=utf-8', fnt: 'text/plain; charset=utf-8', tmx: 'application/xml', tsx: 'application/xml', glsl: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2',
};
const ENCODINGS: Record<string, string> = { br: 'br', gz: 'gzip' };
/** Unity çıktısı "oyun.wasm.br" gibi adlar kullanır; tür içteki uzantıdan okunur. */
function fileType(name: string): { type: string; encoding?: string } | null {
  const ext = extname(name).slice(1).toLowerCase();
  if (ENCODINGS[ext]) { const inner = TYPES[extname(name.slice(0, -ext.length - 1)).slice(1).toLowerCase()]; return inner ? { type: inner, encoding: ENCODINGS[ext] } : null; }
  return TYPES[ext] ? { type: TYPES[ext] } : null;
}

const depth = (dir: string) => (dir === '.' ? 0 : dir.split('/').length);
export class Html5Error extends Error {}
const UNSAFE = 'ZIP okunamadı veya içinde güvensiz dosya yolu var';
const open = (path: string) => new Promise<yauzl.ZipFile>((ok, no) => yauzl.open(path, { lazyEntries: true, autoClose: false, validateEntrySizes: true, strictFileNames: true }, (e, z) => (e ? no(new Html5Error(UNSAFE)) : ok(z!))));
const list = (zip: yauzl.ZipFile) => new Promise<yauzl.Entry[]>((ok, no) => {
  const out: yauzl.Entry[] = [];
  zip.on('entry', (e: yauzl.Entry) => { out.push(e); if (out.length > MAX_FILES) return no(new Html5Error(`En fazla ${MAX_FILES} dosya olabilir`)); zip.readEntry(); });
  zip.on('end', () => ok(out)); zip.on('error', () => no(new Html5Error(UNSAFE))); zip.readEntry();
});

/** ZIP'i geçici klasöre açar, bütün denetimler geçerse yerine taşır. Yarım açılmış oyun hiçbir zaman sunulmaz. */
export async function extractHtml5(zipPath: string, target: string) {
  const temp = `${target}.${randomUUID()}.tmp`;
  await rm(temp, { recursive: true, force: true });
  const zip = await open(zipPath);
  try {
    const files = (await list(zip)).filter((e) => !e.fileName.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/.test(e.fileName));
    const roots = files.filter((f) => /(^|\/)index\.html$/i.test(f.fileName)).map((f) => posix.dirname(f.fileName)).sort((a, b) => depth(a) - depth(b));
    if (!roots.length) throw new Html5Error('ZIP içinde index.html yok');
    const prefix = roots[0] === '.' ? '' : `${roots[0]}/`;
    const hasIndex = files.some((f) => f.fileName === `${prefix}index.html`);
    let total = 0;
    for (const f of files) {
      if (!f.fileName.startsWith(prefix)) continue;
      const raw = f.fileName.slice(prefix.length);
      // Oyun hep index.html adıyla açılır; INDEX.HTML diye yüklenen dosya da bulunmalı.
      const name = /^index\.html$/i.test(raw) ? 'index.html' : raw;
      // Sembolik bağlantı, sunucudaki başka bir dosyayı gösterebilirdi.
      if (((f.externalFileAttributes >>> 16) & 0o170000) === 0o120000) throw new Html5Error('ZIP içinde sembolik bağlantı olamaz');
      if (f.isEncrypted()) throw new Html5Error('Şifreli ZIP açılamaz');
      if (!fileType(name)) throw new Html5Error(`Tarayıcı oyununda bu dosya türüne izin yok: ${name.slice(0, 80)}`);
      // Sunucu büyük-küçük harf ayırır; "Index.html" oyunun açıldığı adla yazılır.
      const path = resolve(temp, !hasIndex && /^index\.html$/i.test(name) ? 'index.html' : name);
      if (!path.startsWith(resolve(temp) + sep)) throw new Html5Error(UNSAFE);
      await mkdir(dirname(path), { recursive: true });
      const input = await new Promise<NodeJS.ReadableStream>((ok, no) => zip.openReadStream(f, (e, s) => (e ? no(new Html5Error('ZIP okunamadı')) : ok(s!))));
      // Beyan edilen değil gerçekten açılan boyut sayılır.
      const meter = new Transform({ transform(chunk: Buffer, _, done) { total += chunk.length; done(total > MAX_TOTAL ? new Html5Error('Oyun açılınca 300 MB sınırını aşıyor') : null, chunk); } });
      await pipeline(input, meter, createWriteStream(path, { mode: 0o600 }));
    }
    await rm(target, { recursive: true, force: true });
    await rename(temp, target);
  } catch (e) { await rm(temp, { recursive: true, force: true }); throw e; } finally { zip.close(); }
}

const signature = (config: Config, id: string, expires: string) => hmac(config.APP_SECRET, `play:${id}:${expires}`);
/** Oyun, çerez gönderemeyen kum havuzunda açılır; yetki bu yüzden kısa ömürlü, imzalı adresle taşınır. */
export function playUrl(config: Config, submissionId: string) {
  const expires = String(Math.floor(Date.now() / 1000) + 6 * 3600);
  return `${config.GAMES_ORIGIN ?? new URL(config.APP_URL).origin}${PLAY_PREFIX}/${submissionId}/${expires}.${signature(config, submissionId, expires)}/index.html`;
}

/**
 * Oyun dosyalarını sunar. Üç kat yalıtım:
 * 1. "sandbox" (allow-same-origin yok): oyun, sitenin çerezine, deposuna ve sayfasına erişemeyen boş bir kökende çalışır.
 * 2. CSP kaynakları yalnızca oyunun kendi klasörüdür: /api dahil başka hiçbir adrese istek atamaz.
 * 3. Yanıt, yalnızca platformun sayfasına gömülebilir.
 */
export function serveHtml5(config: Config, root: string) {
  const app = new URL(config.APP_URL).origin;
  const origin = config.GAMES_ORIGIN ?? app;
  return async (req: Request, res: Response, next: NextFunction) => {
    const m = req.path.match(/^\/([0-9a-f-]{36})\/(\d{10})\.([\w-]{43})\/(.+)$/);
    const deny = () => { res.status(404).type('text/plain').send('Oyun bulunamadı.'); };
    if (!m || (req.method !== 'GET' && req.method !== 'HEAD')) return deny();
    const [, id, expires, sig, rest] = m;
    if (Number(expires) < Date.now() / 1000 || !safeEqual(sig, signature(config, id, expires))) return deny();
    let name: string;
    try { name = decodeURIComponent(rest); } catch { return deny(); }
    const base = join(root, 'games', id);
    const path = resolve(base, name);
    const type = fileType(name);
    if (name.includes('\0') || !path.startsWith(base + sep) || !type) return deny();
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return deny();
    const own = `${origin}${PLAY_PREFIX}/${id}/`;
    res.setHeader('Content-Security-Policy', `sandbox allow-scripts allow-pointer-lock; default-src ${own} data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src ${own} data: blob:; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'; frame-ancestors ${app}`);
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Cross-Origin-Opener-Policy');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cache-Control', 'private, max-age=21600');
    if (type.encoding) res.setHeader('Content-Encoding', type.encoding);
    res.sendFile(path, { cacheControl: false, headers: { 'Content-Type': type.type } }, (e) => { if (e && !res.headersSent) next(e); });
  };
}
