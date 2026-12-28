import { type CanActivate, createParamDecorator, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { uuid } from '@gj/shared';
import { SessionService } from '../auth/session.service';
import { CONFIG, type Config } from '../config';
import { ACCESS, type AccessRule, allows, type AppRequest, type Auth } from './access';
import { safeEqual } from './crypto';
import { AppError, forbidden, unauthorized } from './errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Sırayla: kaynak kontrolü, oturum, CSRF, zorunlu şifre değişikliği, rol. */
@Injectable()
export class AccessGuard implements CanActivate {
  private readonly origin: string;
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService, @Inject(CONFIG) config: Config) {
    this.origin = new URL(config.APP_URL).origin;
  }

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const rule = this.reflector.get<AccessRule | undefined>(ACCESS, ctx.getHandler());
    const writes = !SAFE_METHODS.has(req.method);

    if (writes && req.headers.origin && req.headers.origin !== this.origin) throw forbidden('İstek beklenmeyen bir siteden geldi.');

    req.auth ??= await this.sessions.resolve(req); // İstek sınırlayıcı aynı istekte zaten çözmüş olabilir.
    if (rule?.kind === 'public') return true;
    if (!req.auth) throw unauthorized();

    const csrf = req.headers['x-csrf-token'];
    if (writes && (typeof csrf !== 'string' || !safeEqual(csrf, this.sessions.csrfToken(req.auth.sessionId))))
      throw new AppError(403, 'csrf', 'Güvenlik anahtarı eşleşmedi. Sayfayı yenileyip tekrar dene.');

    if (req.auth.mustChangePassword && !(rule?.kind === 'user' && rule.beforePasswordChange))
      throw new AppError(403, 'password_change_required', 'Devam etmek için önce şifreni değiştir.');

    const eventId = req.params.eventId;
    if (typeof eventId === 'string' && !uuid.safeParse(eventId).success) throw forbidden();
    if (!allows(rule, req.auth, eventId as string | undefined)) throw forbidden();
    return true;
  }
}

export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): Auth => ctx.switchToHttp().getRequest<AppRequest>().auth!);
