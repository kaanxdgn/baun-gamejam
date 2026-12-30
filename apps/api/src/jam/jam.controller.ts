import { Controller, Delete, Get, HttpCode, Ip, Param, Patch, Post, Put, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { applyTeamsSchema, awardsSchema, calculateSchema, creativeSchema, devlogSchema, dutySchema, evaluationSchema, extensionSchema, GAME_MAX_BYTES, gameSchema, jamThemeSchema, moveMemberSchema, newTeamSchema, publishSchema, reasonSchema, submissionSchema, supportSchema, supportUpdateSchema, taskSchema, teamSchema, voteSchema } from '@gj/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { type AppRequest, type Auth, EventRoles, Public, SignedIn } from '../common/access';
import { CurrentAuth } from '../common/access.guard';
import { badRequest } from '../common/errors';
import { IdParam, ZBody, ZForm } from '../common/zod';
import type { Upload } from '../files/files.service';
import { GamesService } from './games.service';
import { JamService } from './jam.service';
import { JuryService } from './jury.service';
import { TeamsService } from './teams.service';

type In<T extends z.ZodType> = z.infer<T>;
const Members = () => EventRoles('organizer', 'instructor', 'assistant_instructor', 'jury', 'participant');
const Staff = () => EventRoles('organizer', 'instructor', 'assistant_instructor');
const TeamViewers = () => EventRoles('organizer', 'instructor', 'assistant_instructor', 'participant');
const BuildViewers = () => EventRoles('organizer', 'participant', 'jury');
const Participant = () => EventRoles('participant');
const Organizer = () => EventRoles('organizer');
const Image = () => UseInterceptors(FileInterceptor('image', { limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 2, fieldSize: 100_000 } }));
const needImage = (f?: Upload) => { if (!f) throw badRequest('validation', 'Bir görsel seç.', { image: 'Bir görsel seç' }); return f; };

@Controller('events/:eventId')
export class TeamsController {
  constructor(private readonly teams: TeamsService, private readonly jam: JamService) {}
  @Participant() @Get('my-creative')
  myCreative(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.teams.myCreative(a, e); }
  @Participant() @Put('my-creative') @HttpCode(204)
  saveCreative(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(creativeSchema) b: In<typeof creativeSchema>, @Ip() ip: string) { return this.teams.saveCreative(a, e, b, ip); }
  @Organizer() @Get('creative-progress')
  creativeProgress(@IdParam('eventId') e: string) { return this.teams.creativeProgress(e); }
  @Participant() @Post('leave') @HttpCode(204)
  leave(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(reasonSchema) b: { reason: string }, @Ip() ip: string) { return this.teams.leave(a, e, a.userId, b.reason, ip); }
  @Organizer() @Post('participants/:userId/remove') @HttpCode(204)
  remove(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('userId') u: string, @ZBody(reasonSchema) b: { reason: string }, @Ip() ip: string) { return this.teams.leave(a, e, u, b.reason, ip); }

  @Members() @Get('teams')
  list(@IdParam('eventId') e: string) { return this.teams.list(e); }
  @Organizer() @Get('teams-admin')
  admin(@IdParam('eventId') e: string) { return this.teams.admin(e); }
  @Organizer() @Post('teams-generate')
  generate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Ip() ip: string) { return this.teams.generate(a, e, ip); }
  @Organizer() @Post('teams-apply') @HttpCode(204)
  apply(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(applyTeamsSchema) b: In<typeof applyTeamsSchema>, @Ip() ip: string) { return this.teams.apply(a, e, b.generationId, b.reason, ip); }
  @Organizer() @Post('teams-move') @HttpCode(204)
  move(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(moveMemberSchema) b: In<typeof moveMemberSchema>, @Ip() ip: string) { return this.teams.move(a, e, b.userId, b.teamId, b.reason, ip); }
  @Organizer() @Post('teams') @HttpCode(204)
  add(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(newTeamSchema) b: { name: string }, @Ip() ip: string) { return this.teams.addTeam(a, e, b.name, ip); }
  @Organizer() @Delete('teams/:teamId') @HttpCode(204)
  removeTeam(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @Ip() ip: string) { return this.teams.removeTeam(a, e, t, ip); }

  @Members() @Get('jam')
  info(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.jam.info(a, e); }
  @Organizer() @Put('jam-theme') @HttpCode(204)
  theme(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(jamThemeSchema) b: In<typeof jamThemeSchema>, @Ip() ip: string) { return this.jam.setTheme(a, e, b, ip); }
  @Organizer() @Post('extensions') @HttpCode(204)
  extend(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(extensionSchema) b: In<typeof extensionSchema>, @Ip() ip: string) { return this.jam.extend(a, e, b, ip); }
  @Organizer() @Get('jam-progress')
  progress(@IdParam('eventId') e: string) { return this.jam.progress(e); }
  @Staff() @Get('support')
  support(@IdParam('eventId') e: string) { return this.jam.listSupport(e); }
  @Staff() @Patch('support/:requestId') @HttpCode(204)
  updateSupport(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('requestId') r: string, @ZBody(supportUpdateSchema) b: In<typeof supportUpdateSchema>, @Ip() ip: string) { return this.jam.updateSupport(a, e, r, b, ip); }
}

