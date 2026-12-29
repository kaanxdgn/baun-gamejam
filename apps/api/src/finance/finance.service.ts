import { Inject, Injectable } from '@nestjs/common';
import type { allocateSchema, Budget, budgetCategorySchema, budgetEntrySchema, cateringSchema, equipmentSchema, organizerTaskSchema, Resources, Sponsor, sponsorSchema, workspaceSchema } from '@gj/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, notFound } from '../common/errors';
import { DATABASE, type Database, type Trx } from '../db/database';
import { FilesService, type Upload } from '../files/files.service';
import { fileUrl } from '../jam/access';
import { notify } from '../mail/notices';
import { lockActiveEvent } from '../training/access';

type In<T extends z.ZodType> = z.infer<T>;
const kurus = (tl: number) => Math.round(tl * 100);
const tl = (k: unknown) => Number(k ?? 0) / 100;
const invalid = (field: string, message: string) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { [field]: message });
const isUnique = (e: unknown) => (e as { code?: string }).code === '23505';
const isReferenced = (e: unknown) => (e as { code?: string }).code === '23503';

/** Sponsorlar, bütçe, ekipman, çalışma alanı, ikram ve organizatör görevleri. Hepsi etkinlik kilidi altında yazılır ve denetim kaydına geçer. */
@Injectable()
export class FinanceService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  private write<T>(auth: Auth, eventId: string, action: string, ip: string, fn: (trx: Trx) => Promise<{ id: string; detail?: Record<string, unknown>; result?: T }>) {
    return this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const r = await fn(trx);
      await audit(trx, { actorId: auth.userId, action, eventId, entityId: r.id, entityType: action.split('.')[0], detail: r.detail, ip });
      return r.result;
    });
  }
  private async requireTeam(trx: Trx, eventId: string, teamId: string | null) {
    if (teamId && !(await trx.selectFrom('teams').select('id').where('id', '=', teamId).where('event_id', '=', eventId).executeTakeFirst())) throw invalid('teamId', 'Takım bulunamadı');
  }

  // ---- Sponsorlar ----
  async sponsors(eventId: string): Promise<Sponsor[]> {
    const rows = await this.db.selectFrom('sponsors as s').selectAll('s').select((eb) => eb.selectFrom('budget_entries as b').select((x) => x.fn.sum<string>('b.amount_kurus').as('n')).whereRef('b.sponsor_id', '=', 's.id').as('received')).where('s.event_id', '=', eventId).orderBy('s.sort_order').orderBy('s.name').execute();
    return rows.map((s) => ({ id: s.id, name: s.name, website: s.website, tier: s.tier, logoUrl: fileUrl(s.logo_file_id), cash: tl(s.cash_kurus), received: tl(s.received), inKind: s.in_kind }));
  }
  async saveSponsor(auth: Auth, eventId: string, id: string | null, s: In<typeof sponsorSchema>, ip: string) {
    const row = { name: s.name, website: s.website, tier: s.tier, cash_kurus: kurus(s.cash), in_kind: s.inKind };
    return this.write(auth, eventId, id ? 'sponsor.updated' : 'sponsor.added', ip, async (trx) => {
      if (await trx.selectFrom('sponsors').select('id').where('event_id', '=', eventId).where(sql<boolean>`lower(name) = lower(${s.name})`).where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').executeTakeFirst()) throw invalid('name', 'Bu adda bir sponsor var');
      const r = id ? await trx.updateTable('sponsors').set(row).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst()
        : await trx.insertInto('sponsors').values({ event_id: eventId, ...row, sort_order: sql`(SELECT coalesce(max(sort_order), 0) + 1 FROM sponsors WHERE event_id = ${eventId})` as never }).returning('id').executeTakeFirst();
      if (!r) throw notFound('Sponsor bulunamadı.');
      return { id: r.id, detail: { name: s.name, cash: s.cash }, result: { id: r.id } };
    });
  }
  async removeSponsor(auth: Auth, eventId: string, id: string, ip: string) {
    await this.write(auth, eventId, 'sponsor.removed', ip, async (trx) => {
      if (await trx.selectFrom('budget_entries').select('id').where('sponsor_id', '=', id).where('event_id', '=', eventId).limit(1).executeTakeFirst()) throw conflict('in_use', 'Bu sponsora bağlı gelir kaydı var. Önce o kaydı sil.');
      const r = await trx.deleteFrom('sponsors').where('id', '=', id).where('event_id', '=', eventId).returning(['name', 'logo_file_id']).executeTakeFirst();
      if (!r) throw notFound('Sponsor bulunamadı.');
      if (r.logo_file_id) await this.files.markDeleted(trx, r.logo_file_id);
      return { id, detail: { name: r.name } };
    });
  }
  async setLogo(auth: Auth, eventId: string, id: string, file: Upload, ip: string) {
    let old: string | null = null;
    await this.write(auth, eventId, 'sponsor.logo_changed', ip, async (trx) => {
      const s = await trx.selectFrom('sponsors').select('logo_file_id').where('id', '=', id).where('event_id', '=', eventId).executeTakeFirst();
      if (!s) throw notFound('Sponsor bulunamadı.');
      old = s.logo_file_id;
      return this.files.storeImage(trx, file, { ownerId: auth.userId, eventId, purpose: 'sponsor_logo', width: 480 }, async (fileId) => {
        await trx.updateTable('sponsors').set({ logo_file_id: fileId }).where('id', '=', id).execute();
        if (old) await this.files.markDeleted(trx, old);
        return { id };
      });
    });
    if (old) await this.files.purge(old);
  }

  // ---- Bütçe ----
  async budget(eventId: string): Promise<Budget> {
    const [cats, entries, staff, pledged] = await Promise.all([
      this.db.selectFrom('budget_categories as c').select(['c.id', 'c.name', 'c.planned_kurus', (eb) => eb.selectFrom('budget_entries as b').select((x) => x.fn.sum<string>('b.amount_kurus').as('n')).whereRef('b.category_id', '=', 'c.id').where('b.direction', '=', 'expense').as('spent')]).where('c.event_id', '=', eventId).orderBy('c.name').execute(),
      this.db.selectFrom('budget_entries as b').leftJoin('budget_categories as c', 'c.id', 'b.category_id').leftJoin('sponsors as s', 's.id', 'b.sponsor_id').innerJoin('users as u', 'u.id', 'b.created_by').selectAll('b').select(['c.name as category', 's.name as sponsor', 'u.full_name', sql<string>`to_char(b.occurred_on, 'YYYY-MM-DD')`.as('day')]).where('b.event_id', '=', eventId).orderBy('b.occurred_on', 'desc').orderBy('b.created_at', 'desc').execute(),
      // Onaylı hakediş kendi tutarıyla, onaysız olan bugünkü saatlik ücretle tahmin edilir.
      sql<{ approved: string | null; paid: string | null; estimated: string | null }>`
        SELECT sum(ea.amount_kurus) AS approved, sum(ea.amount_kurus) FILTER (WHERE ea.status = 'paid') AS paid,
          sum(round(coalesce(ea.actual_minutes, ea.planned_minutes) * coalesce(own.hourly_rate_kurus, gen.hourly_rate_kurus, 0) / 60.0)) FILTER (WHERE ea.status = 'draft' AND t.cancelled_at IS NULL) AS estimated
        FROM earnings ea JOIN trainings t ON t.id = ea.training_id
        LEFT JOIN fee_rates own ON own.event_id = t.event_id AND own.user_id = ea.user_id AND own.role = ea.role AND own.training_id = t.id
        LEFT JOIN fee_rates gen ON gen.event_id = t.event_id AND gen.user_id = ea.user_id AND gen.role = ea.role AND gen.training_id IS NULL WHERE t.event_id = ${eventId}`.execute(this.db),
      this.db.selectFrom('sponsors').select((eb) => eb.fn.sum<string>('cash_kurus').as('n')).where('event_id', '=', eventId).executeTakeFirstOrThrow(),
    ]);
    const sum = (d: string) => entries.filter((x) => x.direction === d).reduce((n, x) => n + Number(x.amount_kurus), 0);
    const approved = Number(staff.rows[0].approved ?? 0), income = sum('income'), expense = sum('expense') + approved;
    return {
      categories: cats.map((c) => ({ id: c.id, name: c.name, planned: tl(c.planned_kurus), spent: tl(c.spent) })),
      entries: entries.map((x) => ({ id: x.id, direction: x.direction as 'income' | 'expense', categoryId: x.category_id, category: x.category, sponsorId: x.sponsor_id, sponsor: x.sponsor, amount: tl(x.amount_kurus), description: x.description, occurredOn: x.day, createdBy: x.full_name })),
      instructors: { approved: tl(approved), paid: tl(staff.rows[0].paid), estimated: tl(staff.rows[0].estimated) }, income: tl(income), expense: tl(expense), balance: tl(income - expense), planned: tl(cats.reduce((n, c) => n + Number(c.planned_kurus), 0)), pledged: tl(pledged.n),
    };
  }
  async saveCategory(auth: Auth, eventId: string, id: string | null, c: In<typeof budgetCategorySchema>, ip: string) {
    const row = { name: c.name, planned_kurus: kurus(c.planned) };
    try {
      await this.write(auth, eventId, 'budget.category_saved', ip, async (trx) => {
        const r = id ? await trx.updateTable('budget_categories').set(row).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst() : await trx.insertInto('budget_categories').values({ event_id: eventId, ...row }).returning('id').executeTakeFirst();
        if (!r) throw notFound('Kategori bulunamadı.');
        return { id: r.id, detail: { ...c } };
      });
    } catch (e) { if (isUnique(e)) throw invalid('name', 'Bu adda bir kategori var'); throw e; }
  }
  async removeCategory(auth: Auth, eventId: string, id: string, ip: string) {
    try {
      await this.write(auth, eventId, 'budget.category_removed', ip, async (trx) => {
        const r = await trx.deleteFrom('budget_categories').where('id', '=', id).where('event_id', '=', eventId).returning('name').executeTakeFirst();
        if (!r) throw notFound('Kategori bulunamadı.');
        return { id, detail: { name: r.name } };
      });
    } catch (e) { if (isReferenced(e)) throw conflict('in_use', 'Bu kategoride kayıt var. Önce kayıtları başka kategoriye al.'); throw e; }
  }
  async saveEntry(auth: Auth, eventId: string, id: string | null, b: In<typeof budgetEntrySchema>, ip: string) {
    await this.write(auth, eventId, id ? 'budget.entry_updated' : 'budget.entry_added', ip, async (trx) => {
      if (b.categoryId && !(await trx.selectFrom('budget_categories').select('id').where('id', '=', b.categoryId).where('event_id', '=', eventId).executeTakeFirst())) throw invalid('categoryId', 'Kategori bulunamadı');
      if (b.sponsorId && !(await trx.selectFrom('sponsors').select('id').where('id', '=', b.sponsorId).where('event_id', '=', eventId).executeTakeFirst())) throw invalid('sponsorId', 'Sponsor bulunamadı');
      const row = { direction: b.direction, category_id: b.categoryId, sponsor_id: b.sponsorId, amount_kurus: kurus(b.amount), description: b.description, occurred_on: sql<Date>`${b.occurredOn}::date` };
      const old = id && (await trx.selectFrom('budget_entries').select(['amount_kurus', 'description']).where('id', '=', id).where('event_id', '=', eventId).forUpdate().executeTakeFirst());
      if (id && !old) throw notFound('Kayıt bulunamadı.');
      const r = id ? await trx.updateTable('budget_entries').set(row).where('id', '=', id).returning('id').executeTakeFirstOrThrow() : await trx.insertInto('budget_entries').values({ event_id: eventId, created_by: auth.userId, ...row }).returning('id').executeTakeFirstOrThrow();
      return { id: r.id, detail: { ...b, ...(old && { oldAmount: tl(old.amount_kurus) }) } };
    });
  }
  async removeEntry(auth: Auth, eventId: string, id: string, ip: string) {
    await this.write(auth, eventId, 'budget.entry_removed', ip, async (trx) => {
      const r = await trx.deleteFrom('budget_entries').where('id', '=', id).where('event_id', '=', eventId).returning(['amount_kurus', 'description', 'direction']).executeTakeFirst();
      if (!r) throw notFound('Kayıt bulunamadı.');
      return { id, detail: { amount: tl(r.amount_kurus), description: r.description, direction: r.direction } };
    });
  }

  // ---- Kaynaklar ve organizatör görevleri ----
  async resources(eventId: string): Promise<Resources> {
    const [ws, eq, alloc, food, tasks, teams, organizers] = await Promise.all([
      this.db.selectFrom('workspaces as w').leftJoin('teams as t', 't.id', 'w.team_id').selectAll('w').select('t.name as team').where('w.event_id', '=', eventId).orderBy('w.name').execute(),
      this.db.selectFrom('equipment').selectAll().where('event_id', '=', eventId).orderBy('name').orderBy('serial_no').execute(),
      this.db.selectFrom('equipment_allocations as a').innerJoin('equipment as q', 'q.id', 'a.equipment_id').leftJoin('teams as t', 't.id', 'a.team_id').leftJoin('workspaces as w', 'w.id', 'a.workspace_id').select(['a.equipment_id', 'a.allocated_at', 'a.returned_at', sql<string>`coalesce(t.name, w.name)`.as('holder')]).where('q.event_id', '=', eventId).orderBy('a.allocated_at', 'desc').execute(),
      this.db.selectFrom('catering_plans').selectAll().where('event_id', '=', eventId).orderBy('served_at').execute(),
      this.db.selectFrom('organizer_tasks as o').leftJoin('users as u', 'u.id', 'o.assignee_id').selectAll('o').select('u.full_name').where('o.event_id', '=', eventId).orderBy('o.due_at').orderBy('o.created_at').execute(),
      this.db.selectFrom('teams').select(['id', 'name']).where('event_id', '=', eventId).orderBy('name').execute(),
      this.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select(['u.id', 'u.full_name as name']).where('r.event_id', '=', eventId).where('r.role', '=', 'organizer').orderBy('u.full_name').execute(),
    ]);
    return {
      workspaces: ws.map((w) => ({ id: w.id, name: w.name, capacity: w.capacity, teamId: w.team_id, team: w.team })),
      equipment: eq.map((q) => { const list = alloc.filter((a) => a.equipment_id === q.id), now = list.find((a) => !a.returned_at); return { id: q.id, name: q.name, serialNo: q.serial_no, notes: q.notes, holder: now?.holder ?? null, since: now?.allocated_at.toISOString() ?? null, history: list.filter((a) => a.returned_at).map((a) => ({ holder: a.holder, from: a.allocated_at.toISOString(), to: a.returned_at!.toISOString() })) }; }),
      catering: food.map((f) => ({ id: f.id, servedAt: f.served_at.toISOString(), title: f.title, headcount: f.headcount, notes: f.notes })),
      tasks: tasks.map((o) => ({ id: o.id, title: o.title, description: o.description, assigneeId: o.assignee_id, assignee: o.full_name, dueAt: o.due_at?.toISOString() ?? null, status: o.status, overdue: o.status !== 'done' && !!o.due_at && o.due_at.getTime() < Date.now() })), teams, organizers,
    };
  }
  async saveWorkspace(auth: Auth, eventId: string, id: string | null, w: In<typeof workspaceSchema>, ip: string) {
    const row = { name: w.name, capacity: w.capacity, team_id: w.teamId };
    try {
      await this.write(auth, eventId, 'workspace.saved', ip, async (trx) => {
        await this.requireTeam(trx, eventId, w.teamId);
        const r = id ? await trx.updateTable('workspaces').set(row).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst() : await trx.insertInto('workspaces').values({ event_id: eventId, ...row }).returning('id').executeTakeFirst();
        if (!r) throw notFound('Çalışma alanı bulunamadı.');
        return { id: r.id, detail: { name: w.name } };
      });
    } catch (e) { if (isUnique(e)) throw (e as { constraint?: string }).constraint?.includes('team') ? invalid('teamId', 'Bu takımın zaten bir çalışma alanı var') : invalid('name', 'Bu adda bir çalışma alanı var'); throw e; }
  }
  async saveEquipment(auth: Auth, eventId: string, id: string | null, q: In<typeof equipmentSchema>, ip: string) {
    const row = { name: q.name, serial_no: q.serialNo, notes: q.notes };
    try {
      await this.write(auth, eventId, 'equipment.saved', ip, async (trx) => {
        const r = id ? await trx.updateTable('equipment').set(row).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst() : await trx.insertInto('equipment').values({ event_id: eventId, ...row }).returning('id').executeTakeFirst();
        if (!r) throw notFound('Ekipman bulunamadı.');
        return { id: r.id, detail: { name: q.name, serialNo: q.serialNo } };
      });
    } catch (e) { if (isUnique(e)) throw invalid('serialNo', 'Bu demirbaş numarası kayıtlı'); throw e; }
  }
  /** Ekipman aynı anda tek yerde olabilir; önceki tahsis kapanmadan yenisi açılamaz (kısmi benzersiz dizin). */
  async allocate(auth: Auth, eventId: string, id: string, a: In<typeof allocateSchema> | null, ip: string) {
    await this.write(auth, eventId, a ? 'equipment.allocated' : 'equipment.returned', ip, async (trx) => {
      if (!(await trx.selectFrom('equipment').select('id').where('id', '=', id).where('event_id', '=', eventId).forUpdate().executeTakeFirst())) throw notFound('Ekipman bulunamadı.');
      const open = await trx.selectFrom('equipment_allocations').select('id').where('equipment_id', '=', id).where('returned_at', 'is', null).executeTakeFirst();
      if (!a) {
        if (!open) throw conflict('not_allocated', 'Bu ekipman zaten boşta.');
        await trx.updateTable('equipment_allocations').set({ returned_at: new Date() }).where('id', '=', open.id).execute();
        return { id };
      }
      if (open) throw conflict('allocated', 'Bu ekipman kullanımda. Önce geri alındığını işaretle.');
      await this.requireTeam(trx, eventId, a.teamId);
      if (a.workspaceId && !(await trx.selectFrom('workspaces').select('id').where('id', '=', a.workspaceId).where('event_id', '=', eventId).executeTakeFirst())) throw invalid('workspaceId', 'Çalışma alanı bulunamadı');
      await trx.insertInto('equipment_allocations').values({ equipment_id: id, team_id: a.teamId, workspace_id: a.workspaceId }).execute();
      return { id, detail: { ...a } };
    });
  }
  async saveCatering(auth: Auth, eventId: string, id: string | null, c: In<typeof cateringSchema>, ip: string) {
    const row = { served_at: c.servedAt, title: c.title, headcount: c.headcount, notes: c.notes };
    await this.write(auth, eventId, 'catering.saved', ip, async (trx) => {
      const r = id ? await trx.updateTable('catering_plans').set(row).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst() : await trx.insertInto('catering_plans').values({ event_id: eventId, ...row }).returning('id').executeTakeFirst();
      if (!r) throw notFound('Kayıt bulunamadı.');
      return { id: r.id, detail: { title: c.title } };
    });
  }
  async saveTask(auth: Auth, eventId: string, id: string | null, t: In<typeof organizerTaskSchema>, ip: string) {
    const row = { title: t.title, description: t.description, assignee_id: t.assigneeId, due_at: t.dueAt, status: t.status };
    await this.write(auth, eventId, 'organizer_task.saved', ip, async (trx) => {
      if (t.assigneeId && !(await trx.selectFrom('role_assignments').select('id').where('event_id', '=', eventId).where('role', '=', 'organizer').where('user_id', '=', t.assigneeId).executeTakeFirst())) throw invalid('assigneeId', 'Görev yalnızca bu etkinliğin organizatörüne verilebilir');
      const old = id ? await trx.selectFrom('organizer_tasks').select('assignee_id').where('id', '=', id).where('event_id', '=', eventId).executeTakeFirst() : null;
      if (id && !old) throw notFound('Görev bulunamadı.');
      const r = id ? await trx.updateTable('organizer_tasks').set(row).where('id', '=', id).returning('id').executeTakeFirstOrThrow() : await trx.insertInto('organizer_tasks').values({ event_id: eventId, created_by: auth.userId, ...row }).returning('id').executeTakeFirstOrThrow();
      if (t.assigneeId && t.assigneeId !== auth.userId && t.assigneeId !== old?.assignee_id) await notify(trx, { userIds: [t.assigneeId], eventId, kind: 'organizer_task', title: `Sana bir görev verildi: ${t.title}`, body: t.description, link: `/panel/etkinlik/${eventId}?bolum=kaynaklar` });
      return { id: r.id, detail: { title: t.title, status: t.status } };
    });
  }
  async removeResource(auth: Auth, eventId: string, kind: 'workspaces' | 'equipment' | 'catering_plans' | 'organizer_tasks', id: string, ip: string) {
    const name = { workspaces: 'workspace', equipment: 'equipment', catering_plans: 'catering', organizer_tasks: 'organizer_task' }[kind];
    try {
      await this.write(auth, eventId, `${name}.removed`, ip, async (trx) => {
        if (kind === 'equipment' && (await trx.selectFrom('equipment_allocations as a').innerJoin('equipment as q', 'q.id', 'a.equipment_id').select('a.id').where('q.id', '=', id).where('q.event_id', '=', eventId).where('a.returned_at', 'is', null).executeTakeFirst())) throw conflict('allocated', 'Bu ekipman kullanımda. Önce geri alındığını işaretle.');
        const r = await trx.deleteFrom(kind).where('id', '=', id).where('event_id', '=', eventId).returning('id').executeTakeFirst();
        if (!r) throw notFound('Kayıt bulunamadı.');
        return { id };
      });
    } catch (e) { if (isReferenced(e)) throw conflict('in_use', 'Bu alanda ekipman kaydı var, silinemez.'); throw e; }
  }
}
