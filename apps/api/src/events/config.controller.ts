import { Controller, Delete, Get, HttpCode, Ip, Param, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { criteriaSchema, emailListQuery, type EventSettings, eventSettingsSchema, faqsSchema, fieldsSchema, IMAGE_SLOTS, type ImageSlot, type ThemeInput, themeSchema } from '@gj/shared';
import { z } from 'zod';
import { AdminService } from '../admin/admin.service';
import { type Auth, EventRoles } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { badRequest } from '../common/errors';
import { IdParam, ZBody, ZodPipe, ZQuery } from '../common/zod';
import type { Upload } from '../files/files.service';
import { EventConfigService } from './config.service';

const Slot = () => Param('slot', new ZodPipe(z.enum(IMAGE_SLOTS)));
const Scope = () => Param('scope', new ZodPipe(z.enum(['application', 'jury'])));

@Controller('events/:eventId')
export class EventConfigController {
  constructor(private readonly config: EventConfigService, private readonly admin: AdminService) {}

  @EventRoles('organizer') @Put('theme') @HttpCode(204)
  theme(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @ZBody(themeSchema) b: ThemeInput, @Ip() ip: string) { return this.config.saveTheme(a, id, b, ip); }
  @EventRoles('organizer') @Post('images/:slot') @HttpCode(204) @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2, fieldSize: 100_000 } }))
  image(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @Slot() slot: ImageSlot, @UploadedFile() file: Upload | undefined, @Ip() ip: string) {
    if (!file) throw badRequest('validation', 'Bir görsel seç.', { image: 'Bir görsel seç' });
    return this.config.setImage(a, id, slot, file, ip);
  }
  @EventRoles('organizer') @Delete('images/:slot') @HttpCode(204)
  removeImage(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @Slot() slot: ImageSlot, @Ip() ip: string) { return this.config.setImage(a, id, slot, null, ip); }
  @EventRoles('organizer') @Put('faqs') @HttpCode(204)
  faqs(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @ZBody(faqsSchema) b: z.infer<typeof faqsSchema>, @Ip() ip: string) { return this.config.saveFaqs(a, id, b, ip); }
  @EventRoles('organizer') @Put('settings') @HttpCode(204)
  settings(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @ZBody(eventSettingsSchema) b: EventSettings, @Ip() ip: string) { return this.config.saveSettings(a, id, b, ip); }
  @EventRoles('organizer') @Get('application-fields')
  fields(@IdParam('eventId') id: string) { return this.config.getFields(id); }
  @EventRoles('organizer') @Put('application-fields') @HttpCode(204)
  saveFields(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @ZBody(fieldsSchema) b: z.infer<typeof fieldsSchema>, @Ip() ip: string) { return this.config.saveFields(a, id, b, ip); }
  @EventRoles('organizer') @Get('criteria/:scope')
  criteria(@IdParam('eventId') id: string, @Scope() scope: 'application' | 'jury') { return this.config.getCriteria(id, scope); }
  @EventRoles('organizer') @Put('criteria/:scope') @HttpCode(204)
  saveCriteria(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @Scope() scope: 'application' | 'jury', @ZBody(criteriaSchema) b: z.infer<typeof criteriaSchema>, @Ip() ip: string) { return this.config.saveCriteria(a, id, scope, b, ip); }
  @EventRoles('organizer') @Get('emails')
  emails(@IdParam('eventId') id: string, @ZQuery(emailListQuery) q: z.infer<typeof emailListQuery>) { return this.admin.listEmails(q, id); }
  @EventRoles('organizer') @Post('emails/:emailId/retry') @HttpCode(204)
  retryEmail(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @IdParam('emailId') emailId: string, @Ip() ip: string) { return this.admin.retryEmail(a, emailId, ip, id); }
}
