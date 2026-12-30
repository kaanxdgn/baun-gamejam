import { Controller, Delete, Get, HttpCode, Ip, Patch, Post, Put } from '@nestjs/common';
import { activeSchema, appSettingsSchema, auditQuery, createUserSchema, departmentSchema, emailListQuery, facultySchema, userListQuery, userStatusSchema } from '@gj/shared';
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

  @AdminOnly() @Get('faculties')
  faculties() { return this.admin.faculties(); }
  @AdminOnly() @Post('faculties') @HttpCode(204)
  addFaculty(@CurrentAuth() auth: Auth, @ZBody(facultySchema) b: { name: string }, @Ip() ip: string) { return this.admin.addFaculty(auth, b.name, ip); }
  @AdminOnly() @Post('departments') @HttpCode(204)
  addDepartment(@CurrentAuth() auth: Auth, @ZBody(departmentSchema) b: z.infer<typeof departmentSchema>, @Ip() ip: string) { return this.admin.addDepartment(auth, b, ip); }
  @AdminOnly() @Patch('faculties/:facultyId') @HttpCode(204)
  setFaculty(@CurrentAuth() auth: Auth, @IdParam('facultyId') id: string, @ZBody(activeSchema) b: { isActive: boolean }, @Ip() ip: string) { return this.admin.setUnitActive(auth, 'faculties', id, b.isActive, ip); }
  @AdminOnly() @Patch('departments/:departmentId') @HttpCode(204)
  setDepartment(@CurrentAuth() auth: Auth, @IdParam('departmentId') id: string, @ZBody(activeSchema) b: { isActive: boolean }, @Ip() ip: string) { return this.admin.setUnitActive(auth, 'departments', id, b.isActive, ip); }

  @AdminOnly() @Get('emails')
  emails(@ZQuery(emailListQuery) q: z.infer<typeof emailListQuery>) { return this.admin.listEmails(q); }
  @AdminOnly() @Post('emails/:emailId/retry') @HttpCode(204)
  retryEmail(@CurrentAuth() auth: Auth, @IdParam('emailId') id: string, @Ip() ip: string) { return this.admin.retryEmail(auth, id, ip); }
}
