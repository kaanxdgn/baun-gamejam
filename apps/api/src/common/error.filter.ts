import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { ApiErrorBody } from '@gj/shared';
import type { Request, Response } from 'express';
import { AppError } from './errors';

interface PgError { code: string; constraint?: string; table?: string }
const isPgError = (e: unknown): e is PgError => typeof (e as PgError)?.code === 'string' && /^[0-9A-Z]{5}$/.test((e as PgError).code);

/** Bütün hatalar tek biçimde döner. Beklenmeyen hatanın ayrıntısı yalnızca sunucu günlüğüne yazılır. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');

  catch(e: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request & { id: string }>();
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return res.end();
    const { status, code, message, fields } = this.describe(e);
    if (status >= 500) this.log.error(`${req.id} ${req.method} ${req.path}: ${e instanceof Error ? e.stack : String(e)}`);
    const body: ApiErrorBody = { error: { code, message, fields, requestId: req.id } };
    res.status(status).json(body);
  }

  private describe(e: unknown): { status: number; code: string; message: string; fields?: Record<string, string> } {
    if (e instanceof AppError) return { status: e.getStatus(), code: e.code, message: e.message, fields: e.fields };
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const known: Record<number, [string, string]> = {
        400: ['bad_request', 'İstek okunamadı.'],
        404: ['not_found', 'Aradığın sayfa veya kayıt bulunamadı.'],
        413: ['too_large', 'Gönderilen veri çok büyük.'],
        429: ['rate_limited', 'Çok fazla istek gönderildi. Bir dakika bekleyip tekrar dene.'],
      };
      const [code, message] = known[status] ?? ['error', 'İstek tamamlanamadı.'];
      return { status, code, message };
    }
    // Express'in gövde okuyucusu kendi hata türünü kullanır.
    const bodyError = e as { type?: string; status?: number };
    if (bodyError?.type === 'entity.too.large') return { status: 413, code: 'too_large', message: 'Gönderilen veri çok büyük.' };
    if (bodyError?.type === 'entity.parse.failed') return { status: 400, code: 'bad_request', message: 'İstek okunamadı.' };
    // Bilinmeyen karakter seti, bozuk sıkıştırma gibi istemci hataları sunucu hatası sayılmaz.
    if (bodyError?.status && bodyError.status >= 400 && bodyError.status < 500) return { status: bodyError.status, code: 'bad_request', message: 'İstek okunamadı.' };
    if (isPgError(e)) {
      if (e.code === '23505') return { status: 409, code: 'duplicate', message: 'Bu kayıt zaten var.' };
      if (e.code === '23503') return { status: 409, code: 'in_use', message: 'İlişkili kayıt bulunamadı veya kayıt başka yerde kullanılıyor.' };
      if (e.code === '23001') return { status: 409, code: 'locked', message: 'Bu kayıt kilitli, değiştirilemez.' };
      if (e.constraint === 'quota_full') return { status: 409, code: 'quota_full', message: 'Bu kategoride boş kontenjan kalmadı.' };
      if (e.constraint === 'submission_window') return { status: 409, code: 'deadline_passed', message: 'Teslim süresi doldu.' };
      // Metin içindeki NUL karakterini PostgreSQL saklayamaz.
      if (e.code === '22021' || e.code === '22P05') return { status: 400, code: 'invalid', message: 'Metinde geçersiz karakter var.' };
      if (e.code === '23514') return { status: 400, code: 'invalid', message: 'Girilen değerler kurallara uymuyor.' };
      if (e.code === '40P01' || e.code === '40001') return { status: 409, code: 'retry', message: 'Aynı anda başka bir işlem yapıldı. Tekrar dene.' };
    }
    return { status: 500, code: 'internal', message: 'Beklenmeyen bir hata oluştu. Tekrar dene, sürerse hata kodunu organizatöre ilet.' };
  }
}
