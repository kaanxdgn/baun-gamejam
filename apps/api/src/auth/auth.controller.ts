import { Controller, Delete, Get, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { changePasswordSchema, completeTokenSchema, forgotSchema, loginSchema, profileSchema, registerSchema } from '@gj/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { type AppRequest, type Auth, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { IdParam, ZBody } from '../common/zod';
import { CONFIG, type Config } from '../config';
import { devMailHint } from '../mail/transport';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, @Inject(CONFIG) private readonly config: Config) {}

  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Post('register') @HttpCode(202)
  async register(@ZBody(registerSchema) body: z.infer<typeof registerSchema>, @Req() req: AppRequest) { await this.auth.register(body, req.ip); return devMailHint(this.config); }

  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('forgot-password') @HttpCode(202)
  async forgot(@ZBody(forgotSchema) body: z.infer<typeof forgotSchema>) { await this.auth.forgotPassword(body.email); return devMailHint(this.config); }

  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Post('complete-token') @HttpCode(204)
  async completeToken(@ZBody(completeTokenSchema) body: z.infer<typeof completeTokenSchema>, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    this.sessions.setCookie(res, (await this.auth.completeToken(body, req)).token);
  }

  @Public() @Post('login') @HttpCode(204)
  async login(@ZBody(loginSchema) body: z.infer<typeof loginSchema>, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    this.sessions.setCookie(res, (await this.auth.login(body, req)).token);
  }

  @SignedIn({ beforePasswordChange: true }) @Post('logout') @HttpCode(204)
  async logout(@CurrentAuth() auth: Auth, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(auth);
    this.sessions.clearCookie(res);
  }

  @SignedIn({ beforePasswordChange: true }) @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('change-password') @HttpCode(204)
  async changePassword(@CurrentAuth() auth: Auth, @ZBody(changePasswordSchema) body: z.infer<typeof changePasswordSchema>, @Req() req: AppRequest, @Res({ passthrough: true }) res: Response) {
    this.sessions.setCookie(res, (await this.auth.changePassword(auth, body, req)).token);
  }

  /** Oturum yoksa null döner; ziyaretçi için hata değildir. */
  @Public() @Get('me')
  async me(@Req() req: AppRequest) { return { user: req.auth ? await this.auth.me(req.auth) : null }; }

  @SignedIn() @Patch('profile') @HttpCode(204)
  profile(@CurrentAuth() auth: Auth, @ZBody(profileSchema) body: z.infer<typeof profileSchema>) { return this.auth.updateProfile(auth, body); }

  @SignedIn() @Get('sessions')
  listSessions(@CurrentAuth() auth: Auth) { return this.auth.listSessions(auth); }

  @SignedIn() @Delete('sessions/:sessionId') @HttpCode(204)
  revokeSession(@CurrentAuth() auth: Auth, @IdParam('sessionId') id: string) { return this.auth.revokeSession(auth, id); }
}
