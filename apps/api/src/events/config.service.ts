import { Inject, Injectable } from '@nestjs/common';
import type { Criterion, criteriaSchema, EventSettings, faqsSchema, fieldsSchema, FormField, ImageSlot, ThemeInput } from '@gj/shared';
import type { z } from 'zod';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { conflict, forbidden } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { FilesService, type Upload } from '../files/files.service';

const SLOTS = { logo: { column: 'logo_file_id', width: 512 }, cover: { column: 'cover_file_id', width: 1920 }, background: { column: 'background_file_id', width: 1920 } } as const;

export async function readFields(db: Queryable, eventId: string): Promise<FormField[]> {
  const rows = await db.selectFrom('application_fields').selectAll().where('event_id', '=', eventId).orderBy('sort_order').execute();
  return rows.map((f) => ({ key: f.key, label: f.label, fieldType: f.field_type as FormField['fieldType'], options: f.options as string[], isRequired: f.is_required, isEnabled: f.is_enabled }));
}
export async function writeFields(db: Queryable, eventId: string, fields: FormField[]) {
  await db.deleteFrom('application_fields').where('event_id', '=', eventId).execute();
  if (fields.length) await db.insertInto('application_fields').values(fields.map((f, i) => ({ event_id: eventId, key: f.key, label: f.label, field_type: f.fieldType, options: JSON.stringify(f.options), is_required: f.isRequired, is_enabled: f.isEnabled, sort_order: i }))).execute();
}
export async function readCriteria(db: Queryable, eventId: string, scope: 'application' | 'jury'): Promise<Criterion[]> {
  const rows = await db.selectFrom('evaluation_criteria').selectAll().where('event_id', '=', eventId).where('scope', '=', scope).orderBy('sort_order').execute();
  return rows.map((c) => ({ id: c.id, name: c.name, description: c.description, minScore: Number(c.min_score), maxScore: Number(c.max_score), weight: Number(c.weight) }));
}

