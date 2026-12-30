import { Inject, Injectable } from '@nestjs/common';
import { type assignRoleSchema, type createEventSchema, DEFAULT_FIELDS, eventPhase, type EventSettings, type eventStatusSchema, type EventSummary, type EventTheme, type ManagedEvent, type PublicEvent, type RoleRow, type UpdateEvent } from '@gj/shared';
import { type Selectable, sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, isAdmin, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { AppError, badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import type { Events, EventThemes } from '../db/types';
import { requireExtendable } from '../jam/access';
import { writeFields } from './config.service';
import { type ArchiveQuery, readRecord, searchArchive } from './record';
import { slugify } from './slug';

const iso = (d: Date | null) => d?.toISOString() ?? null;

const fileUrl = (id: string | null) => (id ? `/api/public/files/${id}` : null);
const settingsOf = (e: Selectable<Events>) => e.settings as unknown as EventSettings;
/** Görünürlük ayarı kapalı bilgi yanıta hiç eklenmez; arayüzde gizlemek yetmez. */
function hideQuota(e: Selectable<Events>, s: EventSummary): EventSummary { return settingsOf(e).visibility.quota ? s : { ...s, programmerQuota: null, designerQuota: null }; }

function toTheme(t: Selectable<EventThemes>): EventTheme {
  return { colorPrimary: t.color_primary, colorAccent: t.color_accent, colorSurface: t.color_surface, colorText: t.color_text, fontHeading: t.font_heading, fontBody: t.font_body, layout: t.layout as string[], logoUrl: fileUrl(t.logo_file_id), coverUrl: fileUrl(t.cover_file_id), backgroundUrl: fileUrl(t.background_file_id) };
}
function toSummary(e: Selectable<Events>, theme: EventTheme): EventSummary {
  return {
    id: e.id, slug: e.slug, name: e.name, year: e.year, tagline: e.tagline, location: e.location, status: e.status,
    applicationStartsAt: iso(e.application_starts_at), applicationEndsAt: iso(e.application_ends_at), confirmationDeadline: iso(e.confirmation_deadline),
    trainingStartsAt: iso(e.training_starts_at), trainingEndsAt: iso(e.training_ends_at), jamStartsAt: iso(e.jam_starts_at), jamEndsAt: iso(e.jam_ends_at), resultsAt: iso(e.results_at),
    programmerQuota: e.programmer_quota, designerQuota: e.designer_quota, theme,
  };
}

@Injectable()
export class EventsService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private async withThemes(events: Selectable<Events>[]): Promise<EventSummary[]> {
    if (!events.length) return [];
    const themes = await this.db.selectFrom('event_themes').selectAll().where('event_id', 'in', events.map((e) => e.id)).execute();
    const byId = new Map(themes.map((t) => [t.event_id, toTheme(t)]));
    return events.map((e) => toSummary(e, byId.get(e.id)!));
  }

  async listPublic() {
    const events = await this.db.selectFrom('events').selectAll().where('status', 'in', ['published', 'archived']).orderBy('year', 'desc').orderBy('created_at', 'desc').limit(200).execute();
    return (await this.withThemes(events)).map((s, i) => hideQuota(events[i], s));
  }

  /** Taslak etkinlik ziyaretçiye "yok" görünür; organizatör aynı adreste ön izler. */
  async getPublic(slug: string, auth?: Auth): Promise<PublicEvent> {
    const e = await this.db.selectFrom('events').selectAll().where('slug', '=', slug).executeTakeFirst();
    const canPreview = e && auth && (isAdmin(auth) || rolesIn(auth, e.id).includes('organizer'));
    if (!e || (e.status === 'draft' && !canPreview)) throw notFound('Etkinlik bulunamadı.');
    const [[summary], faqs, people] = await Promise.all([
      this.withThemes([e]),
      this.db.selectFrom('event_faqs').select(['question', 'answer']).where('event_id', '=', e.id).orderBy('sort_order').execute(),
      this.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select(['u.full_name as fullName', 'r.role'])
        .where('r.event_id', '=', e.id).where('r.role', 'in', ['organizer', 'instructor', 'assistant_instructor', 'jury']).orderBy('u.full_name').execute(),
    ]);
    const [jamTheme, games] = await Promise.all([
      this.db.selectFrom('jam_themes').select(['title', 'description']).where('event_id', '=', e.id).where('reveal_at', '<=', new Date()).executeTakeFirst(),
      this.db.selectFrom('games').select((eb) => eb.fn.countAll<string>().as('n')).where('event_id', '=', e.id).where('published_at', 'is not', null).executeTakeFirstOrThrow(),
    ]);
    const [sponsors, record] = await Promise.all([
      this.db.selectFrom('sponsors').select(['name', 'website', 'tier', 'logo_file_id']).where('event_id', '=', e.id).orderBy('sort_order').orderBy('name').execute(), readRecord(this.db, e),
    ]);
    const { visibility } = settingsOf(e);
    const layout = visibility.schedule ? summary.theme.layout : summary.theme.layout.filter((b) => b !== 'schedule');
    return { ...hideQuota(e, summary), theme: { ...summary.theme, layout }, description: e.description, rules: e.rules, contactEmail: e.contact_email, contactPhone: e.contact_phone, faqs, people: visibility.people ? people : [], jamTheme: jamTheme ?? null, gameCount: Number(games.n), resultsPublished: !!e.results_finalized_at && !!e.results_at && e.results_at.getTime() <= Date.now(), sponsors: sponsors.map((s) => ({ name: s.name, website: s.website, tier: s.tier, logoUrl: fileUrl(s.logo_file_id) })), record };
  }
  archive(q: ArchiveQuery) { return searchArchive(this.db, q); }

  async listManaged(auth: Auth) {
    let q = this.db.selectFrom('events').selectAll().orderBy('year', 'desc').orderBy('created_at', 'desc').limit(200);
    if (!isAdmin(auth)) {
      const ids = auth.roles.filter((r) => r.eventId && ['organizer', 'instructor', 'assistant_instructor', 'jury'].includes(r.role)).map((r) => r.eventId!);
      if (!ids.length) return [];
      q = q.where('id', 'in', ids);
    }
    return this.withThemes(await q.execute());
  }

  async getManaged(auth: Auth, id: string): Promise<ManagedEvent> {
    const e = await this.db.selectFrom('events').selectAll().where('id', '=', id).executeTakeFirst();
    if (!e) throw forbidden();
    const [summary] = await this.withThemes([e]);
    const myRoles = rolesIn(auth, id);
    const faqs = await this.db.selectFrom('event_faqs').select(['question', 'answer']).where('event_id', '=', id).orderBy('sort_order').execute();
    return { ...summary, settings: settingsOf(e), faqs, description: e.description, rules: e.rules, contactEmail: e.contact_email, contactPhone: e.contact_phone, version: e.version, myRoles, canManage: isAdmin(auth) || myRoles.includes('organizer') };
  }

  async create(auth: Auth, input: z.infer<typeof createEventSchema>, ip?: string) {
    return this.db.transaction().execute(async (trx) => {
      const source = input.copyFromId ? await trx.selectFrom('events').selectAll().where('id', '=', input.copyFromId).executeTakeFirst() : undefined;
      if (input.copyFromId && !source) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { copyFromId: 'Kopyalanacak etkinlik bulunamadı' });
      const created = await trx.insertInto('events').values({
        slug: await this.freeSlug(trx, `${slugify(input.name)}-${input.year}`), name: input.name, year: input.year, created_by: auth.userId,
        ...(source && {
          copied_from: source.id, tagline: source.tagline, description: source.description, location: source.location, rules: source.rules,
          contact_email: source.contact_email, contact_phone: source.contact_phone, programmer_quota: source.programmer_quota,
          designer_quota: source.designer_quota, settings: JSON.stringify(withoutDates(settingsOf(source))),
        }),
      }).returning(['id', 'slug']).executeTakeFirstOrThrow();
      if (source) await this.copyConfiguration(trx, source.id, created.id);
      else {
        await trx.insertInto('event_themes').values({ event_id: created.id }).execute();
        await writeFields(trx, created.id, DEFAULT_FIELDS);
      }
      await audit(trx, { actorId: auth.userId, action: 'event.created', eventId: created.id, entityType: 'event', entityId: created.id, detail: { name: input.name, copiedFrom: source?.id ?? null }, ip });
      return created;
    });
  }

  /** Aynı adla eş zamanlı açılan etkinlikler sıraya girer; ikisi aynı adresi seçemez. */
  private async freeSlug(trx: Trx, base: string) {
    await sql`SELECT pg_advisory_xact_lock(hashtext('event-slug'))`.execute(trx);
    const taken = new Set((await trx.selectFrom('events').select('slug').where('slug', 'like', `${base}%`).execute()).map((r) => r.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    return slug;
  }

  /** Ayarlar yeni satırlara kopyalanır, paylaşılmaz. Tarihler, kişiler ve başvurular kopyalanmaz. */
  private async copyConfiguration(trx: Trx, from: string, to: string) {
    const { updated_at: _, layout, ...theme } = await trx.selectFrom('event_themes').selectAll().where('event_id', '=', from).executeTakeFirstOrThrow();
    await trx.insertInto('event_themes').values({ ...theme, event_id: to, layout: JSON.stringify(layout) }).execute();
    await trx.insertInto('event_faqs').columns(['event_id', 'question', 'answer', 'sort_order'])
      .expression((eb) => eb.selectFrom('event_faqs').select([eb.val(to).$castTo<string>().as('event_id'), 'question', 'answer', 'sort_order']).where('event_id', '=', from)).execute();
    await trx.insertInto('application_fields').columns(['event_id', 'key', 'label', 'field_type', 'options', 'is_required', 'is_enabled', 'sort_order'])
      .expression((eb) => eb.selectFrom('application_fields').select([eb.val(to).$castTo<string>().as('event_id'), 'key', 'label', 'field_type', 'options', 'is_required', 'is_enabled', 'sort_order']).where('event_id', '=', from)).execute();
    await trx.insertInto('evaluation_criteria').columns(['event_id', 'scope', 'name', 'description', 'min_score', 'max_score', 'weight', 'sort_order'])
      .expression((eb) => eb.selectFrom('evaluation_criteria').select([eb.val(to).$castTo<string>().as('event_id'), 'scope', 'name', 'description', 'min_score', 'max_score', 'weight', 'sort_order']).where('event_id', '=', from)).execute();
    await trx.insertInto('certificate_templates').columns(['event_id', 'kind', 'title', 'body', 'conditions', 'design'])
      .expression((eb) => eb.selectFrom('certificate_templates').select([eb.val(to).$castTo<string>().as('event_id'), 'kind', 'title', 'body', 'conditions', 'design']).where('event_id', '=', from)).execute();
  }

  /** version eşleşmezse başka bir organizatör araya girmiştir; onun değişikliği ezilmez. */
  async update(auth: Auth, id: string, v: UpdateEvent, ip?: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await this.lock(trx, id);
      if (e.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
      if (e.version !== v.version) throw conflict('stale', 'Bu etkinliği sen düzenlerken başka biri değiştirdi. Sayfayı yenileyip tekrar dene.');
      const next = {
        name: v.name, year: v.year, tagline: v.tagline, description: v.description, location: v.location, contact_email: v.contactEmail, contact_phone: v.contactPhone, rules: v.rules,
        application_starts_at: v.applicationStartsAt, application_ends_at: v.applicationEndsAt, confirmation_deadline: v.confirmationDeadline,
        training_starts_at: v.trainingStartsAt, training_ends_at: v.trainingEndsAt, jam_starts_at: v.jamStartsAt, jam_ends_at: v.jamEndsAt, results_at: v.resultsAt,
        programmer_quota: v.programmerQuota, designer_quota: v.designerQuota,
      };
      if (e.status === 'published') this.assertPublishable({ ...e, ...next });
      if (e.jam_ends_at && v.jamEndsAt && Date.parse(v.jamEndsAt) > e.jam_ends_at.getTime()) await requireExtendable(trx, id, null);
      const accepted = await trx.selectFrom('applications').select(['category', (eb) => eb.fn.countAll<string>().as('n')]).where('event_id', '=', id).where('status', '=', 'accepted').groupBy('category').execute();
      for (const a of accepted) {
        const [quota, field] = a.category === 'programmer' ? [v.programmerQuota, 'programmerQuota'] : [v.designerQuota, 'designerQuota'];
        if (quota < Number(a.n)) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { [field]: `${a.n} kişi kabul edildi, kontenjan bundan az olamaz` });
      }
      const same = (a: unknown, b: unknown) => (a instanceof Date ? a.getTime() === (b ? Date.parse(String(b)) : NaN) : a === b);
      const changed = Object.keys(next).filter((k) => !same(e[k as keyof typeof e], next[k as keyof typeof next]));
      await trx.updateTable('events').set({ ...next, version: e.version + 1 }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'event.updated', eventId: id, entityType: 'event', entityId: id, detail: { changed }, ip });
    });
  }

  async setStatus(auth: Auth, id: string, input: z.infer<typeof eventStatusSchema>, ip?: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await this.lock(trx, id);
      const step = `${e.status}>${input.status}`;
      if (step === 'draft>published') this.assertPublishable(e);
      else if (step === 'published>draft') {
        if (await trx.selectFrom('applications').select('id').where('event_id', '=', id).limit(1).executeTakeFirst())
          throw conflict('has_applications', 'Başvuru alınmış etkinlik taslağa çevrilemez.');
      } else if (step === 'published>archived') {
        if (eventPhase({ ...toDates(e) }) !== 'finished') throw conflict('not_finished', 'Etkinlik, sonuçlar açıklandıktan sonra arşivlenebilir.');
      } else if (step === 'archived>published') {
        if (!isAdmin(auth)) throw forbidden('Arşivden yalnızca sistem yöneticisi çıkarabilir.');
        if ((input.reason?.length ?? 0) < 5) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { reason: 'En az 5 karakterlik bir gerekçe yaz' });
      } else throw conflict('invalid_transition', 'Etkinlik bu duruma geçirilemez.');
      await trx.updateTable('events').set({
        status: input.status, version: e.version + 1,
        ...(input.status === 'published' && !e.published_at && { published_at: new Date() }),
        archived_at: input.status === 'archived' ? new Date() : null,
      }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'event.status_changed', eventId: id, entityType: 'event', entityId: id, detail: { from: e.status, to: input.status, reason: input.reason ?? null }, ip });
    });
  }

  private assertPublishable(e: Record<string, unknown>) {
    const required: Record<string, [string, string]> = {
      description: ['description', 'Açıklama gerekli'], location: ['location', 'Konum gerekli'], contact_email: ['contactEmail', 'İletişim e-postası gerekli'], rules: ['rules', 'Kurallar gerekli'],
      application_starts_at: ['applicationStartsAt', 'Başvuru başlangıcı gerekli'], application_ends_at: ['applicationEndsAt', 'Başvuru bitişi gerekli'],
      training_starts_at: ['trainingStartsAt', 'Eğitim başlangıcı gerekli'], training_ends_at: ['trainingEndsAt', 'Eğitim bitişi gerekli'],
      jam_starts_at: ['jamStartsAt', 'Yarışma başlangıcı gerekli'], jam_ends_at: ['jamEndsAt', 'Yarışma bitişi gerekli'], results_at: ['resultsAt', 'Sonuç tarihi gerekli'],
    };
    const fields: Record<string, string> = {};
    for (const [col, [field, msg]] of Object.entries(required)) if (!e[col]) fields[field] = msg;
    if (!Number(e.programmer_quota) && !Number(e.designer_quota)) fields.programmerQuota = 'En az bir kontenjan gerekli';
    if (Object.keys(fields).length) throw badRequest('incomplete', 'Yayındaki etkinlikte bu bilgiler boş olamaz.', fields);
  }

  private async lock(trx: Trx, id: string) {
    const e = await trx.selectFrom('events').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
    if (!e) throw forbidden();
    return e;
  }

  async listRoles(eventId: string): Promise<RoleRow[]> {
    const rows = await this.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id')
      .select(['r.id', 'u.id as userId', 'u.full_name as fullName', 'u.email', 'r.role', 'r.created_at']).where('r.event_id', '=', eventId)
      .where('r.role', 'in', ['organizer', 'instructor', 'assistant_instructor', 'jury']).orderBy('r.role').orderBy('u.full_name').execute();
    return rows.map(({ created_at, ...r }) => ({ ...r, createdAt: created_at.toISOString() }));
  }

  async assignRole(auth: Auth, eventId: string, input: z.infer<typeof assignRoleSchema>, ip?: string) {
    if (input.role === 'organizer' && !isAdmin(auth)) throw forbidden('Organizatörü yalnızca sistem yöneticisi atayabilir.');
    await this.db.transaction().execute(async (trx) => {
      if ((await this.lock(trx, eventId)).status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
      const user = await trx.selectFrom('users').select('id').where('email', '=', input.email).where('status', '<>', 'disabled').executeTakeFirst();
      if (!user) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { email: 'Bu e-postayla açık bir hesap yok. Önce sistem yöneticisi hesap açmalı.' });
      const row = await trx.insertInto('role_assignments').values({ user_id: user.id, role: input.role, event_id: eventId, granted_by: auth.userId })
        .onConflict((oc) => oc.columns(['user_id', 'role', 'event_id']).doNothing()).returning('id').executeTakeFirst();
      if (!row) throw conflict('duplicate', 'Bu kişi bu rolü zaten taşıyor.');
      await audit(trx, { actorId: auth.userId, action: 'role.granted', eventId, entityType: 'user', entityId: user.id, detail: { role: input.role }, ip });
    });
  }

  async removeRole(auth: Auth, eventId: string, roleId: string, ip?: string) {
    await this.db.transaction().execute(async (trx) => {
      // Etkinlik satırı kilitlenir: iki organizatör aynı anda silinip etkinlik sahipsiz kalamaz.
      const e = await this.lock(trx, eventId);
      if (e.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
      const r = await trx.selectFrom('role_assignments').selectAll().where('id', '=', roleId).where('event_id', '=', eventId).executeTakeFirst();
      if (!r) throw notFound('Rol kaydı bulunamadı.');
      if (r.role === 'participant' || r.role === 'applicant') throw new AppError(409, 'managed_role', 'Bu rol başvuru sürecinden yönetilir.');
      if (r.role === 'organizer') {
        if (!isAdmin(auth)) throw forbidden('Organizatörü yalnızca sistem yöneticisi çıkarabilir.');
        if (e.status === 'published' && (await otherOrganizers(trx, eventId, r.user_id)) < 1) throw conflict('last_organizer', 'Yayındaki etkinliğin en az bir organizatörü olmalı.');
      }
      await trx.deleteFrom('role_assignments').where('id', '=', roleId).execute();
      await audit(trx, { actorId: auth.userId, action: 'role.revoked', eventId, entityType: 'user', entityId: r.user_id, detail: { role: r.role }, ip });
    });
  }
}

/** Kurallar kopyalanır, geçen yılın tarihleri kopyalanmaz; yoksa yaratıcı girdiler yeni etkinlikte baştan kapalı olur. */
const withoutDates = (s: EventSettings): EventSettings => ({ ...s, creative: { ...s.creative, deadline: null }, voting: { ...s.voting, enabled: false, startsAt: null, endsAt: null } });
const toDates = (e: Selectable<Events>) => ({
  applicationStartsAt: iso(e.application_starts_at), applicationEndsAt: iso(e.application_ends_at), trainingStartsAt: iso(e.training_starts_at),
  jamStartsAt: iso(e.jam_starts_at), jamEndsAt: iso(e.jam_ends_at), resultsAt: iso(e.results_at),
});
/** Hesabı kapatılmış organizatör etkinliği yönetemez, sayılmaz. */
async function otherOrganizers(db: Queryable, eventId: string, exceptId: string) {
  const r = await db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').select((eb) => eb.fn.countAll<string>().as('n')).where('r.event_id', '=', eventId).where('r.role', '=', 'organizer').where('u.id', '<>', exceptId).where('u.status', '<>', 'disabled').executeTakeFirstOrThrow();
  return Number(r.n);
}
