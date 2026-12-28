import { Controller, Get, HttpCode, Ip, Param, Post, Put, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type CertificateKind, CERTIFICATE_KINDS, type CertificateTemplateInput, certificateTemplateSchema, issueOneSchema, issueSchema, reasonSchema } from '@gj/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { type Auth, EventRoles, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { sendFile } from '../common/csv';
import { IdParam, ZBody, ZodPipe } from '../common/zod';
import { CertificatesService } from './certificates.service';

const Kind = () => Param('kind', new ZodPipe(z.enum(Object.keys(CERTIFICATE_KINDS) as [CertificateKind])));
const Organizer = () => EventRoles('organizer');

@Controller()
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}
  @Public() @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('public/certificates/:serial')
  verify(@Param('serial', new ZodPipe(z.string().max(60))) serial: string) { return this.certificates.verify(serial); }
  @SignedIn() @Get('my-certificates')
  mine(@CurrentAuth() a: Auth) { return this.certificates.mine(a); }
  @SignedIn() @Get('my-certificates/:certificateId/pdf')
  async myPdf(@CurrentAuth() a: Auth, @IdParam('certificateId') id: string, @Res() res: Response) { const f = await this.certificates.pdf(id, { userId: a.userId }); sendFile(res, `${f.name}.pdf`, 'application/pdf', f.data); }

  @Organizer() @Get('events/:eventId/certificates')
  list(@IdParam('eventId') e: string) { return this.certificates.admin(e); }
  @Organizer() @Post('events/:eventId/certificates')
  issue(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(issueSchema) b: { kind: CertificateKind }, @Ip() ip: string) { return this.certificates.issueAll(a.userId, e, b.kind, ip); }
  @Organizer() @Post('events/:eventId/certificates/one') @HttpCode(204)
  issueOne(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(issueOneSchema) b: z.infer<typeof issueOneSchema>, @Ip() ip: string) { return this.certificates.issueOne(a, e, b, ip); }
  @Organizer() @Post('events/:eventId/certificates/:certificateId/revoke') @HttpCode(204)
  revoke(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('certificateId') id: string, @ZBody(reasonSchema) b: { reason: string }, @Ip() ip: string) { return this.certificates.revoke(a, e, id, b.reason, ip); }
  @Organizer() @Get('events/:eventId/certificates/:certificateId/pdf')
  async pdf(@IdParam('eventId') e: string, @IdParam('certificateId') id: string, @Res() res: Response) { const f = await this.certificates.pdf(id, { eventId: e }); sendFile(res, `${f.name}.pdf`, 'application/pdf', f.data); }
  @Organizer() @Get('events/:eventId/certificate-templates')
  templates(@IdParam('eventId') e: string) { return this.certificates.templates(e); }
  @Organizer() @Put('events/:eventId/certificate-templates/:kind') @HttpCode(204)
  saveTemplate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Kind() kind: CertificateKind, @ZBody(certificateTemplateSchema) b: CertificateTemplateInput, @Ip() ip: string) { return this.certificates.saveTemplate(a, e, kind, b, ip); }
  @Organizer() @Get('events/:eventId/certificate-templates/:kind/preview')
  async preview(@IdParam('eventId') e: string, @Kind() kind: CertificateKind, @Res() res: Response) { sendFile(res, 'ornek-belge.pdf', 'application/pdf', await this.certificates.preview(e, kind)); }
}
