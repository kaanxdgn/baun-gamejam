import { HttpException } from '@nestjs/common';

export class AppError extends HttpException {
  constructor(status: number, readonly code: string, message: string, readonly fields?: Record<string, string>) {
    super({ code, message }, status);
  }
}
export const badRequest = (code: string, message: string, fields?: Record<string, string>) => new AppError(400, code, message, fields);
export const unauthorized = () => new AppError(401, 'unauthorized', 'Devam etmek için giriş yap.');
export const forbidden = (message = 'Bu işlem için yetkin yok.') => new AppError(403, 'forbidden', message);
export const notFound = (message = 'Kayıt bulunamadı.') => new AppError(404, 'not_found', message);
export const conflict = (code: string, message: string) => new AppError(409, code, message);