/** Rol yalnızca ilk eşiktir; takım üyeliğini her işlemde servis denetler. */
@Controller('events/:eventId/teams/:teamId')
export class TeamSpaceController {
  constructor(private readonly jam: JamService, private readonly games: GamesService) {}
  @TeamViewers() @Get()
  space(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string) { return this.games.space(a, e, t); }
  @Participant() @Patch() @HttpCode(204)
  update(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZBody(teamSchema) b: In<typeof teamSchema>, @Ip() ip: string) { return this.jam.updateTeam(a, e, t, b, ip); }
  @Participant() @Post('logo') @HttpCode(204) @Image()
  logo(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @UploadedFile() f?: Upload) { return this.jam.setLogo(a, e, t, needImage(f)); }
  @Participant() @Put('members/:memberId') @HttpCode(204)
  duty(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('memberId') m: string, @ZBody(dutySchema) b: { duty: string | null }) { return this.jam.setDuty(a, e, t, m, b.duty); }
  @Participant() @Post('tasks') @HttpCode(204)
  addTask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZBody(taskSchema) b: In<typeof taskSchema>) { return this.jam.addTask(a, e, t, b); }
  @Participant() @Put('tasks/:taskId') @HttpCode(204)
  updateTask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('taskId') k: string, @ZBody(taskSchema) b: In<typeof taskSchema>) { return this.jam.updateTask(a, e, t, k, b); }
  @Participant() @Delete('tasks/:taskId') @HttpCode(204)
  removeTask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('taskId') k: string) { return this.jam.removeTask(a, e, t, k); }
  @Participant() @Post('devlogs') @HttpCode(204)
  addDevlog(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZBody(devlogSchema) b: In<typeof devlogSchema>) { return this.jam.addDevlog(a, e, t, b); }
  @Participant() @Delete('devlogs/:devlogId') @HttpCode(204)
  removeDevlog(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('devlogId') d: string) { return this.jam.removeDevlog(a, e, t, d); }
  @Participant() @Post('support') @HttpCode(204)
  ask(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZBody(supportSchema) b: In<typeof supportSchema>) { return this.jam.ask(a, e, t, b); }

  @Participant() @Put('game') @HttpCode(204)
  saveGame(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZBody(gameSchema) b: In<typeof gameSchema>, @Ip() ip: string) { return this.games.saveGame(a, e, t, b, ip); }
  @Participant() @Post('game/cover') @HttpCode(204) @Image()
  cover(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @UploadedFile() f?: Upload) { return this.games.setCover(a, e, t, needImage(f)); }
  @Participant() @Post('game/screenshots') @HttpCode(204) @Image()
  addShot(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @UploadedFile() f?: Upload) { return this.games.addScreenshot(a, e, t, needImage(f)); }
  @Participant() @Delete('game/screenshots/:fileId') @HttpCode(204)
  removeShot(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('fileId') f: string) { return this.games.removeScreenshot(a, e, t, f); }
  @Participant() @Post('submissions') @HttpCode(204) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: GAME_MAX_BYTES, files: 1, fields: 2, fieldSize: 50_000 } }))
  submit(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @ZForm(submissionSchema) b: In<typeof submissionSchema>, @UploadedFile() f: Upload | undefined, @Ip() ip: string) { return this.games.submit(a, e, t, b, f, ip); }
  @Participant() @Post('submissions/:submissionId/final') @HttpCode(204)
  finalize(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('teamId') t: string, @IdParam('submissionId') s: string, @Ip() ip: string) { return this.games.finalize(a, e, t, s, ip); }
}

