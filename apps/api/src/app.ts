import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { join, resolve } from 'node:path';
import { Controller, type DynamicModule, Get, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerModule } from '@nestjs/throttler';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { sql } from 'kysely';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { AuditService } from './admin/audit.service';
import { ApplicantService } from './applications/applicant.service';
import { ApplicantController, ReviewController } from './applications/applications.controller';
import { GithubService } from './applications/github.service';
import { InvitationWorker } from './applications/invitation.worker';
import { ReviewService } from './applications/review.service';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionService } from './auth/session.service';
import { type AppRequest, Public } from './common/access';
import { AccessGuard } from './common/access.guard';
import { PersonThrottlerGuard, throttlers } from './common/throttle.guard';
import { publicCache } from './common/public-cache';
import { ErrorFilter } from './common/error.filter';
import { API_ROOT, CONFIG, type Config } from './config';
import { CertificatesController } from './certificates/certificates.controller';
import { CertificatesService, CertificateWorker } from './certificates/certificates.service';
import { createDatabase, DATABASE, type Database } from './db/database';
import { EventConfigController } from './events/config.controller';
import { EventConfigService } from './events/config.service';
import { EventsController } from './events/events.controller';
import { EventsService } from './events/events.service';
import { FinanceController } from './finance/finance.controller';
import { FinanceService } from './finance/finance.service';
import { FilesController } from './files/files.controller';
import { FilesService } from './files/files.service';
import { GamesService, Html5Worker } from './jam/games.service';
import { PLAY_PREFIX, serveHtml5 } from './jam/html5';
import { GamesController, JuryController, TeamsController, TeamSpaceController } from './jam/jam.controller';
import { JamService } from './jam/jam.service';
import { JuryService } from './jam/jury.service';
import { TeamsService } from './jam/teams.service';
import { MailWorker } from './mail/mail.worker';
import { MediaController } from './media/media.controller';
import { MediaService } from './media/media.service';
import { NoticesController } from './notices/notices.controller';
import { NoticesService } from './notices/notices.service';
import { AnnouncementWorker, ReminderWorker } from './notices/notices.worker';
import { PrivacyController } from './privacy/privacy.controller';
import { PrivacyService, RetentionWorker } from './privacy/privacy.service';
import { ReportsController } from './reports/reports.controller';
import { ReportsService } from './reports/reports.service';
import { AttendanceService, AttendanceWorker } from './training/attendance.service';
import { FeesService } from './training/fees.service';
import { AttendanceController, FeesController, TrainingController } from './training/training.controller';
import { TrainingService } from './training/training.service';
import { createMailTransport, MAIL_TRANSPORT, type MailTransport } from './mail/transport';

@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  @Public() @Get()
  async check() { await sql`SELECT 1`.execute(this.db); return { status: 'ok' }; }
}

/** Yapılandırma, veritabanı ve e-posta aktarımı: bütün modüllerin ortak altyapısı. */
@Module({})
class CoreModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}
  async onApplicationShutdown() { await this.db.destroy(); }
  static with(config: Config, transport?: MailTransport): DynamicModule {
    const providers = [
      { provide: CONFIG, useValue: config },
      { provide: DATABASE, useFactory: () => createDatabase(config.DATABASE_URL) },
      { provide: MAIL_TRANSPORT, useValue: transport ?? createMailTransport(config) },
    ];
    return { module: CoreModule, global: true, providers, exports: providers };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService, SessionService], exports: [SessionService] })
