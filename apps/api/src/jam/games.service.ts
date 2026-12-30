import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { GameInfo, gameSchema, PublicGame, PublicGameDetail, Submission, submissionSchema, TeamSpace } from '@gj/shared';
import type { Response } from 'express';
import type { Selectable } from 'kysely';
import type { z } from 'zod';
import { type Auth, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { IntervalWorker } from '../common/interval.worker';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import type { Games } from '../db/types';
import { slugify } from '../events/slug';
import { FilesService, type Upload } from '../files/files.service';
import { isOrganizer, lockActiveEvent } from '../training/access';
import { deadlineOf, fileUrl, findTeam, lockTeamAsMember, requireOpenWindow } from './access';
import { extractHtml5, Html5Error, playUrl } from './html5';
import { JamService } from './jam.service';
import { TeamsService, teamSummaries } from './teams.service';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);
const MAX_VERSIONS = 30;

export async function gameInfos(db: Queryable, games: Selectable<Games>[]): Promise<GameInfo[]> {
  const shots = games.length ? await db.selectFrom('game_screenshots').selectAll().where('game_id', 'in', games.map((g) => g.id)).orderBy('sort_order').execute() : [];
  return games.map((g) => ({ id: g.id, name: g.name, description: g.description, genre: g.genre, engine: g.engine, technologies: g.technologies, instructions: g.instructions, videoUrl: g.video_url, coverUrl: fileUrl(g.cover_file_id), screenshots: shots.filter((s) => s.game_id === g.id).map((s) => ({ id: s.file_id, url: fileUrl(s.file_id)! })), published: !!g.published_at }));
}
type StoredSubmission = Submission & { gameId: string; fileId: string | null };
export async function submissionsOf(db: Queryable, gameIds: string[]): Promise<StoredSubmission[]> {
  if (!gameIds.length) return [];
  const rows = await db.selectFrom('game_submissions as s').innerJoin('users as u', 'u.id', 's.submitted_by').leftJoin('files as f', 'f.id', 's.build_file_id').selectAll('s').select(['u.full_name', 'f.original_name', 'f.size_bytes']).where('s.game_id', 'in', gameIds).orderBy('s.version_no', 'desc').execute();
  return rows.map((s) => ({ id: s.id, gameId: s.game_id, fileId: s.build_file_id, versionNo: s.version_no, notes: s.notes, sourceUrl: s.source_url, downloadUrl: s.download_url, fileName: s.original_name, sizeBytes: s.size_bytes === null ? null : Number(s.size_bytes), html5: s.html5_status, html5Error: s.html5_error, isFinal: s.is_final, author: s.full_name, submittedAt: s.submitted_at.toISOString() }));
}
/** Jüriye giden sürüm: takımın kesinleştirdiği, seçmediyse son teslim. */
export const presented = <T extends Submission>(list: T[]): T | undefined => list.find((s) => s.isFinal) ?? list[0];

/** Her onaylı değerlendirmenin 0-100 arası ağırlıklı toplamı. */
export async function evaluationTotals(db: Queryable, by: { gameId?: string; eventId?: string }) {
  const rows = await db.selectFrom('jury_evaluations as v').innerJoin('jury_scores as s', 's.evaluation_id', 'v.id').innerJoin('evaluation_criteria as c', 'c.id', 's.criterion_id').select(['v.id', 'v.game_id', 's.criterion_id', 's.score', 'c.min_score', 'c.max_score', 'c.weight']).where('v.status', '=', 'submitted')
    .$if(!!by.gameId, (q) => q.where('v.game_id', '=', by.gameId!)).$if(!!by.eventId, (q) => q.where('v.event_id', '=', by.eventId!)).execute();
  const out = new Map<string, { evaluationId: string; gameId: string; total: number; parts: Record<string, number> }>();
  for (const r of rows) {
    const e = out.get(r.id) ?? { evaluationId: r.id, gameId: r.game_id, total: 0, parts: {} };
    const share = (Number(r.score) - Number(r.min_score)) / (Number(r.max_score) - Number(r.min_score));
    e.parts[r.criterion_id] = share;
    e.total += share * Number(r.weight);
    out.set(r.id, e);
  }
  return [...out.values()];
}
const announced = (e: { results_at: Date | null; results_finalized_at: Date | null }) => !!e.results_finalized_at && !!e.results_at && e.results_at.getTime() <= Date.now();

