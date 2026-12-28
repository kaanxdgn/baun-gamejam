import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MaterialKind } from '@gj/shared';
import type { Response } from 'express';
import sharp from 'sharp';
import { badRequest, conflict, notFound } from '../common/errors';
import { API_ROOT, CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable } from '../db/database';
import { inspectBuild, inspectMaterial, inspectPdf } from './inspect';

const MB = 1024 * 1024;
const USER_QUOTA = 100 * MB;
const EVENT_IMAGE_QUOTA = 200 * MB;
const EVENT_BUILD_QUOTA = 10_240 * MB;
const EVENT_MATERIAL_QUOTA = 2048 * MB;
export interface Upload { buffer: Buffer; originalname: string }
interface Stored { buffer: Buffer; name: string; mime: string; ext: string }

/** Dosyalar web kökünün dışında, rastgele adla durur. Kullanıcının verdiği ad yalnızca indirirken gösterilir. */
@Injectable()
export class FilesService {
  readonly root: string;
  private readonly log = new Logger('Files');
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) config: Config) { this.root = config.UPLOAD_DIR ? resolve(config.UPLOAD_DIR) : join(API_ROOT, 'var', 'uploads'); }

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
  async storeImage<T>(db: Queryable, up: Upload, meta: { ownerId: string; eventId: string; purpose: string; width: number }, fn: (fileId: string) => Promise<T>) {
    let buffer: Buffer;
    try {
      const img = sharp(up.buffer, { limitInputPixels: 50_000_000, failOn: 'error' });
      const { format } = await img.metadata();
      if (!['jpeg', 'png', 'webp'].includes(format ?? '')) throw new Error('format');
      buffer = await img.rotate().resize({ width: meta.width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    } catch { throw badRequest('file_rejected', 'JPEG, PNG veya WebP biçiminde bir görsel seç.', { image: 'JPEG, PNG veya WebP biçiminde bir görsel seç' }); }
    const used = await db.selectFrom('files').select((eb) => eb.fn.sum<string>('size_bytes').as('n')).where('event_id', '=', meta.eventId).where('visibility', '=', 'public').where('deleted_at', 'is', null).executeTakeFirst();
    if (Number(used?.n ?? 0) + buffer.length > EVENT_IMAGE_QUOTA) throw conflict('storage_quota', 'Etkinliğin görsel alanı doldu.');
    return this.store(db, { buffer, name: safeName(up.originalname, 'webp'), mime: 'image/webp', ext: 'webp' }, { ...meta, visibility: 'public' }, fn);
  }

  async markDeleted(db: Queryable, id: string) { await db.updateTable('files').set({ deleted_at: new Date() }).where('id', '=', id).execute(); }
  /** Transaction bittikten sonra çağrılır; geri alınan bir işlem dosyayı yok etmiş olmaz. */
  async purge(id: string) {
    const f = await this.db.selectFrom('files').select('storage_key').where('id', '=', id).where('deleted_at', 'is not', null).executeTakeFirst();
    if (f) await rm(this.path(f.storage_key), { force: true }).catch((e) => this.log.warn(`Dosya silinemedi: ${e.message}`));
  }

  async sendPublic(id: string, res: Response) {
    const f = await this.db.selectFrom('files').selectAll().where('id', '=', id).where('visibility', '=', 'public').where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('Dosya bulunamadı.');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    this.pipe(f, res);
  }
  /** Yetki kontrolü çağıranın sorumluluğundadır. Her zaman indirilir, tarayıcıda çalıştırılmaz. */
  async sendPrivate(id: string, res: Response) {
    const f = await this.db.selectFrom('files').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!f) throw notFound('Dosya bulunamadı.');
    res.setHeader('Content-Disposition', `attachment; filename="dosya.${f.storage_key.split('.')[1]}"; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    this.pipe(f, res);
  }
  private pipe(f: { storage_key: string; mime_type: string; size_bytes: string | number | bigint }, res: Response) {
    res.setHeader('Content-Type', f.mime_type);
    const s = createReadStream(this.path(f.storage_key));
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
