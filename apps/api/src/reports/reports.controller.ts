import { Controller, Get, Param, Res } from '@nestjs/common';
import { EXPORT_FORMATS, type ExportFormat, REPORT_GROUPS, type ReportGroup, type ReportQuery, reportQuery } from '@gj/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { type Auth, EventRoles, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { sendFile } from '../common/csv';
import { IdParam, ZodPipe, ZQuery } from '../common/zod';
import { ReportsService } from './reports.service';

const Group = () => Param('group', new ZodPipe(z.enum(Object.keys(REPORT_GROUPS) as [ReportGroup])));
const Format = () => Param('format', new ZodPipe(z.enum(EXPORT_FORMATS)));

@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @EventRoles('organizer') @Get('events/:eventId/report-faculties')
  faculties(@IdParam('eventId') e: string) { return this.reports.faculties(e); }
  @EventRoles('organizer') @Get('events/:eventId/reports/:group')
  report(@IdParam('eventId') e: string, @Group() g: ReportGroup, @ZQuery(reportQuery) q: ReportQuery) { return this.reports.group(e, g, q); }
  @EventRoles('organizer') @Get('events/:eventId/reports/:group/:format')
  async download(@IdParam('eventId') e: string, @Group() g: ReportGroup, @Format() f: ExportFormat, @ZQuery(reportQuery) q: ReportQuery, @Res() res: Response) {
    const { title, file } = await this.reports.title(e, g);
    const out = await this.reports.export(await this.reports.group(e, g, q), title, f);
    sendFile(res, `${file}.${f}`, out.type, out.data);
  }
  @SignedIn() @Get('reports/years')
  years(@CurrentAuth() a: Auth) { return this.reports.years(a); }
  @SignedIn() @Get('reports/years/:format')
  async downloadYears(@CurrentAuth() a: Auth, @Format() f: ExportFormat, @Res() res: Response) {
    const out = await this.reports.export(await this.reports.years(a), 'Yıllara göre karşılaştırma', f);
    sendFile(res, `yillar.${f}`, out.type, out.data);
  }
}
