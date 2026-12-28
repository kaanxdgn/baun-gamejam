import { Injectable } from '@nestjs/common';
import { ModuleRef, Reflector } from '@nestjs/core';
import { InjectThrottlerOptions, InjectThrottlerStorage, ThrottlerGuard, type ThrottlerModuleOptions, type ThrottlerStorage } from '@nestjs/throttler';
import { SessionService } from '../auth/session.service';
import type { AppRequest } from './access';

/** Kampüsteki herkes aynı IP'den çıkabilir. Bu yüzden asıl sınır giriş yapmış kişiye, giriş yoksa IP'ye uygulanır; IP başına ayrıca geniş bir üst sınır vardır. */
export const throttlers = (perMinute: number): ThrottlerModuleOptions => [
  { name: 'default', ttl: 60_000, limit: perMinute },
  { name: 'ip', ttl: 60_000, limit: perMinute * 10, getTracker: (req) => `ip:${req.ip}` },
];

@Injectable()
export class PersonThrottlerGuard extends ThrottlerGuard {
  private sessions?: SessionService;
  constructor(@InjectThrottlerOptions() options: ThrottlerModuleOptions, @InjectThrottlerStorage() storage: ThrottlerStorage, reflector: Reflector, private readonly refs: ModuleRef) { super(options, storage, reflector); }
  protected override async getTracker(req: Record<string, unknown>) {
    this.sessions ??= this.refs.get(SessionService, { strict: false });
    const r = req as unknown as AppRequest;
    r.auth ??= await this.sessions.resolve(r);
    return r.auth ? `user:${r.auth.userId}` : `ip:${r.ip}`;
  }
}
