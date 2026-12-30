import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Category, creativeSchema, CreativeProgress, EventSettings, Generation, MyCreative, ProposedTeam, TeamAdmin, TeamSettings, TeamSummary } from '@gj/shared';
import type { z } from 'zod';
import { inviteNext } from '../applications/decisions';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { enqueueEmail } from '../mail/outbox';
import { lockActiveEvent } from '../training/access';
import { fileUrl } from './access';
import { buildTeams, type Person } from './team-builder';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);
async function eventSettings(db: Queryable, eventId: string) {
  const e = await db.selectFrom('events').select('settings').where('id', '=', eventId).executeTakeFirst();
  if (!e) throw forbidden();
  return e.settings as unknown as EventSettings;
}

/** Kategori, kabul edilmiş başvurudan gelir. */
async function participants(db: Queryable, eventId: string) {
  return db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').leftJoin('applications as a', (j) => j.onRef('a.user_id', '=', 'u.id').onRef('a.event_id', '=', 'r.event_id'))
    .select(['u.id as userId', 'u.full_name as fullName', 'a.category']).where('r.event_id', '=', eventId).where('r.role', '=', 'participant').where('u.status', '=', 'active').orderBy('u.full_name').execute();
}
export async function teamSummaries(db: Queryable, eventId: string): Promise<TeamSummary[]> {
  const [teams, members] = await Promise.all([
    db.selectFrom('teams').selectAll().where('event_id', '=', eventId).execute(),
    db.selectFrom('team_members as m').innerJoin('users as u', 'u.id', 'm.user_id').select(['m.id', 'm.team_id', 'm.user_id as userId', 'u.full_name as fullName', 'm.category', 'm.duty']).where('m.event_id', '=', eventId).where('m.left_at', 'is', null).orderBy('m.category').orderBy('u.full_name').execute(),
  ]);
  return teams.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true })).map((t) => ({ id: t.id, name: t.name, profile: t.profile, logoUrl: fileUrl(t.logo_file_id), members: members.filter((m) => m.team_id === t.id).map(({ team_id: _, ...m }) => m) }));
}

