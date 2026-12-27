import { Controller, Delete, Get, HttpCode, Ip, Patch, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { adjustmentSchema, checkInSchema, MATERIAL_MAX_BYTES, materialSchema, messageSchema, minutesSchema, paymentSchema, rateSchema, ratingSchema, recordSchema, sessionSchema, type TrainingInput, trainingSchema } from '@gj/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { type Auth, EventRoles, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { sendCsv } from '../common/csv';
import { IdParam, ZBody, ZForm } from '../common/zod';
import type { Upload } from '../files/files.service';
import { AttendanceService } from './attendance.service';
import { FeesService } from './fees.service';
import { TrainingService } from './training.service';

const Members = () => EventRoles('organizer', 'instructor', 'assistant_instructor', 'jury', 'participant');
/** Eğitime atanmış olma koşulunu servis ayrıca denetler. */
const Teachers = () => EventRoles('organizer', 'instructor', 'assistant_instructor');

@Controller('events/:eventId/trainings')
export class TrainingController {
  constructor(private readonly trainings: TrainingService, private readonly attendance: AttendanceService) {}
  @Members() @Get()
  list(@IdParam('eventId') e: string) { return this.trainings.list(e); }
  @EventRoles('organizer') @Post()
  create(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(trainingSchema) b: TrainingInput, @Ip() ip: string) { return this.trainings.create(a, e, b, ip); }
  @Members() @Get(':trainingId')
  detail(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string) { return this.trainings.detail(a, e, id); }
  @EventRoles('organizer') @Patch(':trainingId') @HttpCode(204)
  update(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @ZBody(trainingSchema) b: TrainingInput, @Ip() ip: string) { return this.trainings.update(a, e, id, b, ip); }
  @EventRoles('organizer') @Post(':trainingId/cancel') @HttpCode(204)
  cancel(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @Ip() ip: string) { return this.trainings.cancel(a, e, id, ip); }

  @Teachers() @Post(':trainingId/materials') @HttpCode(204) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MATERIAL_MAX_BYTES, files: 1, fields: 2, fieldSize: 100_000 } }))
  addMaterial(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @ZForm(materialSchema) b: z.infer<typeof materialSchema>, @UploadedFile() f: Upload | undefined, @Ip() ip: string) { return this.trainings.addMaterial(a, e, id, b, f, ip); }
  @Teachers() @Delete(':trainingId/materials/:materialId') @HttpCode(204)
  removeMaterial(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @IdParam('materialId') m: string, @Ip() ip: string) { return this.trainings.removeMaterial(a, e, id, m, ip); }
  @Members() @Get(':trainingId/materials/:materialId/file')
  download(@IdParam('eventId') e: string, @IdParam('trainingId') id: string, @IdParam('materialId') m: string, @Res() res: Response) { return this.trainings.downloadMaterial(e, id, m, res); }

  @EventRoles('participant') @Post(':trainingId/questions') @HttpCode(204)
  ask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @ZBody(messageSchema) b: { body: string }) { return this.trainings.ask(a, e, id, b.body); }
  @Teachers() @Post(':trainingId/questions/:questionId/answers') @HttpCode(204)
  answer(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @IdParam('questionId') q: string, @ZBody(messageSchema) b: { body: string }) { return this.trainings.answer(a, e, id, q, b.body); }
  @Members() @Delete(':trainingId/questions/:questionId') @HttpCode(204)
  removeQuestion(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @IdParam('questionId') q: string, @Ip() ip: string) { return this.trainings.removeQuestion(a, e, id, q, ip); }
  @EventRoles('participant') @Put(':trainingId/rating') @HttpCode(204)
  rate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @ZBody(ratingSchema) b: z.infer<typeof ratingSchema>) { return this.trainings.rate(a, e, id, b); }
  @Teachers() @Post(':trainingId/sessions')
  createSession(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('trainingId') id: string, @ZBody(sessionSchema) b: z.infer<typeof sessionSchema>, @Ip() ip: string) { return this.attendance.createSession(a, e, id, b, ip); }
}

@Controller()
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}
  @EventRoles('organizer') @Get('events/:eventId/attendance')
  summary(@IdParam('eventId') e: string) { return this.attendance.summary(e); }
  @EventRoles('organizer') @Get('events/:eventId/attendance-export')
  async export(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Ip() ip: string, @Res() res: Response) { sendCsv(res, 'devam-durumu', await this.attendance.exportCsv(a, e, ip)); }
  @EventRoles('participant') @Get('events/:eventId/my-attendance')
  mine(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.attendance.mine(a, e); }
  @Teachers() @Get('events/:eventId/sessions/:sessionId')
  roster(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sessionId') s: string) { return this.attendance.roster(a, e, s); }
  @Teachers() @Post('events/:eventId/sessions/:sessionId/qr')
  qr(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sessionId') s: string) { return this.attendance.issueQr(a, e, s); }
  @Teachers() @Put('events/:eventId/sessions/:sessionId/records/:userId') @HttpCode(204)
  record(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('sessionId') s: string, @IdParam('userId') u: string, @ZBody(recordSchema) b: z.infer<typeof recordSchema>, @Ip() ip: string) { return this.attendance.setRecord(a, e, s, u, b, ip); }
  @SignedIn() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('attendance/check-in')
  checkIn(@CurrentAuth() a: Auth, @ZBody(checkInSchema) b: { token: string }) { return this.attendance.checkIn(a, b.token); }
}

@Controller('events/:eventId')
export class FeesController {
  constructor(private readonly fees: FeesService) {}
  @EventRoles('organizer') @Get('fees')
  report(@IdParam('eventId') e: string) { return this.fees.report(e); }
  @EventRoles('organizer') @Get('fees-export')
  async export(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Ip() ip: string, @Res() res: Response) { sendCsv(res, 'hakedisler', await this.fees.exportCsv(a, e, ip)); }
  @EventRoles('organizer') @Put('fee-rates') @HttpCode(204)
  setRate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(rateSchema) b: z.infer<typeof rateSchema>, @Ip() ip: string) { return this.fees.setRate(a, e, b, ip); }
  @EventRoles('organizer') @Delete('fee-rates/:rateId') @HttpCode(204)
  removeRate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('rateId') id: string, @Ip() ip: string) { return this.fees.removeRate(a, e, id, ip); }
  /** Organizatör de burada yalnızca kendi kaydını görür; tamamı için /fees kullanılır. */
  @Teachers() @Get('my-earnings')
  mine(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.fees.mine(a, e); }
  @Teachers() @Put('earnings/:earningId/actual') @HttpCode(204)
  actual(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('earningId') id: string, @ZBody(minutesSchema) b: { minutes: number }, @Ip() ip: string) { return this.fees.reportActual(a, e, id, b.minutes, ip); }
  @EventRoles('organizer') @Post('earnings/:earningId/approve') @HttpCode(204)
  approve(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('earningId') id: string, @ZBody(minutesSchema) b: { minutes: number }, @Ip() ip: string) { return this.fees.approve(a, e, id, b.minutes, ip); }
  @EventRoles('organizer') @Post('earnings/:earningId/payment') @HttpCode(204)
  payment(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('earningId') id: string, @ZBody(paymentSchema) b: z.infer<typeof paymentSchema>, @Ip() ip: string) { return this.fees.setPayment(a, e, id, b, ip); }
  @EventRoles('organizer') @Post('earnings/:earningId/adjust') @HttpCode(204)
  adjust(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('earningId') id: string, @ZBody(adjustmentSchema) b: z.infer<typeof adjustmentSchema>, @Ip() ip: string) { return this.fees.adjust(a, e, id, b, ip); }
}
