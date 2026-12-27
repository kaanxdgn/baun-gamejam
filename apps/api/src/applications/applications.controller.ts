import { Body, Controller, Delete, Get, HttpCode, Ip, Post, Put, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { type ApplicationInput, applicationQuery, applicationSchema, decisionSchema, invitationResponseSchema, reviewSchema, selectionApplySchema, TRANSCRIPT_MAX_BYTES, verifySchema } from '@gj/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { type Auth, EventRoles, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { IdParam, ZBody, ZodPipe, ZQuery } from '../common/zod';
import type { Upload } from '../files/files.service';
import { ApplicantService } from './applicant.service';
import { ReviewService } from './review.service';

const Transcript = () => UseInterceptors(FileInterceptor('transcript', { limits: { fileSize: TRANSCRIPT_MAX_BYTES, files: 1, fields: 2, fieldSize: 100_000 } }));
/** Çok parçalı istekte form verisi "data" alanında JSON olarak gelir. */
const FormData = () => Body(new ZodPipe(z.preprocess((b) => { try { return JSON.parse((b as { data: string }).data); } catch { return {}; } }, applicationSchema)));

@Controller()
export class ApplicantController {
  constructor(private readonly mine: ApplicantService) {}
  @SignedIn() @Get('my-applications')
  list(@CurrentAuth() a: Auth) { return this.mine.list(a); }
  @SignedIn() @Get('events/:eventId/application-form')
  form(@CurrentAuth() a: Auth, @IdParam('eventId') id: string) { return this.mine.form(a, id); }
  @SignedIn() @Post('events/:eventId/my-application') @HttpCode(204) @Transcript()
  submit(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @FormData() body: ApplicationInput, @UploadedFile() file: Upload | undefined, @Ip() ip: string) { return this.mine.submit(a, id, body, file, ip); }
  @SignedIn() @Put('events/:eventId/my-application') @HttpCode(204) @Transcript()
  update(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @FormData() body: ApplicationInput, @UploadedFile() file: Upload | undefined, @Ip() ip: string) { return this.mine.update(a, id, body, file, ip); }
  @SignedIn() @Delete('events/:eventId/my-application') @HttpCode(204)
  withdraw(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @Ip() ip: string) { return this.mine.withdraw(a, id, ip); }
  @SignedIn() @Get('events/:eventId/my-application/transcript')
  transcript(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @Res() res: Response) { return this.mine.transcript(a, id, res); }
  @SignedIn() @Post('events/:eventId/my-invitation') @HttpCode(204)
  respond(@CurrentAuth() a: Auth, @IdParam('eventId') id: string, @ZBody(invitationResponseSchema) b: { accept: boolean }, @Ip() ip: string) { return this.mine.respond(a, id, b.accept, ip); }
}

@Controller('events/:eventId')
export class ReviewController {
  constructor(private readonly reviews: ReviewService) {}
  @EventRoles('organizer') @Get('applications')
  list(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZQuery(applicationQuery) q: z.infer<typeof applicationQuery>) { return this.reviews.list(a, e, q); }
  @EventRoles('organizer') @Get('applications-export')
  async export(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZQuery(applicationQuery) q: z.infer<typeof applicationQuery>, @Ip() ip: string, @Res() res: Response) {
    const csv = await this.reviews.exportCsv(a, e, q, ip);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="basvurular.csv"');
    res.send(csv);
  }
  @EventRoles('organizer') @Get('applications/:applicationId')
  detail(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('applicationId') id: string) { return this.reviews.detail(a, e, id); }
  @EventRoles('organizer') @Get('applications/:applicationId/transcript')
  transcript(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('applicationId') id: string, @Ip() ip: string, @Res() res: Response) { return this.reviews.transcript(a, e, id, res, ip); }
  @EventRoles('organizer') @Get('applications/:applicationId/github')
  github(@IdParam('eventId') e: string, @IdParam('applicationId') id: string) { return this.reviews.github(e, id); }
  @EventRoles('organizer') @Put('applications/:applicationId/review') @HttpCode(204)
  review(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('applicationId') id: string, @ZBody(reviewSchema) b: z.infer<typeof reviewSchema>, @Ip() ip: string) { return this.reviews.review(a, e, id, b, ip); }
  @EventRoles('organizer') @Put('applications/:applicationId/verification') @HttpCode(204)
  verify(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('applicationId') id: string, @ZBody(verifySchema) b: { verified: boolean }, @Ip() ip: string) { return this.reviews.verify(a, e, id, b.verified, ip); }
  @EventRoles('organizer') @Post('applications/:applicationId/decision') @HttpCode(204)
  decision(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('applicationId') id: string, @ZBody(decisionSchema) b: z.infer<typeof decisionSchema>, @Ip() ip: string) { return this.reviews.manualDecision(a, e, id, b, ip); }
  @EventRoles('organizer') @Get('selection')
  preview(@IdParam('eventId') e: string) { return this.reviews.preview(e); }
  @EventRoles('organizer') @Post('selection')
  apply(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(selectionApplySchema) b: { token: string }, @Ip() ip: string) { return this.reviews.apply(a, e, b.token, ip); }
}
