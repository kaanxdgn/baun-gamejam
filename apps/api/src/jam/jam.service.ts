import { Inject, Injectable } from '@nestjs/common';
import type { devlogSchema, extensionSchema, JamInfo, jamThemeSchema, Support, supportSchema, supportUpdateSchema, SupportStatus, taskSchema, TaskStatus, TeamProgress, teamSchema } from '@gj/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { FilesService, type Upload } from '../files/files.service';
import { enqueueEmail } from '../mail/outbox';
import { formatTr, isOrganizer, lockActiveEvent } from '../training/access';
import { deadlineOf, findTeam, lockTeamAsMember, requireExtendable } from './access';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);

@Injectable()
export class JamService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  /** Tema metni, açıklanma anından önce yalnızca organizatöre döner. Koşul sunucu saatiyle ve sorgunun kendisinde uygulanır. */
  async info(auth: Auth, eventId: string): Promise<JamInfo> {
    const e = await this.db.selectFrom('events').select(['rules', 'jam_starts_at', 'jam_ends_at', 'results_at']).where('id', '=', eventId).executeTakeFirst();
    if (!e) throw forbidden();
    const manages = isOrganizer(auth, eventId);
    const [theme, reveal, mine, ext, food] = await Promise.all([
      this.db.selectFrom('jam_themes').selectAll().where('event_id', '=', eventId).$if(!manages, (q) => q.where('reveal_at', '<=', sql<Date>`now()`)).executeTakeFirst(),
      this.db.selectFrom('jam_themes').select('reveal_at').where('event_id', '=', eventId).executeTakeFirst(),
      this.db.selectFrom('team_members').select('team_id').where('event_id', '=', eventId).where('user_id', '=', auth.userId).where('left_at', 'is', null).executeTakeFirst(),
      this.db.selectFrom('deadline_extensions as x').leftJoin('teams as t', 't.id', 'x.team_id').select(['x.team_id', 't.name', 'x.old_deadline', 'x.new_deadline', 'x.reason']).where('x.event_id', '=', eventId).orderBy('x.created_at', 'desc').execute(),
      this.db.selectFrom('catering_plans').select(['title', 'served_at', 'notes']).where('event_id', '=', eventId).where('served_at', '>=', new Date(Date.now() - 6 * 3600_000)).orderBy('served_at').limit(30).execute(),
    ]);
    return {
      catering: food.map((f) => ({ title: f.title, servedAt: f.served_at.toISOString(), notes: f.notes })),
      serverNow: new Date().toISOString(), startsAt: e.jam_starts_at?.toISOString() ?? null, endsAt: e.jam_ends_at?.toISOString() ?? null, resultsAt: e.results_at?.toISOString() ?? null, rules: e.rules,
      theme: theme ? { title: theme.title, description: theme.description, revealAt: theme.reveal_at.toISOString(), revealed: theme.reveal_at.getTime() <= Date.now() } : null, revealAt: reveal?.reveal_at.toISOString() ?? null,
      myTeamId: mine?.team_id ?? null, myDeadline: mine ? ((await deadlineOf(this.db, mine.team_id))?.toISOString() ?? null) : null,
      extensions: ext.filter((x) => manages || !x.team_id || x.team_id === mine?.team_id).map((x) => ({ team: x.name, oldDeadline: x.old_deadline?.toISOString() ?? null, newDeadline: x.new_deadline.toISOString(), reason: x.reason })),
    };
  }

  /** Denetim kaydına tema metni yazılmaz; kayıtlar başka yöneticilere de açıktır. */
  async setTheme(auth: Auth, eventId: string, v: z.infer<typeof jamThemeSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const old = await trx.selectFrom('jam_themes').selectAll().where('event_id', '=', eventId).executeTakeFirst();
      if (old && old.reveal_at.getTime() <= Date.now() && (old.title !== v.title || old.reveal_at.getTime() !== Date.parse(v.revealAt))) throw conflict('revealed', 'Tema açıklandı; başlığı ve açıklanma zamanı artık değiştirilemez.');
      const row = { title: v.title, description: v.description, reveal_at: v.revealAt };
      await trx.insertInto('jam_themes').values({ event_id: eventId, ...row }).onConflict((oc) => oc.column('event_id').doUpdateSet(row)).execute();
      await audit(trx, { actorId: auth.userId, action: 'jam.theme_saved', eventId, entityType: 'event', entityId: eventId, detail: { revealAt: v.revealAt }, ip });
    });
  }

  /** Bütün etkinlik için uzatma etkinliğin bitişini değiştirir; takıma özel uzatma yalnızca o takımı etkiler. */
  async extend(auth: Auth, eventId: string, x: z.infer<typeof extensionSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      if (!e.jam_ends_at) throw conflict('no_schedule', 'Önce yarışma tarihlerini gir.');
      if (x.teamId && !(await trx.selectFrom('teams').select('id').where('id', '=', x.teamId).where('event_id', '=', eventId).executeTakeFirst())) throw notFound('Takım bulunamadı.');
      const old = x.teamId ? (await deadlineOf(trx, x.teamId))! : e.jam_ends_at;
      const next = new Date(x.newDeadline);
      if (next.getTime() <= old.getTime()) throw invalid({ newDeadline: 'Yeni süre, şimdiki son tarihten sonra olmalı' });
      if (next.getTime() <= Date.now()) throw invalid({ newDeadline: 'Yeni süre gelecekte olmalı' });
      if (e.results_at && next.getTime() > e.results_at.getTime()) throw invalid({ newDeadline: 'Yeni süre sonuç tarihini geçemez. Önce sonuç tarihini ertele' });
      await requireExtendable(trx, eventId, x.teamId);
      if (!x.teamId) await trx.updateTable('events').set({ jam_ends_at: next, version: e.version + 1 }).where('id', '=', eventId).execute();
      const { id } = await trx.insertInto('deadline_extensions').values({ event_id: eventId, team_id: x.teamId, old_deadline: old, new_deadline: next, reason: x.reason, created_by: auth.userId }).returning('id').executeTakeFirstOrThrow();
      const people = await trx.selectFrom('team_members as m').innerJoin('users as u', 'u.id', 'm.user_id').select(['u.id', 'u.email']).where('m.event_id', '=', eventId).where('m.left_at', 'is', null).$if(!!x.teamId, (q) => q.where('m.team_id', '=', x.teamId!)).execute();
      for (const p of people) await enqueueEmail(trx, { to: p.email, userId: p.id, eventId, template: 'deadline_extended', params: { son_tarih: formatTr(next), gerekce: x.reason }, dedupeKey: `extension:${id}:${p.id}` });
      await audit(trx, { actorId: auth.userId, action: 'jam.deadline_extended', eventId, entityType: x.teamId ? 'team' : 'event', entityId: x.teamId ?? eventId, detail: { from: old.toISOString(), to: next.toISOString(), reason: x.reason }, ip });
    });
  }

  // ---- Takım çalışma alanı ----
  private asMember<T>(auth: Auth, eventId: string, teamId: string, fn: (trx: Trx) => Promise<T>) {
    return this.db.transaction().execute(async (trx) => { await lockTeamAsMember(trx, auth, eventId, teamId); return fn(trx); });
  }
  async updateTeam(auth: Auth, eventId: string, teamId: string, v: z.infer<typeof teamSchema>, ip: string) {
    await this.asMember(auth, eventId, teamId, async (trx) => {
      const clash = await trx.selectFrom('teams').select('id').where('event_id', '=', eventId).where('id', '<>', teamId).where(sql<string>`lower(name)`, '=', sql<string>`lower(${v.name})`).executeTakeFirst();
      if (clash) throw invalid({ name: 'Bu adda bir takım var' });
      const { repo_url } = await trx.selectFrom('teams').select('repo_url').where('id', '=', teamId).executeTakeFirstOrThrow();
      // Depo bağlantısını jüri de görür; süre dolduktan sonra başka bir koda çevrilemez.
      if (repo_url !== v.repoUrl && ((await deadlineOf(trx, teamId))?.getTime() ?? Infinity) <= Date.now()) throw conflict('deadline_passed', 'Teslim süresi doldu, depo bağlantısı artık değiştirilemez.');
      await trx.updateTable('teams').set({ name: v.name, profile: v.profile, repo_url: v.repoUrl }).where('id', '=', teamId).execute();
      await audit(trx, { actorId: auth.userId, action: 'team.updated', eventId, entityType: 'team', entityId: teamId, detail: { name: v.name }, ip });
    });
  }
  async setLogo(auth: Auth, eventId: string, teamId: string, up: Upload) {
    const old = await this.asMember(auth, eventId, teamId, async (trx) => {
      const { logo_file_id } = await trx.selectFrom('teams').select('logo_file_id').where('id', '=', teamId).executeTakeFirstOrThrow();
      await this.files.storeImage(trx, up, { ownerId: auth.userId, eventId, purpose: 'team_logo', width: 512 }, (id) => trx.updateTable('teams').set({ logo_file_id: id }).where('id', '=', teamId).execute());
      if (logo_file_id) await this.files.markDeleted(trx, logo_file_id);
      return logo_file_id;
    });
    if (old) await this.files.purge(old);
  }
  async setDuty(auth: Auth, eventId: string, teamId: string, memberId: string, duty: string | null) {
    await this.asMember(auth, eventId, teamId, async (trx) => {
      const r = await trx.updateTable('team_members').set({ duty }).where('id', '=', memberId).where('team_id', '=', teamId).where('left_at', 'is', null).executeTakeFirst();
      if (!r.numUpdatedRows) throw notFound('Üye bulunamadı.');
    });
  }
  private async checkAssignee(trx: Trx, teamId: string, userId: string | null) {
    if (userId && !(await trx.selectFrom('team_members').select('id').where('team_id', '=', teamId).where('user_id', '=', userId).where('left_at', 'is', null).executeTakeFirst())) throw invalid({ assigneeId: 'Görev yalnızca takım üyesine verilebilir' });
  }
  async addTask(auth: Auth, eventId: string, teamId: string, t: z.infer<typeof taskSchema>) {
    await this.asMember(auth, eventId, teamId, async (trx) => {
      await this.checkAssignee(trx, teamId, t.assigneeId);
      await trx.insertInto('team_tasks').values({ team_id: teamId, title: t.title, description: t.description, assignee_id: t.assigneeId, status: t.status as TaskStatus, created_by: auth.userId }).execute();
    });
  }
  async updateTask(auth: Auth, eventId: string, teamId: string, id: string, t: z.infer<typeof taskSchema>) {
    await this.asMember(auth, eventId, teamId, async (trx) => {
      await this.checkAssignee(trx, teamId, t.assigneeId);
      const r = await trx.updateTable('team_tasks').set({ title: t.title, description: t.description, assignee_id: t.assigneeId, status: t.status as TaskStatus, updated_at: new Date() }).where('id', '=', id).where('team_id', '=', teamId).executeTakeFirst();
      if (!r.numUpdatedRows) throw notFound('Görev bulunamadı.');
    });
  }
  async removeTask(auth: Auth, eventId: string, teamId: string, id: string) {
    await this.asMember(auth, eventId, teamId, async (trx) => { const r = await trx.deleteFrom('team_tasks').where('id', '=', id).where('team_id', '=', teamId).executeTakeFirst(); if (!r.numDeletedRows) throw notFound('Görev bulunamadı.'); });
  }
  async addDevlog(auth: Auth, eventId: string, teamId: string, d: z.infer<typeof devlogSchema>) {
    await this.asMember(auth, eventId, teamId, async (trx) => { await trx.insertInto('devlogs').values({ team_id: teamId, author_id: auth.userId, title: d.title, body: d.body }).execute(); });
  }
  async removeDevlog(auth: Auth, eventId: string, teamId: string, id: string) {
    await this.asMember(auth, eventId, teamId, async (trx) => { const r = await trx.deleteFrom('devlogs').where('id', '=', id).where('team_id', '=', teamId).where('author_id', '=', auth.userId).executeTakeFirst(); if (!r.numDeletedRows) throw notFound('Yazı bulunamadı.'); });
  }

  // ---- Destek talepleri ----
  async support(db: Queryable, eventId: string, teamId?: string): Promise<Support[]> {
    const rows = await db.selectFrom('support_requests as s').innerJoin('teams as t', 't.id', 's.team_id').innerJoin('users as u', 'u.id', 's.created_by').leftJoin('users as a', 'a.id', 's.assigned_to').selectAll('s').select(['t.name as team', 'u.full_name as author', 'a.full_name as assignee'])
      .where('t.event_id', '=', eventId).$if(!!teamId, (q) => q.where('t.id', '=', teamId!)).orderBy('s.status').orderBy('s.created_at', 'desc').limit(300).execute();
    return rows.map((s) => ({ id: s.id, teamId: s.team_id, team: s.team, subject: s.subject, body: s.body, author: s.author, assignee: s.assignee, status: s.status as SupportStatus, resolution: s.resolution, createdAt: s.created_at.toISOString() }));
  }
  listSupport(eventId: string) { return this.support(this.db, eventId); }
  async ask(auth: Auth, eventId: string, teamId: string, s: z.infer<typeof supportSchema>) {
    await this.asMember(auth, eventId, teamId, async (trx) => { await trx.insertInto('support_requests').values({ team_id: teamId, created_by: auth.userId, subject: s.subject, body: s.body }).execute(); });
  }
  async updateSupport(auth: Auth, eventId: string, id: string, v: z.infer<typeof supportUpdateSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const s = await trx.selectFrom('support_requests as s').innerJoin('teams as t', 't.id', 's.team_id').select(['s.id', 's.status', 's.assigned_to']).where('s.id', '=', id).where('t.event_id', '=', eventId).executeTakeFirst();
      if (!s) throw notFound('Destek talebi bulunamadı.');
      if (s.status === 'resolved') throw conflict('resolved', 'Talep zaten çözülmüş.');
      await trx.updateTable('support_requests').set({ status: v.status, assigned_to: v.status === 'in_progress' ? auth.userId : (s.assigned_to ?? auth.userId), resolution: v.resolution ?? null, updated_at: new Date() }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'support.updated', eventId, entityType: 'support_request', entityId: id, detail: { status: v.status }, ip });
    });
  }

  async progress(eventId: string): Promise<TeamProgress[]> {
    const { rows } = await sql<{ id: string; name: string; members: number; tasks_done: number; tasks_total: number; devlogs: number; last_devlog: Date | null; open_support: number; versions: number; final_version: number | null; last_submission: Date | null; deadline: Date | null; game_id: string | null; game_name: string | null; published_at: Date | null }>`
      SELECT t.id, t.name, (SELECT count(*)::int FROM team_members m WHERE m.team_id = t.id AND m.left_at IS NULL) AS members,
        k.done AS tasks_done, k.total AS tasks_total, d.n AS devlogs, d.last AS last_devlog, (SELECT count(*)::int FROM support_requests s WHERE s.team_id = t.id AND s.status <> 'resolved') AS open_support,
        s.n AS versions, s.final AS final_version, s.last AS last_submission, team_deadline(t.id) AS deadline, g.id AS game_id, g.name AS game_name, g.published_at
      FROM teams t LEFT JOIN games g ON g.team_id = t.id
      LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*)::int AS total FROM team_tasks WHERE team_id = t.id) k ON true
      LEFT JOIN LATERAL (SELECT count(*)::int AS n, max(created_at) AS last FROM devlogs WHERE team_id = t.id) d ON true
      LEFT JOIN LATERAL (SELECT count(*)::int AS n, coalesce(max(version_no) FILTER (WHERE is_final), max(version_no)) AS final, max(submitted_at) AS last FROM game_submissions WHERE game_id = g.id) s ON true
      WHERE t.event_id = ${eventId}`.execute(this.db);
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true })).map((r) => ({
      id: r.id, name: r.name, members: r.members, tasksDone: r.tasks_done, tasksTotal: r.tasks_total, devlogs: r.devlogs, lastDevlogAt: r.last_devlog?.toISOString() ?? null, openSupport: r.open_support, versions: r.versions, finalVersion: r.final_version,
      lastSubmissionAt: r.last_submission?.toISOString() ?? null, deadline: r.deadline?.toISOString() ?? null, gameId: r.game_id, gameName: r.game_name, published: !!r.published_at,
    }));
  }

  async canSee(auth: Auth, eventId: string, teamId: string) {
    const r = await findTeam(this.db, auth, eventId, teamId);
    if (!r.isMember && !r.manages && !r.mentors) throw forbidden('Takım alanını yalnızca üyeleri, eğitmenler ve organizatörler görebilir.');
    return r;
  }
}
