import { Controller, Delete, Get, HttpCode, Ip, Patch, Post, Put } from '@nestjs/common';
import { appSettingsSchema, auditQuery, createUserSchema, pageQuery, userListQuery, userStatusSchema } from '@gj/shared';
import type { z } from 'zod';
import { AdminOnly, type Auth } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { IdParam, ZBody, ZQuery } from '../common/zod';
import { AdminService } from './admin.service';
import { AuditService } from './audit.service';

@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly auditLog: AuditService) {}

  @AdminOnly() @Get('users')
  users(@ZQuery(userListQuery) q: z.infer<typeof userListQuery>) { return this.admin.listUsers(q); }
  @AdminOnly() @Post('users')
  createUser(@CurrentAuth() auth: Auth, @ZBody(createUserSchema) body: z.infer<typeof createUserSchema>, @Ip() ip: string) { return this.admin.createUser(auth, body, ip); }
  @AdminOnly() @Patch('users/:userId/status') @HttpCode(204)
  setStatus(@CurrentAuth() auth: Auth, @IdParam('userId') id: string, @ZBody(userStatusSchema) body: z.infer<typeof userStatusSchema>, @Ip() ip: string) { return this.admin.setStatus(auth, id, body, ip); }
  @AdminOnly() @Delete('users/:userId/sessions') @HttpCode(204)
  revokeSessions(@CurrentAuth() auth: Auth, @IdParam('userId') id: string, @Ip() ip: string) { return this.admin.revokeSessions(auth, id, ip); }
  @AdminOnly() @Put('users/:userId/admin') @HttpCode(204)
  grantAdmin(@CurrentAuth() auth: Auth, @IdParam('userId') id: string, @Ip() ip: string) { return this.admin.setAdmin(auth, id, true, ip); }
  @AdminOnly() @Delete('users/:userId/admin') @HttpCode(204)
  revokeAdmin(@CurrentAuth() auth: Auth, @IdParam('userId') id: string, @Ip() ip: string) { return this.admin.setAdmin(auth, id, false, ip); }

  @AdminOnly() @Get('audit')
  audit(@ZQuery(auditQuery) q: z.infer<typeof auditQuery>) { return this.auditLog.list(q); }

  @AdminOnly() @Get('settings')
  settings() { return this.admin.getSettings(); }
  @AdminOnly() @Put('settings') @HttpCode(204)
  saveSettings(@CurrentAuth() auth: Auth, @ZBody(appSettingsSchema) body: z.infer<typeof appSettingsSchema>, @Ip() ip: string) { return this.admin.saveSettings(auth, body, ip); }

  @AdminOnly() @Get('emails')
  emails(@ZQuery(pageQuery) q: z.infer<typeof pageQuery>) { return this.admin.listEmails(q); }
  @AdminOnly() @Post('emails/:emailId/retry') @HttpCode(204)
  retryEmail(@CurrentAuth() auth: Auth, @IdParam('emailId') id: string, @Ip() ip: string) { return this.admin.retryEmail(auth, id, ip); }
}
