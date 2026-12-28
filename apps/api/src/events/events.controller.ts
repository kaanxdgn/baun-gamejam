import { Controller, Delete, Get, HttpCode, Ip, Param, Patch, Post, Req } from '@nestjs/common';
import { assignRoleSchema, auditQuery, archiveQuery, createEventSchema, eventStatusSchema, type UpdateEvent, updateEventSchema } from '@gj/shared';
import type { z } from 'zod';
import { AuditService } from '../admin/audit.service';
import { AdminOnly, type AppRequest, type Auth, EventRoles, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { IdParam, ZBody, ZQuery } from '../common/zod';
import { EventsService } from './events.service';

@Controller()
export class EventsController {
  constructor(private readonly events: EventsService, private readonly auditLog: AuditService) {}

  @Public() @Get('public/events')
  listPublic() { return this.events.listPublic(); }

  @Public() @Get('public/archive')
  archive(@ZQuery(archiveQuery) q: z.infer<typeof archiveQuery>) { return this.events.archive(q); }
  @Public() @Get('public/events/:slug')
  getPublic(@Param('slug') slug: string, @Req() req: AppRequest) { return this.events.getPublic(slug, req.auth); }

  @SignedIn() @Get('events')
  list(@CurrentAuth() auth: Auth) { return this.events.listManaged(auth); }

  @AdminOnly() @Post('events')
  create(@CurrentAuth() auth: Auth, @ZBody(createEventSchema) body: z.infer<typeof createEventSchema>, @Ip() ip: string) { return this.events.create(auth, body, ip); }

  @EventRoles('organizer', 'instructor', 'assistant_instructor', 'jury') @Get('events/:eventId')
  get(@CurrentAuth() auth: Auth, @IdParam('eventId') id: string) { return this.events.getManaged(auth, id); }

  @EventRoles('organizer') @Patch('events/:eventId') @HttpCode(204)
  update(@CurrentAuth() auth: Auth, @IdParam('eventId') id: string, @ZBody(updateEventSchema) body: UpdateEvent, @Ip() ip: string) { return this.events.update(auth, id, body, ip); }

  @EventRoles('organizer') @Post('events/:eventId/status') @HttpCode(204)
  setStatus(@CurrentAuth() auth: Auth, @IdParam('eventId') id: string, @ZBody(eventStatusSchema) body: z.infer<typeof eventStatusSchema>, @Ip() ip: string) { return this.events.setStatus(auth, id, body, ip); }

  @EventRoles('organizer') @Get('events/:eventId/roles')
  roles(@IdParam('eventId') id: string) { return this.events.listRoles(id); }

  @EventRoles('organizer') @Post('events/:eventId/roles') @HttpCode(204)
  assignRole(@CurrentAuth() auth: Auth, @IdParam('eventId') id: string, @ZBody(assignRoleSchema) body: z.infer<typeof assignRoleSchema>, @Ip() ip: string) { return this.events.assignRole(auth, id, body, ip); }

  @EventRoles('organizer') @Delete('events/:eventId/roles/:roleId') @HttpCode(204)
  removeRole(@CurrentAuth() auth: Auth, @IdParam('eventId') id: string, @IdParam('roleId') roleId: string, @Ip() ip: string) { return this.events.removeRole(auth, id, roleId, ip); }

  @EventRoles('organizer') @Get('events/:eventId/audit')
  audit(@IdParam('eventId') id: string, @ZQuery(auditQuery) q: z.infer<typeof auditQuery>) { return this.auditLog.list(q, id); }
}