@Injectable()
export class GamesService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) private readonly config: Config, private readonly files: FilesService, private readonly jam: JamService, private readonly teams: TeamsService) {}

  async space(auth: Auth, eventId: string, teamId: string): Promise<TeamSpace> {
    const { team, isMember, manages } = await this.jam.canSee(auth, eventId, teamId);
    const game = await this.db.selectFrom('games').selectAll().where('team_id', '=', teamId).executeTakeFirst();
    const [summaries, tasks, devlogs, support, creative, infos, subs, deadline, e, place, gear] = await Promise.all([
      teamSummaries(this.db, eventId),
      this.db.selectFrom('team_tasks as t').leftJoin('users as u', 'u.id', 't.assignee_id').select(['t.id', 't.title', 't.description', 't.assignee_id as assigneeId', 'u.full_name as assignee', 't.status']).where('t.team_id', '=', teamId).orderBy('t.created_at').execute(),
      this.db.selectFrom('devlogs as d').innerJoin('users as u', 'u.id', 'd.author_id').select(['d.id', 'd.title', 'd.body', 'd.author_id', 'd.created_at', 'u.full_name']).where('d.team_id', '=', teamId).orderBy('d.created_at', 'desc').limit(200).execute(),
      this.jam.support(this.db, eventId, teamId),
      // Yaratıcı girdiler yalnızca takımın kendi üyelerine gösterilir.
      isMember ? this.teams.teamCreative(eventId, teamId) : [],
      gameInfos(this.db, game ? [game] : []), submissionsOf(this.db, game ? [game.id] : []), deadlineOf(this.db, teamId),
      this.db.selectFrom('events').select(['jam_starts_at', 'status', 'results_at', 'results_finalized_at']).where('id', '=', eventId).executeTakeFirstOrThrow(),
      this.db.selectFrom('workspaces').select('name').where('team_id', '=', teamId).executeTakeFirst(),
      this.db.selectFrom('equipment_allocations as a').innerJoin('equipment as q', 'q.id', 'a.equipment_id').select(['q.name', 'q.serial_no']).where('a.team_id', '=', teamId).where('a.returned_at', 'is', null).orderBy('q.name').execute(),
    ]);
    const now = Date.now();
    return {
      workspace: place?.name ?? null, equipment: gear.map((g) => g.name + (g.serial_no ? ` (${g.serial_no})` : '')),
      ...summaries.find((t) => t.id === teamId)!, eventId, serverNow: new Date(now).toISOString(), isMember, manages, repoUrl: team.repo_url, creative, tasks, support,
      devlogs: devlogs.map((d) => ({ id: d.id, title: d.title, body: d.body, author: d.full_name, mine: d.author_id === auth.userId, createdAt: d.created_at.toISOString() })),
      game: infos[0] ?? null, submissions: subs.map(({ gameId: _g, fileId: _f, ...s }) => s), deadline: deadline?.toISOString() ?? null,
      open: e.status === 'published' && !!e.jam_starts_at && !!deadline && e.jam_starts_at.getTime() <= now && now < deadline.getTime(),
      feedback: announced(e) && game && (isMember || manages) ? await this.feedback(game.id) : [],
    };
  }
  /** Sonuçlar açıklandıktan sonra, jüri adı olmadan. */
  private async feedback(gameId: string) {
    const [rows, totals] = await Promise.all([this.db.selectFrom('jury_evaluations').select(['id', 'feedback']).where('game_id', '=', gameId).where('status', '=', 'submitted').orderBy('id').execute(), evaluationTotals(this.db, { gameId })]);
    return rows.map((r) => ({ text: r.feedback, score: Math.round((totals.find((t) => t.evaluationId === r.id)?.total ?? 0) * 10) / 10 }));
  }

  /** Etkinlik kilidi paylaşımlıdır: son dakikada bir takımın büyük dosyası diğer takımları bekletmez. Aynı takımın işlemlerini gameOf içindeki oyun kilidi sıraya sokar. */
  private inWindow<T>(auth: Auth, eventId: string, teamId: string, fn: (trx: Trx) => Promise<T>, shared = true) {
    return this.db.transaction().execute(async (trx) => { const { event } = await lockTeamAsMember(trx, auth, eventId, teamId, shared); await requireOpenWindow(trx, event, teamId); return fn(trx); });
  }
  private async gameOf(trx: Trx, teamId: string) {
    const g = await trx.selectFrom('games').selectAll().where('team_id', '=', teamId).forUpdate().executeTakeFirst();
    if (!g) throw conflict('no_game', 'Önce oyun bilgilerini kaydet.');
    return g;
  }

  async saveGame(auth: Auth, eventId: string, teamId: string, v: z.infer<typeof gameSchema>, ip: string) {
    await this.inWindow(auth, eventId, teamId, async (trx) => {
      const row = { name: v.name, description: v.description, genre: v.genre, engine: v.engine, technologies: v.technologies, instructions: v.instructions, video_url: v.videoUrl, updated_at: new Date() };
      const old = await trx.selectFrom('games').select('id').where('team_id', '=', teamId).executeTakeFirst();
      if (old) await trx.updateTable('games').set(row).where('id', '=', old.id).execute();
      else {
        const base = slugify(v.name);
        const taken = new Set((await trx.selectFrom('games').select('slug').where('event_id', '=', eventId).execute()).map((g) => g.slug));
        let slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
        await trx.insertInto('games').values({ ...row, event_id: eventId, team_id: teamId, slug }).execute();
      }
      await audit(trx, { actorId: auth.userId, action: 'game.saved', eventId, entityType: 'team', entityId: teamId, detail: { name: v.name }, ip });
    }, false); // Yeni oyunun adresi etkinlikte tekil olmalı; kayıtlar sıraya girer.
  }
  async setCover(auth: Auth, eventId: string, teamId: string, file: Upload) {
    const up = await this.files.encodeImage(file, 1600);
    const old = await this.inWindow(auth, eventId, teamId, async (trx) => {
      const g = await this.gameOf(trx, teamId);
      await this.files.storeImage(trx, up, { ownerId: auth.userId, eventId, purpose: 'game_cover', width: 1600 }, (id) => trx.updateTable('games').set({ cover_file_id: id }).where('id', '=', g.id).execute());
      if (g.cover_file_id) await this.files.markDeleted(trx, g.cover_file_id);
      return g.cover_file_id;
    });
    if (old) await this.files.purge(old);
  }
  async addScreenshot(auth: Auth, eventId: string, teamId: string, file: Upload) {
    const up = await this.files.encodeImage(file, 1600);
    await this.inWindow(auth, eventId, teamId, async (trx) => {
      const g = await this.gameOf(trx, teamId);
      const n = Number((await trx.selectFrom('game_screenshots').select((eb) => eb.fn.countAll<string>().as('n')).where('game_id', '=', g.id).executeTakeFirstOrThrow()).n);
      if (n >= 8) throw conflict('too_many', 'En fazla 8 ekran görüntüsü eklenebilir.');
      await this.files.storeImage(trx, up, { ownerId: auth.userId, eventId, purpose: 'game_screenshot', width: 1600 }, (id) => trx.insertInto('game_screenshots').values({ game_id: g.id, file_id: id, sort_order: n }).execute());
    });
  }
  async removeScreenshot(auth: Auth, eventId: string, teamId: string, fileId: string) {
    await this.inWindow(auth, eventId, teamId, async (trx) => {
      const g = await this.gameOf(trx, teamId);
      const r = await trx.deleteFrom('game_screenshots').where('game_id', '=', g.id).where('file_id', '=', fileId).executeTakeFirst();
      if (!r.numDeletedRows) throw notFound('Görsel bulunamadı.');
      await this.files.markDeleted(trx, fileId);
    });
    await this.files.purge(fileId);
  }

  /** Sürüm numarası oyun satırı kilitliyken verilir; eş zamanlı iki teslim aynı numarayı alamaz. Eski sürümler silinmez. */
  async submit(auth: Auth, eventId: string, teamId: string, v: z.infer<typeof submissionSchema>, file: Upload | undefined, ip: string) {
    if (!file && !v.downloadUrl && !v.sourceUrl) throw invalid({ file: 'Oyun dosyası, indirme bağlantısı veya kaynak kodu bağlantısı ekle' });
    if (v.html5 && !file) throw invalid({ file: 'Tarayıcıda oynanacak oyun için ZIP yükle' });
    await this.inWindow(auth, eventId, teamId, async (trx) => {
      const g = await this.gameOf(trx, teamId);
      const last = await trx.selectFrom('game_submissions').select((eb) => eb.fn.max('version_no').as('n')).where('game_id', '=', g.id).executeTakeFirst();
      const version = (last?.n ?? 0) + 1;
      if (version > MAX_VERSIONS) throw conflict('too_many', `Bir oyun için en fazla ${MAX_VERSIONS} sürüm teslim edilebilir.`);
      const insert = async (fileId: string | null) => {
        const { id } = await trx.insertInto('game_submissions').values({ game_id: g.id, version_no: version, notes: v.notes, source_url: v.sourceUrl, download_url: v.downloadUrl, build_file_id: fileId, html5_status: v.html5 ? 'pending' : 'none', submitted_by: auth.userId }).returning('id').executeTakeFirstOrThrow();
        await audit(trx, { actorId: auth.userId, action: 'game.submitted', eventId, entityType: 'team', entityId: teamId, detail: { submission: id, version }, ip });
      };
      if (file) await this.files.storeBuild(trx, file, v.html5, { ownerId: auth.userId, eventId }, insert); else await insert(null);
    });
  }
  async finalize(auth: Auth, eventId: string, teamId: string, submissionId: string, ip: string) {
    await this.inWindow(auth, eventId, teamId, async (trx) => {
      const g = await this.gameOf(trx, teamId);
      const s = await trx.selectFrom('game_submissions').select(['id', 'version_no']).where('id', '=', submissionId).where('game_id', '=', g.id).executeTakeFirst();
      if (!s) throw notFound('Sürüm bulunamadı.');
      await trx.updateTable('game_submissions').set({ is_final: false }).where('game_id', '=', g.id).where('is_final', '=', true).execute();
      await trx.updateTable('game_submissions').set({ is_final: true }).where('id', '=', s.id).execute();
      await audit(trx, { actorId: auth.userId, action: 'game.finalized', eventId, entityType: 'team', entityId: teamId, detail: { version: s.version_no }, ip });
    });
  }

  async publish(auth: Auth, eventId: string, gameId: string, published: boolean, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const g = await trx.selectFrom('games').selectAll().where('id', '=', gameId).where('event_id', '=', eventId).forUpdate().executeTakeFirst();
      if (!g) throw notFound('Oyun bulunamadı.');
      if (published) {
        if (((await deadlineOf(trx, g.team_id))?.getTime() ?? Infinity) > Date.now()) throw conflict('jam_running', 'Oyun, takımın teslim süresi bittikten sonra yayınlanabilir.');
        if (!(await trx.selectFrom('game_submissions').select('id').where('game_id', '=', gameId).limit(1).executeTakeFirst())) throw conflict('no_submission', 'Teslim edilmiş sürümü olmayan oyun yayınlanamaz.');
      }
      await trx.updateTable('games').set({ published_at: published ? (g.published_at ?? new Date()) : null, published_by: published ? auth.userId : null }).where('id', '=', gameId).execute();
      await audit(trx, { actorId: auth.userId, action: published ? 'game.published' : 'game.unpublished', eventId, entityType: 'game', entityId: gameId, ip });
    });
  }

  /** Yayınlanmamış sürüme takım, organizatör ve (süre bitince, yalnızca sunulan sürüme) jüri ulaşır. */
  private async privateSubmission(auth: Auth, eventId: string, submissionId: string) {
    const s = await this.db.selectFrom('game_submissions as s').innerJoin('games as g', 'g.id', 's.game_id').select(['s.id', 's.game_id', 's.build_file_id', 's.html5_status', 'g.team_id']).where('s.id', '=', submissionId).where('g.event_id', '=', eventId).executeTakeFirst();
    if (!s) throw notFound('Sürüm bulunamadı.');
    if (isOrganizer(auth, eventId) || (await findTeam(this.db, auth, eventId, s.team_id)).isMember) return s;
    if (rolesIn(auth, eventId).includes('jury') && ((await deadlineOf(this.db, s.team_id))?.getTime() ?? Infinity) <= Date.now() && presented(await submissionsOf(this.db, [s.game_id]))?.id === s.id) return s;
    throw forbidden('Bu sürüme erişimin yok.');
  }
  async downloadPrivate(auth: Auth, eventId: string, submissionId: string, res: Response) {
    const s = await this.privateSubmission(auth, eventId, submissionId);
    if (!s.build_file_id) throw notFound('Bu sürümde dosya yok.');
    return this.files.sendPrivate(s.build_file_id, res);
  }
  async playPrivate(auth: Auth, eventId: string, submissionId: string) {
    const s = await this.privateSubmission(auth, eventId, submissionId);
    if (s.html5_status !== 'ready') throw conflict('not_ready', 'Bu sürüm tarayıcıda oynanmaya hazır değil.');
    return this.play(s.id, s.build_file_id);
  }
  /** Açılmış oyun klasörü disk sıfırlandığı için yoksa ZIP yeniden açılır. */
  private async play(id: string, fileId: string | null) {
    const target = join(this.files.root, 'games', id);
    if (!existsSync(join(target, 'index.html')) && fileId) {
      const f = await this.db.selectFrom('files').select('storage_key').where('id', '=', fileId).executeTakeFirstOrThrow();
      await extractHtml5(await this.files.local(f.storage_key), target);
    }
    return { url: playUrl(this.config, id) };
  }

  // ---- Herkese açık sayfalar ----
  private publicGames(slug: string) {
    return this.db.selectFrom('games as g').innerJoin('events as e', 'e.id', 'g.event_id').innerJoin('teams as t', 't.id', 'g.team_id').where('e.slug', '=', slug).where('e.status', '<>', 'draft').where('g.published_at', 'is not', null);
  }
  async listPublic(slug: string): Promise<PublicGame[]> {
    const rows = await this.publicGames(slug).selectAll('g').select(['t.name as team', 't.logo_file_id']).orderBy('g.name').execute();
    const infos = await gameInfos(this.db, rows);
    return rows.map((r, i) => ({ ...infos[i], slug: r.slug, team: r.team, teamLogoUrl: fileUrl(r.logo_file_id) }));
  }
  async getPublic(slug: string, gameSlug: string): Promise<PublicGameDetail> {
    const g = await this.publicGames(slug).where('g.slug', '=', gameSlug).selectAll('g').select(['t.name as team', 't.logo_file_id', 'e.name as event_name', 'e.slug as event_slug', 'e.results_at', 'e.results_finalized_at']).executeTakeFirst();
    if (!g) throw notFound('Oyun bulunamadı.');
    const [[info], subs, members, awards] = await Promise.all([
      gameInfos(this.db, [g]), submissionsOf(this.db, [g.id]),
      this.db.selectFrom('team_members as m').innerJoin('users as u', 'u.id', 'm.user_id').select(['u.full_name as fullName', 'm.duty', 'm.category']).where('m.team_id', '=', g.team_id).where('m.left_at', 'is', null).orderBy('u.full_name').execute(),
      announced(g) ? this.db.selectFrom('awards').select('name').where('winner_game_id', '=', g.id).orderBy('sort_order').execute() : [],
    ]);
    const s = presented(subs);
    return { ...info, slug: g.slug, team: g.team, teamLogoUrl: fileUrl(g.logo_file_id), eventName: g.event_name, eventSlug: g.event_slug, members, awards: awards.map((a) => a.name), playable: s?.html5 === 'ready', download: s ? { fileUrl: s.fileId ? `/api/public/games/${g.id}/file` : null, link: s.downloadUrl, sourceUrl: s.sourceUrl, version: s.versionNo } : null };
  }
  private async publicSubmission(gameId: string) {
    const g = await this.db.selectFrom('games as g').innerJoin('events as e', 'e.id', 'g.event_id').select('g.id').where('g.id', '=', gameId).where('g.published_at', 'is not', null).where('e.status', '<>', 'draft').executeTakeFirst();
    const s = g && presented(await submissionsOf(this.db, [g.id]));
    if (!s) throw notFound('Oyun bulunamadı.');
    return s;
  }
  async downloadPublic(gameId: string, res: Response) {
    const s = await this.publicSubmission(gameId);
    if (!s.fileId) throw notFound('Bu oyunun dosyası yok.');
    return this.files.sendPrivate(s.fileId, res);
  }
  async playPublic(gameId: string) {
    const s = await this.publicSubmission(gameId);
    if (s.html5 !== 'ready') throw notFound('Bu oyun tarayıcıda oynanamıyor.');
    return this.play(s.id, s.fileId);
  }
}

/** Yüklenen HTML5 oyunlarını istek dışında açar; yükleyen kişi beklemez. */
@Injectable()
export class Html5Worker extends IntervalWorker {
  protected override readonly everyMs = 3000;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config, private readonly files: FilesService) { super(); }
  async tick() {
    const rows = await this.db.selectFrom('game_submissions as s').innerJoin('files as f', 'f.id', 's.build_file_id').select(['s.id', 'f.storage_key']).where('s.html5_status', '=', 'pending').orderBy('s.submitted_at').limit(3).execute();
    for (const r of rows) {
      const target = join(this.files.root, 'games', r.id);
      let error: string | null = null;
      try { await extractHtml5(await this.files.local(r.storage_key), target); }
      catch (e) { error = e instanceof Html5Error ? e.message : 'Oyun açılamadı'; if (!(e instanceof Html5Error)) this.log.error(`HTML5 ${r.id}: ${(e as Error).message}`); await rm(target, { recursive: true, force: true }); }
      await this.db.updateTable('game_submissions').set({ html5_status: error ? 'failed' : 'ready', html5_error: error }).where('id', '=', r.id).execute();
    }
    return rows.length;
  }
}
