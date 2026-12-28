import { Controller, Delete, Get, HttpCode, Ip, Param, Post, Put } from '@nestjs/common';
import { announcementSchema, mailTemplateSchema, noticeQuery, readNoticesSchema } from '@gj/shared';
import type { z } from 'zod';
import { AdminOnly, type Auth, EventRoles, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { IdParam, ZBody, ZQuery } from '../common/zod';
import { NoticesService } from './notices.service';

type AnnouncementInput = z.infer<typeof announcementSchema>;
type TemplateInput = z.infer<typeof mailTemplateSchema>;

@Controller()
export class NoticesController {
  constructor(private readonly notices: NoticesService) {}
  @SignedIn() @Get('notifications')
  list(@CurrentAuth() a: Auth, @ZQuery(noticeQuery) q: z.infer<typeof noticeQuery>) { return this.notices.list(a, q); }
  @SignedIn() @Get('notifications/unread')
  unread(@CurrentAuth() a: Auth) { return this.notices.unread(a); }
  @SignedIn() @Post('notifications/read') @HttpCode(204)
  read(@CurrentAuth() a: Auth, @ZBody(readNoticesSchema) b: { ids?: string[] }) { return this.notices.read(a, b.ids); }

  @EventRoles('organizer', 'instructor', 'assistant_instructor', 'jury', 'participant', 'applicant') @Get('events/:eventId/announcements')
  announcements(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.notices.announcements(a, e); }
  @EventRoles('organizer') @Post('events/:eventId/announcements') @HttpCode(204)
  add(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(announcementSchema) b: AnnouncementInput, @Ip() ip: string) { return this.notices.saveAnnouncement(a, e, null, b, ip); }
  @EventRoles('organizer') @Put('events/:eventId/announcements/:announcementId') @HttpCode(204)
  update(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('announcementId') id: string, @ZBody(announcementSchema) b: AnnouncementInput, @Ip() ip: string) { return this.notices.saveAnnouncement(a, e, id, b, ip); }
  @EventRoles('organizer') @Delete('events/:eventId/announcements/:announcementId') @HttpCode(204)
  remove(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('announcementId') id: string, @Ip() ip: string) { return this.notices.removeAnnouncement(a, e, id, ip); }

  @EventRoles('organizer') @Get('events/:eventId/email-templates')
  templates(@IdParam('eventId') e: string) { return this.notices.templates(e); }
  @EventRoles('organizer') @Put('events/:eventId/email-templates/:key') @HttpCode(204)
  saveTemplate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Param('key') key: string, @ZBody(mailTemplateSchema) b: TemplateInput, @Ip() ip: string) { return this.notices.saveTemplate(a, e, key, b, ip); }
  @EventRoles('organizer') @Delete('events/:eventId/email-templates/:key') @HttpCode(204)
  resetTemplate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Param('key') key: string, @Ip() ip: string) { return this.notices.saveTemplate(a, e, key, null, ip); }
  @AdminOnly() @Get('admin/email-templates')
  globalTemplates() { return this.notices.templates(null); }
  @AdminOnly() @Put('admin/email-templates/:key') @HttpCode(204)
  saveGlobal(@CurrentAuth() a: Auth, @Param('key') key: string, @ZBody(mailTemplateSchema) b: TemplateInput, @Ip() ip: string) { return this.notices.saveTemplate(a, null, key, b, ip); }
  @AdminOnly() @Delete('admin/email-templates/:key') @HttpCode(204)
  resetGlobal(@CurrentAuth() a: Auth, @Param('key') key: string, @Ip() ip: string) { return this.notices.saveTemplate(a, null, key, null, ip); }
}
