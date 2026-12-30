import { Controller, Delete, Get, HttpCode, Ip, Param, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { allocateSchema, budgetCategorySchema, budgetEntrySchema, cateringSchema, equipmentSchema, organizerTaskSchema, sponsorSchema, workspaceSchema } from '@gj/shared';
import { z } from 'zod';
import { type Auth, EventRoles } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { badRequest } from '../common/errors';
import { IdParam, ZBody, ZodPipe } from '../common/zod';
import type { Upload } from '../files/files.service';
import { FinanceService } from './finance.service';

const Organizer = () => EventRoles('organizer');
type In<T extends z.ZodType> = z.infer<T>;
const TABLES = { workspaces: 'workspaces', equipment: 'equipment', catering: 'catering_plans', 'organizer-tasks': 'organizer_tasks' } as const;

@Controller('events/:eventId')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}
  @Organizer() @Get('sponsors')
  sponsors(@IdParam('eventId') e: string) { return this.finance.sponsors(e); }
  @Organizer() @Post('sponsors')
  addSponsor(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(sponsorSchema) b: In<typeof sponsorSchema>, @Ip() ip: string) { return this.finance.saveSponsor(a, e, null, b, ip); }
  @Organizer() @Put('sponsors/:sponsorId')
  updateSponsor(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sponsorId') id: string, @ZBody(sponsorSchema) b: In<typeof sponsorSchema>, @Ip() ip: string) { return this.finance.saveSponsor(a, e, id, b, ip); }
  @Organizer() @Delete('sponsors/:sponsorId') @HttpCode(204)
  removeSponsor(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sponsorId') id: string, @Ip() ip: string) { return this.finance.removeSponsor(a, e, id, ip); }
  @Organizer() @Post('sponsors/:sponsorId/logo') @HttpCode(204) @UseInterceptors(FileInterceptor('image', { limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2, fieldSize: 100_000 } }))
  logo(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sponsorId') id: string, @UploadedFile() f: Upload | undefined, @Ip() ip: string) {
    if (!f) throw badRequest('validation', 'Bir görsel seç.', { image: 'Bir görsel seç' });
    return this.finance.setLogo(a, e, id, f, ip);
  }

  @Organizer() @Get('budget')
  budget(@IdParam('eventId') e: string) { return this.finance.budget(e); }
  @Organizer() @Post('budget-categories') @HttpCode(204)
  addCategory(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(budgetCategorySchema) b: In<typeof budgetCategorySchema>, @Ip() ip: string) { return this.finance.saveCategory(a, e, null, b, ip); }
  @Organizer() @Put('budget-categories/:categoryId') @HttpCode(204)
  updateCategory(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('categoryId') id: string, @ZBody(budgetCategorySchema) b: In<typeof budgetCategorySchema>, @Ip() ip: string) { return this.finance.saveCategory(a, e, id, b, ip); }
  @Organizer() @Delete('budget-categories/:categoryId') @HttpCode(204)
  removeCategory(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('categoryId') id: string, @Ip() ip: string) { return this.finance.removeCategory(a, e, id, ip); }
  @Organizer() @Post('budget-entries') @HttpCode(204)
  addEntry(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(budgetEntrySchema) b: In<typeof budgetEntrySchema>, @Ip() ip: string) { return this.finance.saveEntry(a, e, null, b, ip); }
  @Organizer() @Put('budget-entries/:entryId') @HttpCode(204)
  updateEntry(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('entryId') id: string, @ZBody(budgetEntrySchema) b: In<typeof budgetEntrySchema>, @Ip() ip: string) { return this.finance.saveEntry(a, e, id, b, ip); }
  @Organizer() @Delete('budget-entries/:entryId') @HttpCode(204)
  removeEntry(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('entryId') id: string, @Ip() ip: string) { return this.finance.removeEntry(a, e, id, ip); }

  @Organizer() @Get('resources')
  resources(@IdParam('eventId') e: string) { return this.finance.resources(e); }
  @Organizer() @Post('resources/workspaces') @HttpCode(204)
  addWorkspace(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(workspaceSchema) b: In<typeof workspaceSchema>, @Ip() ip: string) { return this.finance.saveWorkspace(a, e, null, b, ip); }
  @Organizer() @Put('resources/workspaces/:id') @HttpCode(204)
  updateWorkspace(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @ZBody(workspaceSchema) b: In<typeof workspaceSchema>, @Ip() ip: string) { return this.finance.saveWorkspace(a, e, id, b, ip); }
  @Organizer() @Post('resources/equipment') @HttpCode(204)
  addEquipment(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(equipmentSchema) b: In<typeof equipmentSchema>, @Ip() ip: string) { return this.finance.saveEquipment(a, e, null, b, ip); }
  @Organizer() @Put('resources/equipment/:id') @HttpCode(204)
  updateEquipment(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @ZBody(equipmentSchema) b: In<typeof equipmentSchema>, @Ip() ip: string) { return this.finance.saveEquipment(a, e, id, b, ip); }
  @Organizer() @Post('resources/equipment/:id/allocate') @HttpCode(204)
  allocate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @ZBody(allocateSchema) b: In<typeof allocateSchema>, @Ip() ip: string) { return this.finance.allocate(a, e, id, b, ip); }
  @Organizer() @Post('resources/equipment/:id/return') @HttpCode(204)
  giveBack(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @Ip() ip: string) { return this.finance.allocate(a, e, id, null, ip); }
  @Organizer() @Post('resources/catering') @HttpCode(204)
  addCatering(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(cateringSchema) b: In<typeof cateringSchema>, @Ip() ip: string) { return this.finance.saveCatering(a, e, null, b, ip); }
  @Organizer() @Put('resources/catering/:id') @HttpCode(204)
  updateCatering(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @ZBody(cateringSchema) b: In<typeof cateringSchema>, @Ip() ip: string) { return this.finance.saveCatering(a, e, id, b, ip); }
  @Organizer() @Post('resources/organizer-tasks') @HttpCode(204)
  addTask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(organizerTaskSchema) b: In<typeof organizerTaskSchema>, @Ip() ip: string) { return this.finance.saveTask(a, e, null, b, ip); }
  @Organizer() @Put('resources/organizer-tasks/:id') @HttpCode(204)
  updateTask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('id') id: string, @ZBody(organizerTaskSchema) b: In<typeof organizerTaskSchema>, @Ip() ip: string) { return this.finance.saveTask(a, e, id, b, ip); }
  @Organizer() @Delete('resources/:kind/:id') @HttpCode(204)
  removeResource(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Param('kind', new ZodPipe(z.enum(Object.keys(TABLES) as [keyof typeof TABLES]))) kind: keyof typeof TABLES, @IdParam('id') id: string, @Ip() ip: string) { return this.finance.removeResource(a, e, TABLES[kind], id, ip); }
}
