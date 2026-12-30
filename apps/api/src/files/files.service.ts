import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type MaterialKind, MEDIA_IMAGE_BYTES } from '@gj/shared';
import type { Response } from 'express';
import sharp from 'sharp';
import { badRequest, conflict, notFound } from '../common/errors';
import { limiter } from '../common/limit';
import { API_ROOT, CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable } from '../db/database';
import { cleanVideo, inspectBuild, inspectMaterial, inspectPdf } from './inspect';

const MB = 1024 * 1024;
const USER_QUOTA = 100 * MB;
const EVENT_IMAGE_QUOTA = 200 * MB;
const EVENT_BUILD_QUOTA = 10_240 * MB;
const EVENT_MATERIAL_QUOTA = 2048 * MB;
const EVENT_MEDIA_QUOTA = 5120 * MB;
const PERSON_MEDIA_QUOTA = 500 * MB;
export interface Upload { buffer: Buffer; originalname: string }
export interface EncodedImage { webp: Buffer; originalname: string }
/** Görsel işleme, Node'un şifre ve sıkıştırma için de kullandığı dört iş parçacığını paylaşır. Hepsini doldurursa giriş ve sayfalar bekler; bu yüzden iki görsel birden işlenir. */
const withImageSlot = limiter(2);
interface Stored { buffer: Buffer; name: string; mime: string; ext: string }
export interface PreparedMedia { main: Stored; thumb: Stored | null; type: 'image' | 'video'; width: number | null; height: number | null }