/** Etkinliğin yapılandırması: tema, görseller, sorular, kriterler ve seçim ayarları. */
@Injectable()
export class EventConfigService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  private edit<T>(auth: Auth, eventId: string, action: string, detail: Record<string, unknown>, ip: string, fn: (trx: Trx) => Promise<T>) {
    return this.db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('events').select('status').where('id', '=', eventId).forUpdate().executeTakeFirst();
      if (!e) throw forbidden();
      if (e.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
      const result = await fn(trx);
      await audit(trx, { actorId: auth.userId, action, eventId, entityType: 'event', entityId: eventId, detail, ip });
      return result;
    });
  }

  saveTheme(auth: Auth, id: string, t: ThemeInput, ip: string) {
    return this.edit(auth, id, 'event.theme_updated', {}, ip, async (trx) => {
      await trx.updateTable('event_themes').set({ color_primary: t.colorPrimary, color_accent: t.colorAccent, color_surface: t.colorSurface, color_text: t.colorText, font_heading: t.fontHeading, font_body: t.fontBody, layout: JSON.stringify(t.layout) }).where('event_id', '=', id).execute();
    });
  }

  async setImage(auth: Auth, id: string, slot: ImageSlot, up: Upload | null, ip: string) {
    const { column, width } = SLOTS[slot];
    const old = await this.edit(auth, id, 'event.image_changed', { slot, removed: !up }, ip, async (trx) => {
      const row = await trx.selectFrom('event_themes').select(column).where('event_id', '=', id).executeTakeFirstOrThrow();
      const previous = (row as Record<string, string | null>)[column];
      const set = (fileId: string | null) => trx.updateTable('event_themes').set({ [column]: fileId }).where('event_id', '=', id).execute();
      if (up) await this.files.storeImage(trx, up, { ownerId: auth.userId, eventId: id, purpose: `theme_${slot}`, width }, set); else await set(null);
      if (!previous) return null;
      // Kopyalanan etkinlik aynı görseli kullanıyor olabilir. Başka tema kullanıyorsa dosya silinmez.
      const shared = await trx.selectFrom('event_themes').select('event_id').where((eb) => eb.or([eb('logo_file_id', '=', previous), eb('cover_file_id', '=', previous), eb('background_file_id', '=', previous)])).executeTakeFirst();
      if (shared) return null;
      await this.files.markDeleted(trx, previous);
      return previous;
    });
    if (old) await this.files.purge(old);
  }

  saveFaqs(auth: Auth, id: string, { faqs }: z.infer<typeof faqsSchema>, ip: string) {
    return this.edit(auth, id, 'event.faqs_updated', { count: faqs.length }, ip, async (trx) => {
      await trx.deleteFrom('event_faqs').where('event_id', '=', id).execute();
      if (faqs.length) await trx.insertInto('event_faqs').values(faqs.map((f, i) => ({ event_id: id, ...f, sort_order: i }))).execute();
    });
  }
  saveSettings(auth: Auth, id: string, s: EventSettings, ip: string) {
    return this.edit(auth, id, 'event.settings_updated', s, ip, async (trx) => {
      const current = await trx.selectFrom('events').select('settings').where('id', '=', id).executeTakeFirstOrThrow();
      await trx.updateTable('events').set({ settings: JSON.stringify({ ...(current.settings as object), ...s }) }).where('id', '=', id).execute();
    });
  }
  getFields(id: string) { return readFields(this.db, id); }
  saveFields(auth: Auth, id: string, { fields }: z.infer<typeof fieldsSchema>, ip: string) {
    return this.edit(auth, id, 'event.form_updated', { count: fields.length }, ip, (trx) => writeFields(trx, id, fields));
  }
  getCriteria(id: string, scope: 'application' | 'jury') { return readCriteria(this.db, id, scope); }
  saveCriteria(auth: Auth, id: string, scope: 'application' | 'jury', { criteria }: z.infer<typeof criteriaSchema>, ip: string) {
    return this.edit(auth, id, 'event.criteria_updated', { scope, weights: Object.fromEntries(criteria.map((c) => [c.name, c.weight])) }, ip, async (trx) => {
      const used = scope === 'application'
        ? await trx.selectFrom('application_reviews as r').innerJoin('applications as a', 'a.id', 'r.application_id').select('r.id').where('a.event_id', '=', id).limit(1).executeTakeFirst()
        : await trx.selectFrom('jury_evaluations').select('id').where('event_id', '=', id).limit(1).executeTakeFirst();
      if (used) throw conflict('criteria_in_use', 'Puanlama başladığı için kriterler değiştirilemez.');
      // Kriter ödülleri kritere bağlıdır; satırlar yenilenirken bağ, kriterin adıyla yeniden kurulur.
      const linked = scope === 'jury' ? await trx.selectFrom('awards as a').innerJoin('evaluation_criteria as c', 'c.id', 'a.criterion_id').select(['a.id', 'a.name', 'c.name as criterion']).where('a.event_id', '=', id).execute() : [];
      const lost = linked.find((a) => !criteria.some((c) => c.name === a.criterion));
      if (lost) throw conflict('criterion_in_award', `“${lost.name}” ödülü “${lost.criterion}” kriterine bağlı. Kriteri silmeden veya adını değiştirmeden önce ödülü kaldır.`);
      if (linked.length) await trx.updateTable('awards').set({ criterion_id: null }).where('id', 'in', linked.map((a) => a.id)).execute();
      await trx.deleteFrom('evaluation_criteria').where('event_id', '=', id).where('scope', '=', scope).execute();
      await trx.insertInto('evaluation_criteria').values(criteria.map((c, i) => ({ event_id: id, scope, name: c.name, description: c.description, min_score: c.minScore, max_score: c.maxScore, weight: c.weight, sort_order: i }))).execute();
      for (const a of linked) await trx.updateTable('awards').set((eb) => ({ criterion_id: eb.selectFrom('evaluation_criteria').select('id').where('event_id', '=', id).where('scope', '=', 'jury').where('name', '=', a.criterion) })).where('id', '=', a.id).execute();
    });
  }
}
