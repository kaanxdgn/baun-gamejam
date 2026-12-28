import { Controller, Delete, Get, HttpCode, Ip, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { deleteAccountSchema } from '@gj/shared';
import type { Response } from 'express';
import { SessionService } from '../auth/session.service';
import { AdminOnly, type Auth, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { sendFile } from '../common/csv';
import { IdParam, ZBody } from '../common/zod';
import { PrivacyService } from './privacy.service';

@Controller()
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService, private readonly sessions: SessionService) {}
  /** Gizlilik sayfası, panelde ayarlı gerçek süreleri gösterir. */
  @Public() @Get('public/privacy')
  periods() { return this.privacy.periods(); }
  @SignedIn() @Get('my-data')
  async export(@CurrentAuth() a: Auth, @Res() res: Response) { sendFile(res, 'verilerim.json', 'application/json; charset=utf-8', JSON.stringify(await this.privacy.export(a), null, 2)); }
  @SignedIn() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('my-data/delete-account') @HttpCode(204)
  async eraseSelf(@CurrentAuth() a: Auth, @ZBody(deleteAccountSchema) b: { password: string }, @Ip() ip: string, @Res({ passthrough: true }) res: Response) { await this.privacy.eraseSelf(a, b.password, ip); this.sessions.clearCookie(res); }
  @AdminOnly() @Delete('admin/users/:userId') @HttpCode(204)
  erase(@CurrentAuth() a: Auth, @IdParam('userId') id: string, @Ip() ip: string) { return this.privacy.erase(a.userId, id, ip); }
}