@Injectable()
export class TeamsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // ---- Yaratıcı girdiler ----
  private async creativeState(db: Queryable, auth: Auth, eventId: string) {
    const settings = (await eventSettings(db, eventId)).creative;
    const team = await db.selectFrom('team_members').select('id').where('event_id', '=', eventId).where('user_id', '=', auth.userId).where('left_at', 'is', null).executeTakeFirst();
    const closedReason = team ? 'Takımın kurulduğu için girdilerin kilitlendi.' : settings.deadline && Date.parse(settings.deadline) <= Date.now() ? 'Son tarih geçti.' : null;
    return { settings, closedReason };
  }
  async myCreative(auth: Auth, eventId: string): Promise<MyCreative> {
    const { settings, closedReason } = await this.creativeState(this.db, auth, eventId);
    const rows = await this.db.selectFrom('creative_inputs').select(['kind', 'position', 'value']).where('event_id', '=', eventId).where('user_id', '=', auth.userId).orderBy('position').execute();
    const values = Object.fromEntries(settings.inputs.map((i) => [i.key, Array.from({ length: i.count }, (_, k) => rows.find((r) => r.kind === i.key && r.position === k + 1)?.value ?? '')]));
    return { settings, values, editable: !closedReason, closedReason };
  }
  /** Eksik bırakılabilir; yalnızca dolu olanlar kaydedilir ve biçimi denetlenir. */
  async saveCreative(auth: Auth, eventId: string, input: z.infer<typeof creativeSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const { settings, closedReason } = await this.creativeState(trx, auth, eventId);
      if (closedReason) throw conflict('closed', closedReason);
      const errors: Record<string, string> = {};
      const rows = settings.inputs.flatMap((i) => (input.values[i.key] ?? []).slice(0, i.count).map((value, k) => ({ i, k, value }))).filter((r) => r.value !== '');
      for (const { i, k, value } of rows) {
        if (i.type === 'color' ? !/^#[0-9a-f]{6}$/i.test(value) : i.type === 'word' ? value.length > 40 : value.length < 5) errors[`values.${i.key}.${k}`] = i.type === 'color' ? 'Renk seç' : i.type === 'word' ? 'En fazla 40 karakter yaz' : 'En az 5 karakter yaz';
      }
      if (Object.keys(errors).length) throw invalid(errors);
      await trx.deleteFrom('creative_inputs').where('event_id', '=', eventId).where('user_id', '=', auth.userId).execute();
      if (rows.length) await trx.insertInto('creative_inputs').values(rows.map(({ i, k, value }) => ({ event_id: eventId, user_id: auth.userId, kind: i.key, position: k + 1, value }))).execute();
      await audit(trx, { actorId: auth.userId, action: 'creative.saved', eventId, entityType: 'user', entityId: auth.userId, detail: { filled: rows.length }, ip });
    });
  }
  /** Organizatör kimin eksiği olduğunu görür, içeriği görmez. */
  async creativeProgress(eventId: string): Promise<CreativeProgress> {
    const { creative } = await eventSettings(this.db, eventId);
    const keys = creative.inputs.map((i) => i.key);
    const [people, counts] = await Promise.all([participants(this.db, eventId), keys.length ? this.db.selectFrom('creative_inputs').select(['user_id', (eb) => eb.fn.countAll<string>().as('n')]).where('event_id', '=', eventId).where((eb) => eb.or(creative.inputs.map((i) => eb.and([eb('kind', '=', i.key), eb('position', '<=', i.count)])))).groupBy('user_id').execute() : []]);
    return { required: creative.inputs.reduce((s, i) => s + i.count, 0), people: people.map((p) => ({ userId: p.userId, fullName: p.fullName, filled: Number(counts.find((c) => c.user_id === p.userId)?.n ?? 0) })) };
  }
  async teamCreative(eventId: string, teamId: string) {
    const { creative } = await eventSettings(this.db, eventId);
    const rows = await this.db.selectFrom('creative_inputs as c').innerJoin('team_members as m', (j) => j.onRef('m.user_id', '=', 'c.user_id').onRef('m.event_id', '=', 'c.event_id')).innerJoin('users as u', 'u.id', 'c.user_id')
      .select(['u.id', 'u.full_name', 'c.kind', 'c.value']).where('m.team_id', '=', teamId).where('m.left_at', 'is', null).orderBy('u.full_name').orderBy('c.position').execute();
    return [...new Map(rows.map((r) => [r.id, r.full_name]))].map(([id, fullName]) => ({ fullName, inputs: creative.inputs.map((i) => ({ label: i.label, type: i.type, values: rows.filter((r) => r.id === id && r.kind === i.key).map((r) => r.value) })).filter((i) => i.values.length) }));
  }

  // ---- Takım oluşturma ----
  list(eventId: string) { return teamSummaries(this.db, eventId); }

  async admin(eventId: string): Promise<TeamAdmin> {
    const [teams, people, gens, changes, settings] = await Promise.all([
      teamSummaries(this.db, eventId), participants(this.db, eventId),
      this.db.selectFrom('team_generations as g').leftJoin('users as u', 'u.id', 'g.created_by').selectAll('g').select('u.full_name').where('g.event_id', '=', eventId).orderBy('g.created_at', 'desc').limit(10).execute(),
      this.db.selectFrom('team_members as m').innerJoin('users as u', 'u.id', 'm.user_id').innerJoin('teams as t', 't.id', 'm.team_id').select(['u.full_name', 't.name', 'm.change_reason', 'm.left_at']).where('m.event_id', '=', eventId).where('m.left_at', 'is not', null).orderBy('m.left_at', 'desc').limit(100).execute(),
      eventSettings(this.db, eventId),
    ]);
    const inTeam = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)));
    const count = (c: Category) => people.filter((p) => p.category === c).length;
    return {
      teams, unassigned: people.filter((p) => !inTeam.has(p.userId)), generations: gens.map(toGeneration), changes: changes.map((c) => ({ fullName: c.full_name, team: c.name, reason: c.change_reason ?? '', at: c.left_at!.toISOString() })),
      needed: { programmers: settings.teams.count * settings.teams.programmers, designers: settings.teams.count * settings.teams.designers }, available: { programmers: count('programmer'), designers: count('designer') },
    };
  }

  private async eligible(db: Queryable, eventId: string): Promise<Person[]> {
    const people = await participants(db, eventId);
    const missing = people.find((p) => !p.category);
    if (missing) throw conflict('no_category', `${missing.fullName} için programcı/tasarımcı bilgisi yok.`);
    return people as Person[];
  }

  /** Yalnızca öneri üretir ve saklar; takımlar uygulanana kadar değişmez. */
  async generate(auth: Auth, eventId: string, ip: string): Promise<Generation> {
    return this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await this.assertReplaceable(trx, eventId);
      const rules = (await eventSettings(trx, eventId)).teams;
      const seed = randomBytes(16).toString('hex');
      const result = buildTeams(await this.eligible(trx, eventId), rules, seed);
      if (!result.ok) throw conflict('cannot_build', result.message);
      const g = await trx.insertInto('team_generations').values({ event_id: eventId, seed, rules: JSON.stringify(rules), proposal: JSON.stringify({ teams: result.teams, extras: result.extras }), created_by: auth.userId }).returningAll().executeTakeFirstOrThrow();
      await audit(trx, { actorId: auth.userId, action: 'teams.generated', eventId, entityType: 'team_generation', entityId: g.id, detail: { ...rules, extras: result.extras }, ip });
      return toGeneration({ ...g, full_name: auth.fullName });
    });
  }

  private async assertReplaceable(trx: Trx, eventId: string) {
    const e = await trx.selectFrom('events').select('jam_starts_at').where('id', '=', eventId).executeTakeFirstOrThrow();
    const work = await trx.selectFrom('teams as t').select('t.id').where('t.event_id', '=', eventId).where((eb) => eb.or([
      eb.exists(eb.selectFrom('games as g').select('g.id').whereRef('g.team_id', '=', 't.id')), eb.exists(eb.selectFrom('devlogs as d').select('d.id').whereRef('d.team_id', '=', 't.id')),
      eb.exists(eb.selectFrom('team_tasks as k').select('k.id').whereRef('k.team_id', '=', 't.id')), eb.exists(eb.selectFrom('support_requests as s').select('s.id').whereRef('s.team_id', '=', 't.id')),
    ])).limit(1).executeTakeFirst();
    if (work) throw conflict('teams_working', 'Takımlar çalışmaya başladığı için yeniden oluşturulamaz. Tek tek değişiklik yapabilirsin.');
    const exists = await trx.selectFrom('teams').select('id').where('event_id', '=', eventId).limit(1).executeTakeFirst();
    await this.assertUnlinked(trx, eventId);
    if (exists && e.jam_starts_at && e.jam_starts_at.getTime() <= Date.now()) throw conflict('jam_started', 'Yarışma başladıktan sonra takımlar yeniden oluşturulamaz.');
    return !!exists;
  }
  /** Takıma bağlı kayıtlar takımla birlikte silinmez; organizatöre neyin engel olduğu söylenir. */
  private async assertUnlinked(trx: Trx, eventId: string, teamId?: string) {
    const teams = () => trx.selectFrom('teams').select('id').where('event_id', '=', eventId).$if(!!teamId, (q) => q.where('id', '=', teamId!));
    const links = [['deadline_extensions', 'özel süre'], ['workspaces', 'çalışma alanı'], ['equipment_allocations', 'ekipman kaydı'], ['media_tags', 'paylaşım etiketi']] as const;
    for (const [table, label] of links) {
      if (await trx.selectFrom(table).select('team_id').where('team_id', 'in', teams()).limit(1).executeTakeFirst()) throw conflict('teams_in_use', `${teamId ? 'Takıma' : 'Takımlardan birine'} bağlı ${label} olduğu için ${teamId ? 'takım silinemez' : 'takımlar yeniden oluşturulamaz. Kişileri tek tek taşıyabilirsin'}.`);
    }
  }

  async apply(auth: Auth, eventId: string, generationId: string, reason: string | null | undefined, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const g = await trx.selectFrom('team_generations').selectAll().where('id', '=', generationId).where('event_id', '=', eventId).executeTakeFirst();
      if (!g) throw notFound('Takım önerisi bulunamadı.');
      if (g.applied_at) throw conflict('already_applied', 'Bu öneri zaten uygulandı.');
      const replacing = await this.assertReplaceable(trx, eventId);
      const rules = (await eventSettings(trx, eventId)).teams, made = g.rules as unknown as TeamSettings;
      if (rules.count !== made.count || rules.programmers !== made.programmers || rules.designers !== made.designers) throw conflict('stale', 'Öneriden sonra takım kuralları değişti. Yeni bir öneri oluştur.');
      if (replacing && (reason?.length ?? 0) < 5) throw invalid({ reason: 'Var olan takımların yerine geçecek, gerekçe yaz' });
      // Öneriden sonra biri ayrıldı veya katıldıysa liste artık geçerli değildir.
      const now = (await this.eligible(trx, eventId)).map((p) => `${p.userId}:${p.category}`).sort();
      const { teams } = g.proposal as unknown as { teams: ProposedTeam[] };
      const then = teams.flatMap((t) => t.members.map((m) => `${m.userId}:${m.category}`)).sort();
      if (now.join() !== then.join()) throw conflict('stale', 'Öneriden sonra katılımcı listesi değişti. Yeni bir öneri oluştur.');
      if (replacing) { await trx.deleteFrom('team_members').where('event_id', '=', eventId).execute(); await trx.deleteFrom('teams').where('event_id', '=', eventId).execute(); }
      for (const t of teams) {
        const { id } = await trx.insertInto('teams').values({ event_id: eventId, name: t.name, generation_id: g.id }).returning('id').executeTakeFirstOrThrow();
        await trx.insertInto('team_members').values(t.members.map((m) => ({ team_id: id, event_id: eventId, user_id: m.userId, category: m.category }))).execute();
      }
      await trx.updateTable('team_generations').set({ applied_at: new Date(), reason: reason ?? null }).where('id', '=', g.id).execute();
      await this.notify(trx, eventId, teams.flatMap((t) => t.members.map((m) => ({ userId: m.userId, team: t.name }))), g.id);
      await audit(trx, { actorId: auth.userId, action: 'teams.applied', eventId, entityType: 'team_generation', entityId: g.id, detail: { teams: teams.length, replacing, reason: reason ?? null }, ip });
    });
  }
  private async notify(trx: Trx, eventId: string, list: { userId: string; team: string }[], key: string) {
    const users = await trx.selectFrom('users').select(['id', 'email']).where('id', 'in', list.map((l) => l.userId)).execute();
    for (const l of list) await enqueueEmail(trx, { to: users.find((u) => u.id === l.userId)!.email, userId: l.userId, eventId, template: 'team_assigned', params: { takim: l.team }, dedupeKey: `team:${key}:${l.userId}` });
  }

  /** Gerekçeli elle değişiklik. teamId boşsa kişi takımsız kalır. Eski üyelik satırı silinmez, kapatılır. */
  async move(auth: Auth, eventId: string, userId: string, teamId: string | null, reason: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      const person = (await participants(trx, eventId)).find((p) => p.userId === userId);
      if (!person?.category) throw notFound('Kişi bu etkinliğin katılımcısı değil.');
      const team = teamId ? await trx.selectFrom('teams').select(['id', 'name']).where('id', '=', teamId).where('event_id', '=', eventId).executeTakeFirst() : null;
      if (teamId && !team) throw notFound('Takım bulunamadı.');
      const current = await trx.selectFrom('team_members').select(['id', 'team_id']).where('event_id', '=', eventId).where('user_id', '=', userId).where('left_at', 'is', null).executeTakeFirst();
      if ((current?.team_id ?? null) === teamId) throw conflict('no_change', 'Kişi zaten bu takımda.');
      if (current) {
        await trx.updateTable('team_members').set({ left_at: new Date(), change_reason: reason }).where('id', '=', current.id).execute();
        await trx.updateTable('team_tasks').set({ assignee_id: null }).where('team_id', '=', current.team_id).where('assignee_id', '=', userId).where('status', '<>', 'done').execute();
      }
      if (team) {
        const { id } = await trx.insertInto('team_members').values({ team_id: team.id, event_id: eventId, user_id: userId, category: person.category }).returning('id').executeTakeFirstOrThrow();
        if (e.status === 'published') await this.notify(trx, eventId, [{ userId, team: team.name }], id);
      }
      await audit(trx, { actorId: auth.userId, action: 'teams.member_moved', eventId, entityType: 'user', entityId: userId, detail: { from: current?.team_id ?? null, to: teamId, reason }, ip });
    });
  }
  async addTeam(auth: Auth, eventId: string, name: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const t = await trx.insertInto('teams').values({ event_id: eventId, name }).onConflict((oc) => oc.columns(['event_id', 'name']).doNothing()).returning('id').executeTakeFirst();
      if (!t) throw invalid({ name: 'Bu adda bir takım var' });
      await audit(trx, { actorId: auth.userId, action: 'teams.created', eventId, entityType: 'team', entityId: t.id, detail: { name }, ip });
    });
  }
  async removeTeam(auth: Auth, eventId: string, teamId: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const t = await trx.selectFrom('teams').select('name').where('id', '=', teamId).where('event_id', '=', eventId).executeTakeFirst();
      if (!t) throw notFound('Takım bulunamadı.');
      if (await trx.selectFrom('team_members').select('id').where('team_id', '=', teamId).limit(1).executeTakeFirst() || await trx.selectFrom('games').select('id').where('team_id', '=', teamId).executeTakeFirst()) throw conflict('not_empty', 'Yalnızca hiç üyesi olmamış takım silinebilir.');
      await this.assertUnlinked(trx, eventId, teamId);
      await trx.deleteFrom('teams').where('id', '=', teamId).execute();
      await audit(trx, { actorId: auth.userId, action: 'teams.removed', eventId, entityType: 'team', entityId: teamId, detail: { name: t.name }, ip });
    });
  }

  /** Katılımcı ayrılır (kendi isteğiyle) veya organizatör çıkarır. Rol silinince üyelik tetikleyiciyle kapanır. */
  async leave(auth: Auth, eventId: string, userId: string, reason: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const gone = await trx.updateTable('team_members').set({ change_reason: reason }).where('event_id', '=', eventId).where('user_id', '=', userId).where('left_at', 'is', null).returning('team_id').executeTakeFirst();
      const r = await trx.deleteFrom('role_assignments').where('event_id', '=', eventId).where('user_id', '=', userId).where('role', '=', 'participant').returning('id').executeTakeFirst();
      if (!r) throw notFound('Kişi bu etkinliğin katılımcısı değil.');
      if (gone) await trx.updateTable('team_tasks').set({ assignee_id: null }).where('team_id', '=', gone.team_id).where('assignee_id', '=', userId).where('status', '<>', 'done').execute();
      const a = await trx.selectFrom('applications').select(['id', 'status', 'category']).where('event_id', '=', eventId).where('user_id', '=', userId).executeTakeFirst();
      if (a?.status === 'accepted') {
        await trx.updateTable('invitations').set({ status: 'cancelled' }).where('application_id', '=', a.id).where('status', '=', 'confirmed').execute();
        await trx.updateTable('applications').set({ status: 'withdrawn' }).where('id', '=', a.id).execute();
        await trx.insertInto('selection_decisions').values({ application_id: a.id, from_status: 'accepted', to_status: 'withdrawn', is_manual: true, reason, decided_by: auth.userId }).execute();
        await inviteNext(trx, eventId, a.category);
      }
      await audit(trx, { actorId: auth.userId, action: 'participant.left', eventId, entityType: 'user', entityId: userId, detail: { self: auth.userId === userId, reason }, ip });
    });
  }
}
const toGeneration = (g: { id: string; created_at: Date; applied_at: Date | null; reason: string | null; rules: unknown; proposal: unknown; full_name: string | null }): Generation => ({ id: g.id, createdAt: g.created_at.toISOString(), createdBy: g.full_name, appliedAt: g.applied_at?.toISOString() ?? null, reason: g.reason, rules: g.rules as TeamSettings, ...(g.proposal as { teams: ProposedTeam[]; extras: number }) });