/** Dosyalar web kökünün dışında, rastgele adla durur. Kullanıcının verdiği ad yalnızca indirirken gösterilir. */
@Injectable()
export class FilesService {
  readonly root: string;
  private readonly log = new Logger('Files');
  private readonly inDatabase: boolean;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) config: Config) {
    this.inDatabase = config.STORAGE === 'database';
    this.root = config.UPLOAD_DIR ? resolve(config.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads'); }

  /** Kaydeder, fn'i çalıştırır; fn başarısız olursa diskteki dosyayı geri siler. */
  private async store<T>(db: Queryable, f: Stored, meta: { ownerId: string; eventId: string; purpose: string; visibility: 'public' | 'event' | 'team' | 'private' }, fn: (fileId: string) => Promise<T>): Promise<T> {
    const key = `${randomUUID()}.${f.ext}`;
    await mkdir(this.root, { recursive: true });
    await writeFile(this.path(key), f.buffer, { mode: 0o600, flag: 'wx' });
    try {
      const { id } = await db.insertInto('files').values({
        owner_id: meta.ownerId, event_id: meta.eventId, purpose: meta.purpose, visibility: meta.visibility, original_name: f.name, storage_key: key,
        mime_type: f.mime, size_bytes: f.buffer.length, sha256: createHash('sha256').update(f.buffer).digest(),
      }).returning('id').executeTakeFirstOrThrow();
      if (this.inDatabase) await db.insertInto('file_blobs').values({ storage_key: key, data: f.buffer }).execute();
      return await fn(id);
    } catch (e) { await rm(this.path(key), { force: true }); throw e; }
  }

  async storeTranscript<T>(db: Queryable, up: Upload, meta: { ownerId: string; eventId: string }, fn: (fileId: string) => Promise<T>) {
    inspectPdf(up.buffer, 'transcript');
    const used = await db.selectFrom('files').select((eb) => eb.fn.sum<string>('size_bytes').as('n')).where('owner_id', '=', meta.ownerId).where('visibility', '=', 'private').where('deleted_at', 'is', null).executeTakeFirst();
    if (Number(used?.n ?? 0) + up.buffer.length > USER_QUOTA) throw conflict('storage_quota', 'Dosya alanın doldu.');
    return this.store(db, { buffer: up.buffer, name: safeName(up.originalname, 'pdf'), mime: 'application/pdf', ext: 'pdf' }, { ...meta, purpose: 'transcript', visibility: 'private' }, fn);
  }

  async storeMaterial<T>(db: Queryable, up: Upload, kind: MaterialKind, meta: { ownerId: string; eventId: string }, fn: (fileId: string) => Promise<T>) {
    const { mime, ext } = inspectMaterial(up.buffer, up.originalname, kind);
    const used = await db.selectFrom('files').select((eb) => eb.fn.sum<string>('size_bytes').as('n')).where('event_id', '=', meta.eventId).where('visibility', '=', 'event').where('deleted_at', 'is', null).executeTakeFirst();
    if (Number(used?.n ?? 0) + up.buffer.length > EVENT_MATERIAL_QUOTA) throw conflict('storage_quota', 'Etkinliğin materyal alanı doldu.');
    return this.store(db, { buffer: up.buffer, name: safeName(up.originalname, ext), mime, ext }, { ...meta, purpose: 'material', visibility: 'event' }, fn);
  }

  async storeBuild<T>(db: Queryable, up: Upload, html5: boolean, meta: { ownerId: string; eventId: string }, fn: (fileId: string) => Promise<T>) {
    inspectBuild(up.buffer, html5);
    const used = await db.selectFrom('files').select((eb) => eb.fn.sum<string>('size_bytes').as('n')).where('event_id', '=', meta.eventId).where('visibility', '=', 'team').where('deleted_at', 'is', null).executeTakeFirst();
    if (Number(used?.n ?? 0) + up.buffer.length > EVENT_BUILD_QUOTA) throw conflict('storage_quota', 'Etkinliğin oyun dosyası alanı doldu. İndirme bağlantısı kullan.');
    return this.store(db, { buffer: up.buffer, name: safeName(up.originalname, 'zip'), mime: 'application/zip', ext: 'zip' }, { ...meta, purpose: 'game_build', visibility: 'team' }, fn);
  }

  /** Görsel yeniden kodlanır: konum gibi üst veriler ve görsele gizlenmiş içerik kaybolur. SVG kabul edilmez. */
  async encodeImage(up: Upload, width: number): Promise<EncodedImage> {
    try {
      return await withImageSlot(async () => {
        const img = sharp(up.buffer, { limitInputPixels: 50_000_000, failOn: 'error' });
        const { format } = await img.metadata();
        if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('format');
        return { webp: await img.rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(), originalname: up.originalname };
      });
    } catch { throw badRequest('file_rejected', 'JPEG, PNG veya WebP biçiminde bir görsel seç.', { image: 'JPEG, PNG veya WebP biçiminde bir görsel seç' }); }
  }
  /** Çok kişinin aynı anda yükleyebildiği yerlerde görsel, transaction açılmadan encodeImage ile hazırlanıp verilir. */
  async storeImage<T>(db: Queryable, up: Upload | EncodedImage, meta: { ownerId: string; eventId: string; purpose: string; width: number }, fn: (fileId: string) => Promise<T>) {
    const { webp: buffer } = 'webp' in up ? up : await this.encodeImage(up, meta.width);
    const used = await db.selectFrom('files').select((eb) => eb.fn.sum<string>('size_bytes').as('n')).where('event_id', '=', meta.eventId).where('visibility', '=', 'public').where('deleted_at', 'is', null).executeTakeFirst();
    if (Number(used?.n ?? 0) + buffer.length > EVENT_IMAGE_QUOTA) throw conflict('storage_quota', 'Etkinliğin görsel alanı doldu.');
    return this.store(db, { buffer, name: safeName(up.originalname, 'webp'), mime: 'image/webp', ext: 'webp' }, { ...meta, visibility: 'public' }, fn);
  }

  /**
   * Paylaşım dosyaları her zaman yetki denetimli adresten sunulur; gizlenen paylaşım o anda erişilmez olur.
   * Görsel ve küçük hâli yeniden kodlanır, videonun konum ve cihaz bilgisi silinir.
   * Transaction açılmadan çağrılır: küçültme uzun sürer, o sırada veritabanı bağlantısı tutulursa bütün site bekler.
   */
  prepareMedia(up: Upload): Promise<PreparedMedia> { return withImageSlot(() => this.cleanMedia(up)); }
  private async cleanMedia(up: Upload): Promise<PreparedMedia> {
    const video = cleanVideo(up.buffer);
    let main: Stored, thumb: Stored | null = null, width: number | null = null, height: number | null = null;
    if (video) main = { buffer: video, name: safeName(up.originalname, 'mp4'), mime: 'video/mp4', ext: 'mp4' };
    else {
      if (up.buffer.length > MEDIA_IMAGE_BYTES) throw badRequest('file_rejected', 'Fotoğraf en fazla 15 MB olabilir.', { file: 'Fotoğraf en fazla 15 MB olabilir' });
      try {
        const img = sharp(up.buffer, { limitInputPixels: 60_000_000, failOn: 'error' });
        if (!['jpeg', 'png', 'webp'].includes((await img.metadata()).format ?? '')) throw new Error('format');
        const big = await img.rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
        ({ width, height } = big.info);
        const name = safeName(up.originalname, 'webp');
        main = { buffer: big.data, name, mime: 'image/webp', ext: 'webp' };
        thumb = { buffer: await sharp(big.data).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer(), name, mime: 'image/webp', ext: 'webp' };
      } catch { throw badRequest('file_rejected', 'JPEG, PNG, WebP fotoğraf veya MP4 video seç.', { file: 'JPEG, PNG, WebP fotoğraf veya MP4 video seç' }); }
    }
    return { main, thumb, type: video ? 'video' : 'image', width, height };
  }
  async storeMedia<T>(db: Queryable, { main, thumb, type, width, height }: PreparedMedia, meta: { ownerId: string; eventId: string }, fn: (m: { fileId: string; thumbId: string | null; type: 'image' | 'video'; width: number | null; height: number | null }) => Promise<T>): Promise<T> {
    const size = main.buffer.length + (thumb?.buffer.length ?? 0);
    const used = await db.selectFrom('files').select((eb) => [eb.fn.sum<string>('size_bytes').as('event'), eb.fn.sum<string>('size_bytes').filterWhere('owner_id', '=', meta.ownerId).as('mine')]).where('event_id', '=', meta.eventId).where('purpose', '=', 'media').where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    if (Number(used.mine ?? 0) + size > PERSON_MEDIA_QUOTA) throw conflict('storage_quota', 'Bu etkinlikteki paylaşım alanın doldu. Eski bir paylaşımını silebilirsin.');
    if (Number(used.event ?? 0) + size > EVENT_MEDIA_QUOTA) throw conflict('storage_quota', 'Etkinliğin paylaşım alanı doldu.');
    const m = { ...meta, purpose: 'media', visibility: 'event' as const };
    return this.store(db, main, m, (fileId) => (thumb ? this.store(db, thumb, m, (thumbId) => fn({ fileId, thumbId, type, width, height })) : fn({ fileId, thumbId: null, type, width, height })));
  }
  /** Yetki kontrolü çağıranın sorumluluğundadır. Videoda ileri sarma için aralık isteklerini destekler. */
  async sendMedia(id: string, shared: boolean, res: Response) {
    const f = await this.db.selectFrom('files').select(['storage_key', 'mime_type']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('Dosya bulunamadı.');
    const path = await this.local(f.storage_key);
    await new Promise<void>((done, fail) => res.sendFile(path, {
      headers: { 'Content-Type': f.mime_type, 'Cache-Control': shared ? 'public, max-age=300' : 'private, max-age=300', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin' }, cacheControl: false,
    }, (e) => { if (e && !res.headersSent) fail(notFound('Dosya bulunamadı.')); else done(); }));
  }

  async markDeleted(db: Queryable, id: string) { await db.updateTable('files').set({ deleted_at: new Date() }).where('id', '=', id).execute(); }
  /** Transaction bittikten sonra çağrılır; geri alınan bir işlem dosyayı yok etmiş olmaz. */
  async purge(id: string) {
    const f = await this.db.selectFrom('files').select('storage_key').where('id', '=', id).where('deleted_at', 'is not', null).executeTakeFirst();
    if (!f) return;
    await this.db.deleteFrom('file_blobs').where('storage_key', '=', f.storage_key).execute();
    await rm(this.path(f.storage_key), { force: true }).catch((e) => this.log.warn(`Dosya silinemedi: ${e.message}`));
  }

  /** Dosyanın diskteki yolunu verir; disk sıfırlanmışsa içeriği veritabanından geri yazar. */
  async local(key: string): Promise<string> {
    const path = this.path(key);
    if (!this.inDatabase || (await access(path).then(() => true, () => false))) return path;
    const blob = await this.db.selectFrom('file_blobs').select('data').where('storage_key', '=', key).executeTakeFirst();
    if (!blob) throw notFound('Dosya bulunamadı.');
    const temp = `${path}.${randomUUID()}`;
    await mkdir(this.root, { recursive: true });
    await writeFile(temp, blob.data, { mode: 0o600 });
    await rename(temp, path);
    return path;
  }

  async sendPublic(id: string, res: Response) {
    const f = await this.db.selectFrom('files').selectAll().where('id', '=', id).where('visibility', '=', 'public').where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('Dosya bulunamadı.');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    this.pipe(f, res, await this.local(f.storage_key));
  }
  /** Yetki kontrolü çağıranın sorumluluğundadır. Her zaman indirilir, tarayıcıda çalıştırılmaz. */
  async sendPrivate(id: string, res: Response) {
    const f = await this.db.selectFrom('files').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('Dosya bulunamadı.');
    res.setHeader('Content-Disposition', `attachment; filename="dosya.${f.storage_key.split('.')[1]}"; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    this.pipe(f, res, await this.local(f.storage_key));
  }
  private pipe(f: { mime_type: string; size_bytes: string | number | bigint }, res: Response, path: string) {
    res.setHeader('Content-Type', f.mime_type);
    const s = createReadStream(path);
    s.on('open', () => res.setHeader('Content-Length', String(f.size_bytes)));
    s.on('error', (e) => { this.log.error(`Dosya okunamadı: ${e.message}`); if (!res.headersSent) res.status(404).json({ error: { code: 'not_found', message: 'Dosya bulunamadı.', requestId: '' } }); else res.destroy(); });
    s.pipe(res);
  }
  private path(key: string) {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Geçersiz depolama anahtarı');
    return p;
  }
}

/** multer dosya adını latin1 okur; Türkçe harfler için UTF-8'e çevrilir. */
function safeName(raw: string, ext: string) {
  const name = Buffer.from(raw, 'latin1').toString('utf8').normalize('NFC').replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 80);
  return `${name || 'dosya'}.${ext}`;
}
