import 'reflect-metadata';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AdminController } from '../admin/admin.controller';
import { ApplicantController, ReviewController } from '../applications/applications.controller';
import { HealthController } from '../app';
import { AuthController } from '../auth/auth.controller';
import { CertificatesController } from '../certificates/certificates.controller';
import { ACCESS, type AccessRule } from '../common/access';
import { EventConfigController } from '../events/config.controller';
import { EventsController } from '../events/events.controller';
import { FinanceController } from '../finance/finance.controller';
import { FilesController } from '../files/files.controller';
import { GamesController, JuryController, TeamsController, TeamSpaceController } from '../jam/jam.controller';
import { MediaController } from '../media/media.controller';
import { NoticesController } from '../notices/notices.controller';
import { PrivacyController } from '../privacy/privacy.controller';
import { ReportsController } from '../reports/reports.controller';
import { AttendanceController, FeesController, TrainingController } from '../training/training.controller';

export const CONTROLLERS: Type[] = [HealthController, AuthController, AdminController, EventsController, EventConfigController, ApplicantController, ReviewController, FilesController, TrainingController, AttendanceController, FeesController, TeamsController, TeamSpaceController, GamesController, JuryController, NoticesController, MediaController, CertificatesController, FinanceController, ReportsController, PrivacyController];
export interface RouteInfo { method: string; path: string; rule: AccessRule | undefined; handler: string; controller: Type; name: string }

/** Yetki matrisi ve yetki testleri bu listeyi kullanır; belge koddan ayrı düşemez. */
export function listRoutes(): RouteInfo[] {
  return CONTROLLERS.flatMap((c) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, c) ?? '');
    return Object.getOwnPropertyNames(c.prototype).flatMap((name) => {
      const handler = c.prototype[name];
      const method = Reflect.getMetadata(METHOD_METADATA, handler);
      if (method === undefined) return [];
      const path = ['api', base, Reflect.getMetadata(PATH_METADATA, handler)].map((p) => String(p).replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
      return [{ method: RequestMethod[method], path: `/${path}`, rule: Reflect.getMetadata(ACCESS, handler) as AccessRule | undefined, handler: `${c.name.replace('Controller', '')}.${name}`, controller: c, name }];
    });
  });
}