class AuthModule {}
@Module({ imports: [AuthModule], controllers: [AdminController], providers: [AdminService, AuditService], exports: [AuditService, AdminService] })
class AdminModule {}
@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
class FilesModule {}
@Module({ imports: [AdminModule, FilesModule], controllers: [EventsController, EventConfigController], providers: [EventsService, EventConfigService] })
class EventsModule {}
@Module({ imports: [FilesModule], controllers: [ApplicantController, ReviewController], providers: [ApplicantService, ReviewService, GithubService, InvitationWorker] })
class ApplicationsModule {}
@Module({ imports: [FilesModule], controllers: [TrainingController, AttendanceController, FeesController], providers: [TrainingService, AttendanceService, AttendanceWorker, FeesService] })
class TrainingModule {}
@Module({ imports: [FilesModule], controllers: [TeamsController, TeamSpaceController, GamesController, JuryController], providers: [TeamsService, JamService, GamesService, JuryService, Html5Worker] })
class JamModule {}
@Module({ imports: [AuthModule, FilesModule], controllers: [PrivacyController], providers: [PrivacyService, RetentionWorker] })
class PrivacyModule {}
@Module({ controllers: [NoticesController], providers: [NoticesService, AnnouncementWorker, ReminderWorker] })
class NoticesModule {}
@Module({ imports: [FilesModule], controllers: [MediaController], providers: [MediaService] })
class MediaModule {}
@Module({ controllers: [CertificatesController], providers: [CertificatesService, CertificateWorker] })
class CertificatesModule {}
@Module({ imports: [FilesModule], controllers: [FinanceController], providers: [FinanceService], exports: [FinanceService] })
class FinanceModule {}
@Module({ imports: [FinanceModule], controllers: [ReportsController], providers: [ReportsService] })
class ReportsModule {}
@Module({ providers: [MailWorker] })
class MailModule {}

@Module({})
export class AppModule {
  static with(config: Config, transport?: MailTransport): DynamicModule {
    return {
      module: AppModule,
      imports: [CoreModule.with(config, transport), ThrottlerModule.forRoot(throttlers(config.RATE_LIMIT_PER_MINUTE)), AuthModule, AdminModule, EventsModule, ApplicationsModule, TrainingModule, JamModule, FilesModule, MailModule, NoticesModule, MediaModule, CertificatesModule, FinanceModule, ReportsModule, PrivacyModule],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: PersonThrottlerGuard },
        { provide: APP_GUARD, useClass: AccessGuard },
        { provide: APP_FILTER, useClass: ErrorFilter },
      ],
    };
  }
}

export async function createApp(config: Config, transport?: MailTransport): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.with(config, transport), { bodyParser: false, logger: config.NODE_ENV === 'test' ? ['error'] : undefined });
  const log = new Logger('HTTP');
  app.set('trust proxy', config.TRUST_PROXY);
  app.disable('x-powered-by');
  if (config.CLIENT_IP_HEADER) app.use((req: Request, _: Response, next: NextFunction) => {
    const ip = req.headers[config.CLIENT_IP_HEADER!];
    if (typeof ip === 'string' && isIP(ip)) Object.defineProperty(req, 'ip', { value: ip });
    next();
  });
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], mediaSrc: ["'self'", 'blob:'], fontSrc: ["'self'", 'data:'], connectSrc: ["'self'"],
      frameSrc: [`${config.GAMES_ORIGIN ?? new URL(config.APP_URL).origin}${PLAY_PREFIX}/`], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
    } },
    hsts: config.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  }));
  app.use((req: AppRequest, res: Response, next: NextFunction) => {
    req.id = randomUUID();
    res.setHeader('X-Request-Id', req.id);
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    const started = Date.now(), path = req.path.replace(/^\/oyna\/.*/, '/oyna/…');
    // Sorgu metni, gövde ve başlıklar yazılmaz; kişisel veri ve anahtar içerebilirler. Oyun adresindeki imza da gizlenir.
    if (config.NODE_ENV !== 'test') res.on('finish', () => log.log(`${req.id} ${req.method} ${path} ${res.statusCode} ${Date.now() - started}ms`));
    next();
  });
  // Kimlik yanıtları sıkıştırılmaz: gizli değer ile kullanıcı girdisinin aynı sıkıştırılmış yanıtta bulunması boyuttan sızıntıya yol açabilir (BREACH).
  app.use(compression({ filter: (req, res) => !req.originalUrl?.startsWith('/api/auth') && compression.filter(req, res) }));
  app.use(PLAY_PREFIX, serveHtml5(config, app.get(FilesService, { strict: false }).root));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(publicCache(config.NODE_ENV === 'test' ? 0 : config.PUBLIC_CACHE_SECONDS));
  app.setGlobalPrefix('api');

  // Üretimde arayüz de buradan sunulur: tek adres, dolayısıyla CORS gerekmez.
  const web = resolve(API_ROOT, '../web/dist');
  if (existsSync(web)) {
    app.use(express.static(web, { index: false, setHeaders: (res, path) => { if (path.startsWith(join(web, 'assets'))) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
    app.use((req: AppRequest, res: Response, next: NextFunction) => {
      if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api') || /\.\w+$/.test(req.path)) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(web, 'index.html'));
    });
  }
  app.enableShutdownHooks();
  return app;
}
