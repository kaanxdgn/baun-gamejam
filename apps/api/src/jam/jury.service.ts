import { Inject, Injectable } from '@nestjs/common';
import type { Award, AwardKind, awardsSchema, evaluationSchema, EventSettings, JuryGame, JuryGameDetail, JuryProgress, PublicResults, ResultsAdmin, VoteState } from '@gj/shared';
import { type Selectable, sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { AppError, badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import type { Events } from '../db/types';
import { readCriteria } from '../events/config.service';
import { lockActiveEvent } from '../training/access';
import { evaluationTotals, gameInfos, presented, submissionsOf } from './games.service';
import { rankGames, round } from './ranking';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);
const settingsOf = (e: Pick<Selectable<Events>, 'settings'>) => e.settings as unknown as EventSettings;

@Injectable()
export class JuryService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  /** Bütün takımların süresi bitmeden jüri hiçbir oyunu göremez; erken teslim eden avantaj veya dezavantaj yaşamaz. */
  private async juryWindow(db: Queryable, eventId: string) {
    const e = await db.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirst();
    if (!e) throw forbidden();
    // Takım başına ayrı sorgu yerine en geç son tarih tek sorguda bulunur.
    const { rows: [{ d }] } = await sql<{ d: Date | null }>`SELECT max(team_deadline(id)) AS d FROM teams WHERE event_id = ${eventId}`.execute(db);
    const last = Math.max(e.jam_ends_at?.getTime() ?? Infinity, d?.getTime() ?? 0);
    const started = last <= Date.now();
    return { started, open: started && e.status === 'published' && !e.results_finalized_at };
  }
  /** Değerlendirilecek oyunlar: en az bir sürüm teslim etmiş olanlar. */
  private entries(db: Queryable, eventId: string) {
    return db.selectFrom('games as g').innerJoin('teams as t', 't.id', 'g.team_id').selectAll('g').select(['t.name as team', 't.repo_url']).where('g.event_id', '=', eventId).where((eb) => eb.exists(eb.selectFrom('game_submissions as s').select('s.id').whereRef('s.game_id', '=', 'g.id'))).orderBy('g.name').execute();
  }
  async list(auth: Auth, eventId: string): Promise<{ started: boolean; games: JuryGame[] }> {
    const { started } = await this.juryWindow(this.db, eventId);
    if (!started) return { started, games: [] };
    const rows = await this.entries(this.db, eventId);
    const [infos, subs, mine, own] = await Promise.all([gameInfos(this.db, rows), submissionsOf(this.db, rows.map((r) => r.id)), this.db.selectFrom('jury_evaluations').select(['game_id', 'status']).where('event_id', '=', eventId).where('jury_id', '=', auth.userId).execute(), this.memberships(this.db, eventId)]);
    return { started, games: rows.map((r, i) => {
      const s = presented(subs.filter((x) => x.gameId === r.id));
      return { ...infos[i], team: r.team, repoUrl: r.repo_url, submission: s ?? null, playable: s?.html5 === 'ready', status: mine.find((m) => m.game_id === r.id)?.status ?? 'none', conflict: own(auth.userId, r.team_id) };
    }) };
  }
  async detail(auth: Auth, eventId: string, gameId: string): Promise<JuryGameDetail> {
    const game = (await this.list(auth, eventId)).games.find((g) => g.id === gameId);
    if (!game) throw notFound('Oyun bulunamadı veya değerlendirmeye henüz açılmadı.');
    const [{ open }, criteria, mine] = await Promise.all([this.juryWindow(this.db, eventId), readCriteria(this.db, eventId, 'jury'), this.db.selectFrom('jury_evaluations').selectAll().where('game_id', '=', gameId).where('jury_id', '=', auth.userId).executeTakeFirst()]);
    const scores = mine ? await this.db.selectFrom('jury_scores').select(['criterion_id', 'score']).where('evaluation_id', '=', mine.id).execute() : [];
    return { ...game, criteria, scores: Object.fromEntries(scores.map((s) => [s.criterion_id, Number(s.score)])), feedback: mine?.feedback ?? '', canEdit: open && !game.conflict && mine?.status !== 'submitted' };
  }
  /** Takımdan ayrılmış olsa bile eski üye, o takımın oyununda taraf sayılır. */
  private async memberships(db: Queryable, eventId: string) {
    const set = new Set((await db.selectFrom('team_members').select(['user_id', 'team_id']).where('event_id', '=', eventId).execute()).map((m) => `${m.user_id}:${m.team_id}`));
    return (userId: string, teamId: string) => set.has(`${userId}:${teamId}`);
  }

  /** Kayıt her zaman oturumdaki jüri üyesine yazılır; istekte jüri kimliği alınmaz. */
  async evaluate(auth: Auth, eventId: string, gameId: string, v: z.infer<typeof evaluationSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const g = (await this.entries(trx, eventId)).find((x) => x.id === gameId);
      if (!g) throw notFound('Oyun bulunamadı veya değerlendirmeye henüz açılmadı.');
      const { open, started } = await this.juryWindow(trx, eventId);
      if (!open) throw conflict('jury_closed', started ? 'Sonuçlar kesinleşti, değerlendirme kapandı.' : 'Değerlendirme, teslim süresi bitince açılır.');
      if (await trx.selectFrom('team_members').select('id').where('team_id', '=', g.team_id).where('user_id', '=', auth.userId).executeTakeFirst()) throw forbidden('Üyesi olduğun takımın oyununu değerlendiremezsin.');
      const criteria = await readCriteria(trx, eventId, 'jury');
      if (!criteria.length) throw conflict('no_criteria', 'Organizatör henüz jüri kriterlerini eklemedi.');
      const errors: Record<string, string> = {};
      for (const c of criteria) { const s = v.scores[c.id]; if (s === undefined ? v.submit : !(s >= c.minScore && s <= c.maxScore)) errors[`scores.${c.id}`] = `${c.minScore} ile ${c.maxScore} arasında bir puan ver`; }
      if (v.submit && v.feedback.length < 10) errors.feedback = 'Takıma en az 10 karakterlik bir geri bildirim yaz';
      if (Object.keys(errors).length) throw invalid(errors);
      const old = await trx.selectFrom('jury_evaluations').select(['id', 'status']).where('game_id', '=', gameId).where('jury_id', '=', auth.userId).executeTakeFirst();
      if (old?.status === 'submitted') throw conflict('evaluation_locked', 'Onayladığın değerlendirme değiştirilemez.');
      const id = old?.id ?? (await trx.insertInto('jury_evaluations').values({ event_id: eventId, game_id: gameId, jury_id: auth.userId }).returning('id').executeTakeFirstOrThrow()).id;
      await trx.deleteFrom('jury_scores').where('evaluation_id', '=', id).execute();
      const rows = criteria.filter((c) => v.scores[c.id] !== undefined);
      if (rows.length) await trx.insertInto('jury_scores').values(rows.map((c) => ({ evaluation_id: id, event_id: eventId, criterion_id: c.id, score: v.scores[c.id] }))).execute();
      await trx.updateTable('jury_evaluations').set({ feedback: v.feedback, updated_at: new Date(), ...(v.submit && { status: 'submitted' as const, submitted_at: new Date() }) }).where('id', '=', id).execute();
      if (v.submit) await audit(trx, { actorId: auth.userId, action: 'jury.submitted', eventId, entityType: 'game', entityId: gameId, ip });
    });
  }

  private async coverage(db: Queryable, eventId: string) {
    const jurors = await db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select(['u.id', 'u.full_name']).where('r.event_id', '=', eventId).where('r.role', '=', 'jury').orderBy('u.full_name').execute();
    const games = await this.entries(db, eventId);
    const evals = await db.selectFrom('jury_evaluations').select(['game_id', 'jury_id', 'status']).where('event_id', '=', eventId).execute();
    const done = (g: string, j: string) => evals.some((e) => e.game_id === g && e.jury_id === j && e.status === 'submitted');
    const own = await this.memberships(db, eventId);
    const assigned = (j: string) => games.filter((g) => !own(j, g.team_id));
    return { jurors, games, evals, assigned, missing: jurors.reduce((n, j) => n + assigned(j.id).filter((g) => !done(g.id, j.id)).length, 0) };
  }
  async progress(eventId: string): Promise<JuryProgress> {
    const [{ jurors, games, evals, assigned, missing }, { open }] = await Promise.all([this.coverage(this.db, eventId), this.juryWindow(this.db, eventId)]);
    const count = (f: (e: (typeof evals)[number]) => boolean) => evals.filter(f).length;
    return { open, missing, jurors: jurors.map((j) => ({ userId: j.id, fullName: j.full_name, submitted: count((e) => e.jury_id === j.id && e.status === 'submitted'), draft: count((e) => e.jury_id === j.id && e.status === 'draft'), total: assigned(j.id).length })), games: games.map((g) => ({ id: g.id, name: g.name, submitted: count((e) => e.game_id === g.id && e.status === 'submitted') })) };
  }

  // ---- Sonuçlar ----
  async saveAwards(auth: Auth, eventId: string, { awards }: z.infer<typeof awardsSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      if (e.results_finalized_at) throw conflict('finalized', 'Sonuçlar kesinleşti, ödüller değiştirilemez.');
      const criteria = await readCriteria(trx, eventId, 'jury'), games = await this.entries(trx, eventId);
      awards.forEach((a, i) => {
        if (a.kind === 'criterion' && !criteria.some((c) => c.id === a.criterionId)) throw invalid({ [`awards.${i}.criterionId`]: 'Bu etkinliğin bir jüri kriterini seç' });
        if (a.kind === 'special' && a.winnerGameId && !games.some((g) => g.id === a.winnerGameId)) throw invalid({ [`awards.${i}.winnerGameId`]: 'Bu etkinliğin bir oyununu seç' });
      });
      await trx.deleteFrom('awards').where('event_id', '=', eventId).execute();
      if (awards.length) await trx.insertInto('awards').values(awards.map((a, i) => ({ event_id: eventId, name: a.name, description: a.description, kind: a.kind as string, place: a.kind === 'overall' ? (a.place ?? null) : null, criterion_id: a.kind === 'criterion' ? (a.criterionId ?? null) : null, winner_game_id: a.kind === 'special' ? (a.winnerGameId ?? null) : null, sort_order: i }))).execute();
      if (await trx.selectFrom('game_results').select('game_id').where('event_id', '=', eventId).limit(1).executeTakeFirst()) await this.assignWinners(trx, eventId);
      await audit(trx, { actorId: auth.userId, action: 'awards.saved', eventId, entityType: 'event', entityId: eventId, detail: { count: awards.length }, ip });
    });
  }

  async calculate(auth: Auth, eventId: string, allowMissing: boolean, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      if (e.results_finalized_at) throw conflict('finalized', 'Sonuçlar kesinleşti.');
      if (!(await this.juryWindow(trx, eventId)).open) throw conflict('jam_running', 'Sonuçlar, teslim süresi bittikten sonra hesaplanabilir.');
      const { games, missing } = await this.coverage(trx, eventId);
      if (!games.length) throw conflict('no_games', 'Teslim edilmiş oyun yok.');
      if (missing && !allowMissing) throw conflict('missing_evaluations', `${missing} jüri değerlendirmesi eksik.`);
      const ranked = await this.rank(trx, e, games);
      await trx.deleteFrom('game_results').where('event_id', '=', eventId).execute();
      await trx.insertInto('game_results').values(ranked.map((r) => ({ game_id: r.id, event_id: eventId, final_score: r.score, rank: r.rank, tie_break_note: r.note, calculated_at: new Date() }))).execute();
      await this.assignWinners(trx, eventId);
      await audit(trx, { actorId: auth.userId, action: 'results.calculated', eventId, entityType: 'event', entityId: eventId, detail: { games: ranked.length, missing }, ip });
    });
  }
  private async rank(trx: Trx, e: Selectable<Events>, games: { id: string; name: string }[]) {
    const criteria = await readCriteria(trx, e.id, 'jury');
    const totals = await evaluationTotals(trx, { eventId: e.id });
    const bare = games.find((g) => !totals.some((t) => t.gameId === g.id));
    if (bare) throw conflict('missing_evaluations', `“${bare.name}” için hiç onaylı değerlendirme yok.`);
    return rankGames(games.map((g) => ({ id: g.id, name: g.name, evaluations: totals.filter((t) => t.gameId === g.id) })), criteria, settingsOf(e).jury.tieBreak);
  }
  /** Sırayı paylaşan oyunlarda ödül, listede önce gelene yazılır; paylaşım sonuç notunda görünür. */
  private async assignWinners(trx: Trx, eventId: string) {
    const awards = await trx.selectFrom('awards').selectAll().where('event_id', '=', eventId).execute();
    const order = (await trx.selectFrom('game_results as r').innerJoin('games as g', 'g.id', 'r.game_id').select('r.game_id').where('r.event_id', '=', eventId).orderBy('r.rank').orderBy('g.name').execute()).map((r) => r.game_id);
    const totals = await evaluationTotals(trx, { eventId });
    const votes = (await this.votes(trx, eventId)).filter((v) => v.votes > 0);
    const average = (g: string, c: string) => { const l = totals.filter((t) => t.gameId === g); return l.length ? round(l.reduce((s, t) => s + (t.parts[c] ?? 0), 0) / l.length) : 0; };
    for (const a of awards) {
      if (a.kind === 'special') continue;
      const winner = a.kind === 'overall' ? order[a.place! - 1] : a.kind === 'criterion' ? [...order].sort((x, y) => average(y, a.criterion_id!) - average(x, a.criterion_id!))[0] : votes.sort((x, y) => y.votes - x.votes || order.indexOf(x.gameId) - order.indexOf(y.gameId))[0]?.gameId;
      await trx.updateTable('awards').set({ winner_game_id: winner ?? null }).where('id', '=', a.id).execute();
    }
  }
  private async votes(db: Queryable, eventId: string) {
    const rows = await db.selectFrom('games as g').leftJoin('public_votes as v', 'v.game_id', 'g.id').select(['g.id', 'g.name', (eb) => eb.fn.count<string>('v.voter_id').as('n')]).where('g.event_id', '=', eventId).where('g.published_at', 'is not', null).groupBy('g.id').execute();
    return rows.map((r) => ({ gameId: r.id, name: r.name, votes: Number(r.n) })).sort((a, b) => b.votes - a.votes);
  }

  /** Kesinleşen sonuç, sonuç tarihi gelince kendiliğinden herkese açılır. */
  async finalize(auth: Auth, eventId: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      if (e.results_finalized_at) throw conflict('finalized', 'Sonuçlar zaten kesinleşti.');
      const calc = await trx.selectFrom('game_results').select('calculated_at').where('event_id', '=', eventId).limit(1).executeTakeFirst();
      if (!calc) throw conflict('not_calculated', 'Önce sonuçları hesapla.');
      if (await trx.selectFrom('jury_evaluations').select('id').where('event_id', '=', eventId).where('submitted_at', '>', calc.calculated_at).limit(1).executeTakeFirst()) throw conflict('stale', 'Hesaplamadan sonra yeni değerlendirme geldi. Sonuçları yeniden hesapla.');
      // Hesaplamadan sonra eşitlik kuralı değiştiyse kayıtlı sıralama artık geçerli değildir.
      const saved = await trx.selectFrom('game_results').select(['game_id', 'rank']).where('event_id', '=', eventId).execute();
      const fresh = await this.rank(trx, e, await this.entries(trx, eventId));
      if (fresh.length !== saved.length || fresh.some((r) => saved.find((s) => s.game_id === r.id)?.rank !== r.rank)) throw conflict('stale', 'Hesaplamadan sonra eşitlik kuralı değişti. Sonuçları yeniden hesapla.');
      const v = settingsOf(e).voting;
      if (v.enabled && v.endsAt && Date.parse(v.endsAt) > Date.now()) throw conflict('voting_open', 'Halk oylaması bitmeden sonuçlar kesinleştirilemez.');
      await this.assignWinners(trx, eventId);
      await trx.updateTable('events').set({ results_finalized_at: new Date() }).where('id', '=', eventId).execute();
      await audit(trx, { actorId: auth.userId, action: 'results.finalized', eventId, entityType: 'event', entityId: eventId, ip });
    });
  }

  private async readResults(eventId: string): Promise<PublicResults> {
    const [results, awards] = await Promise.all([
      this.db.selectFrom('game_results as r').innerJoin('games as g', 'g.id', 'r.game_id').innerJoin('teams as t', 't.id', 'g.team_id').select(['g.id', 'g.name', 'g.slug', 't.name as team', 'r.rank', 'r.final_score', 'r.tie_break_note']).where('r.event_id', '=', eventId).orderBy('r.rank').orderBy('g.name').execute(),
      this.db.selectFrom('awards as a').leftJoin('games as g', 'g.id', 'a.winner_game_id').selectAll('a').select(['g.name as winner', 'g.slug']).where('a.event_id', '=', eventId).orderBy('a.sort_order').execute(),
    ]);
    return {
      results: results.map((r) => ({ gameId: r.id, name: r.name, slug: r.slug, team: r.team, rank: r.rank, score: Math.round(Number(r.final_score) * 100) / 100, note: r.tie_break_note })),
      awards: awards.map((a): Award => ({ name: a.name, description: a.description, kind: a.kind as AwardKind, place: a.place, criterionId: a.criterion_id, winnerGameId: a.winner_game_id, winner: a.winner, winnerSlug: a.slug ?? undefined })),
    };
  }
  async admin(eventId: string): Promise<ResultsAdmin> {
    const e = await this.db.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirst();
    if (!e) throw forbidden();
    const [r, games, votes, calc] = await Promise.all([this.readResults(eventId), this.entries(this.db, eventId), this.votes(this.db, eventId), this.db.selectFrom('game_results').select('calculated_at').where('event_id', '=', eventId).limit(1).executeTakeFirst()]);
    return { ...r, games: games.map((g) => ({ id: g.id, name: g.name })), votes, votingOpen: this.votingOpen(e), calculatedAt: calc?.calculated_at.toISOString() ?? null, finalizedAt: e.results_finalized_at?.toISOString() ?? null, resultsAt: e.results_at?.toISOString() ?? null };
  }
  async publicResults(slug: string): Promise<PublicResults> {
    const e = await this.db.selectFrom('events').select('id').where('slug', '=', slug).where('status', '<>', 'draft').where('results_finalized_at', 'is not', null).where('results_at', '<=', new Date()).executeTakeFirst();
    if (!e) throw notFound('Sonuçlar henüz açıklanmadı.');
    return this.readResults(e.id);
  }

  // ---- Halkın favorisi ----
  private votingOpen(e: Pick<Selectable<Events>, 'settings' | 'status' | 'results_finalized_at'>) {
    const v = settingsOf(e).voting, now = Date.now();
    return e.status === 'published' && !e.results_finalized_at && v.enabled && !!v.startsAt && !!v.endsAt && Date.parse(v.startsAt) <= now && now < Date.parse(v.endsAt);
  }
  async voteState(auth: Auth | undefined, slug: string): Promise<VoteState> {
    const e = await this.db.selectFrom('events').selectAll().where('slug', '=', slug).where('status', '<>', 'draft').executeTakeFirst();
    if (!e) throw notFound('Etkinlik bulunamadı.');
    const mine = auth && await this.db.selectFrom('public_votes').select('game_id').where('event_id', '=', e.id).where('voter_id', '=', auth.userId).executeTakeFirst();
    return { open: this.votingOpen(e), canVote: !!auth && (settingsOf(e).voting.audience === 'all' || rolesIn(auth, e.id).length > 0), myVote: mine?.game_id ?? null, endsAt: settingsOf(e).voting.endsAt };
  }
  /** Birincil anahtar (etkinlik, kişi) olduğu için kişi başına tek satır vardır; yeniden oy, sayıyı artırmaz, oyu taşır. */
  async vote(auth: Auth, eventId: string, gameId: string) {
    const e = await this.db.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirst();
    if (!e || !this.votingOpen(e)) throw conflict('voting_closed', 'Oylama şu anda açık değil.');
    if (settingsOf(e).voting.audience === 'members' && !rolesIn(auth, eventId).length) throw forbidden('Bu oylamaya yalnızca etkinliğin üyeleri katılabilir.');
    const u = await this.db.selectFrom('users').select('email_verified_at').where('id', '=', auth.userId).executeTakeFirstOrThrow();
    if (!u.email_verified_at) throw new AppError(403, 'email_unverified', 'Oy vermek için e-postanı doğrulamış olmalısın.');
    const g = await this.db.selectFrom('games').select('team_id').where('id', '=', gameId).where('event_id', '=', eventId).where('published_at', 'is not', null).executeTakeFirst();
    if (!g) throw notFound('Oyun bulunamadı.');
    if (await this.db.selectFrom('team_members').select('id').where('team_id', '=', g.team_id).where('user_id', '=', auth.userId).executeTakeFirst()) throw forbidden('Kendi takımının oyununa oy veremezsin.');
    await this.db.insertInto('public_votes').values({ event_id: eventId, voter_id: auth.userId, game_id: gameId }).onConflict((oc) => oc.columns(['event_id', 'voter_id']).doUpdateSet({ game_id: gameId, created_at: new Date() })).execute();
  }
}