@Controller()
export class GamesController {
  constructor(private readonly games: GamesService, private readonly jury: JuryService) {}
  @Organizer() @Put('events/:eventId/games/:gameId/published') @HttpCode(204)
  publish(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('gameId') g: string, @ZBody(publishSchema) b: { published: boolean }, @Ip() ip: string) { return this.games.publish(a, e, g, b.published, ip); }
  @BuildViewers() @Get('events/:eventId/submissions/:submissionId/file')
  file(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('submissionId') s: string, @Res() res: Response) { return this.games.downloadPrivate(a, e, s, res); }
  @BuildViewers() @Get('events/:eventId/submissions/:submissionId/play')
  play(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('submissionId') s: string) { return this.games.playPrivate(a, e, s); }

  @Public() @Get('public/events/:slug/games')
  listPublic(@Param('slug') slug: string) { return this.games.listPublic(slug); }
  @Public() @Get('public/events/:slug/games/:gameSlug')
  getPublic(@Param('slug') slug: string, @Param('gameSlug') g: string) { return this.games.getPublic(slug, g); }
  @Public() @Get('public/games/:gameId/file')
  downloadPublic(@IdParam('gameId') g: string, @Res() res: Response) { return this.games.downloadPublic(g, res); }
  @Public() @Get('public/games/:gameId/play')
  playPublic(@IdParam('gameId') g: string) { return this.games.playPublic(g); }
  @Public() @Get('public/events/:slug/results')
  results(@Param('slug') slug: string) { return this.jury.publicResults(slug); }
  @Public() @Get('public/events/:slug/vote')
  voteState(@Param('slug') slug: string, @Req() req: AppRequest) { return this.jury.voteState(req.auth, slug); }
  @SignedIn() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('events/:eventId/vote') @HttpCode(204)
  vote(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(voteSchema) b: { gameId: string }) { return this.jury.vote(a, e, b.gameId); }
}

@Controller('events/:eventId')
export class JuryController {
  constructor(private readonly jury: JuryService) {}
  @EventRoles('jury') @Get('jury/games')
  list(@CurrentAuth() a: Auth, @IdParam('eventId') e: string) { return this.jury.list(a, e); }
  @EventRoles('jury') @Get('jury/games/:gameId')
  detail(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('gameId') g: string) { return this.jury.detail(a, e, g); }
  @EventRoles('jury') @Put('jury/games/:gameId') @HttpCode(204)
  evaluate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @IdParam('gameId') g: string, @ZBody(evaluationSchema) b: In<typeof evaluationSchema>, @Ip() ip: string) { return this.jury.evaluate(a, e, g, b, ip); }
  @Organizer() @Get('jury-progress')
  progress(@IdParam('eventId') e: string) { return this.jury.progress(e); }
  @Organizer() @Get('results')
  admin(@IdParam('eventId') e: string) { return this.jury.admin(e); }
  @Organizer() @Put('awards') @HttpCode(204)
  awards(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(awardsSchema) b: In<typeof awardsSchema>, @Ip() ip: string) { return this.jury.saveAwards(a, e, b, ip); }
  @Organizer() @Post('results') @HttpCode(204)
  calculate(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @ZBody(calculateSchema) b: { allowMissing: boolean }, @Ip() ip: string) { return this.jury.calculate(a, e, b.allowMissing, ip); }
  @Organizer() @Post('results/finalize') @HttpCode(204)
  finalize(@CurrentAuth() a: Auth, @IdParam('eventId') e: string, @Ip() ip: string) { return this.jury.finalize(a, e, ip); }
}
