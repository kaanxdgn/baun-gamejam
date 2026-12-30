import { Inject, Injectable } from '@nestjs/common';
import type { materialSchema, ratingSchema, TrainingDetail, TrainingInput, TrainingRow } from '@gj/shared';
import type { Response } from 'express';
import { sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { FilesService, type Upload } from '../files/files.service';
import { enqueueEmail } from '../mail/outbox';
import { findTraining, formatTr, isOrganizer, lockActiveEvent, requireTeacher } from './access';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);
const iso = (d: Date) => d.toISOString();

@Injectable()
export class TrainingService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  private staffOf(db: Queryable, ids: string[]) {
    return db.selectFrom('training_staff as s').innerJoin('users as u', 'u.id', 's.user_id').select(['s.training_id', 's.user_id as userId', 'u.full_name as fullName', 's.role']).where('s.training_id', 'in', ids).orderBy('s.role').orderBy('u.full_name').execute();
  }
  async list(eventId: string): Promise<TrainingRow[]> {
    const rows = await this.db.selectFrom('trainings').selectAll().where('event_id', '=', eventId).orderBy('starts_at').execute();
    if (!rows.length) return [];
    const staff = await this.staffOf(this.db, rows.map((r) => r.id));
    return rows.map((t) => ({ id: t.id, title: t.title, location: t.location, startsAt: iso(t.starts_at), endsAt: iso(t.ends_at), cancelled: !!t.cancelled_at, staff: staff.filter((s) => s.training_id === t.id).map(({ training_id: _, ...s }) => s) }));
  }

  async create(auth: Auth, eventId: string, v: TrainingInput, ip: string) {
    return this.db.transaction().execute(async (trx) => {
      await this.check(trx, eventId, v);
      const { id } = await trx.insertInto('trainings').values({ event_id: eventId, title: v.title, description: v.description, location: v.location, starts_at: v.startsAt, ends_at: v.endsAt }).returning('id').executeTakeFirstOrThrow();
      await this.syncStaff(trx, id, v);
      await audit(trx, { actorId: auth.userId, action: 'training.created', eventId, entityType: 'training', entityId: id, detail: { title: v.title }, ip });
      return { id };
    });
  }

  async update(auth: Auth, eventId: string, id: string, v: TrainingInput, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await this.check(trx, eventId, v, id);
      const { training: t } = await findTraining(trx, auth, eventId, id);
      if (t.cancelled_at) throw conflict('cancelled', 'İptal edilmiş eğitim düzenlenemez.');
      if (t.version !== v.version) throw conflict('stale', 'Bu eğitimi sen düzenlerken başka biri değiştirdi. Sayfayı yenileyip tekrar dene.');
      await trx.updateTable('trainings').set({ title: v.title, description: v.description, location: v.location, starts_at: v.startsAt, ends_at: v.endsAt, version: t.version + 1, updated_at: new Date() }).where('id', '=', id).execute();
      await this.syncStaff(trx, id, v);
      const changes: string[] = [];
      const [start, end] = [new Date(v.startsAt), new Date(v.endsAt)];
      if (t.starts_at.getTime() !== start.getTime() || t.ends_at.getTime() !== end.getTime()) changes.push(`Yeni zaman: ${formatTr(start)} ile ${formatTr(end)} arası`);
      if (t.location !== v.location) changes.push(`Yeni yer: ${v.location}`);
      if (t.title !== v.title) changes.push(`Yeni başlık: ${v.title}`);
      if (changes.length && e.status === 'published') await this.notify(trx, eventId, id, 'training_changed', { egitim: t.title, degisiklik: changes.join('\n') });
      await audit(trx, { actorId: auth.userId, action: 'training.updated', eventId, entityType: 'training', entityId: id, detail: { title: v.title, changes }, ip });
    });
  }

  async cancel(auth: Auth, eventId: string, id: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await lockActiveEvent(trx, eventId);
      const { training: t } = await findTraining(trx, auth, eventId, id);
      if (t.cancelled_at) throw conflict('cancelled', 'Eğitim zaten iptal edilmiş.');
      if (await trx.selectFrom('earnings').select('id').where('training_id', '=', id).where('status', '<>', 'draft').executeTakeFirst()) throw conflict('has_earnings', 'Hakedişi onaylanmış eğitim iptal edilemez.');
      await trx.updateTable('trainings').set({ cancelled_at: new Date(), version: t.version + 1 }).where('id', '=', id).execute();
      await trx.deleteFrom('earnings').where('training_id', '=', id).execute();
      if (e.status === 'published' && t.starts_at.getTime() > Date.now()) await this.notify(trx, eventId, id, 'training_cancelled', { egitim: t.title, tarih: formatTr(t.starts_at) });
      await audit(trx, { actorId: auth.userId, action: 'training.cancelled', eventId, entityType: 'training', entityId: id, detail: { title: t.title }, ip });
    });
  }

  /** Etkinlik satırı kilitlenir: aynı anda gelen iki değişiklik birbirinin üstüne yazamaz. */
  private async check(trx: Trx, eventId: string, v: TrainingInput, exceptId?: string) {
    const e = await lockActiveEvent(trx, eventId);
    if ((e.training_starts_at && Date.parse(v.startsAt) < e.training_starts_at.getTime()) || (e.training_ends_at && Date.parse(v.endsAt) > e.training_ends_at.getTime()))
      throw invalid({ startsAt: 'Eğitim, etkinliğin eğitim tarihleri içinde olmalı' });
    if (!v.staff.length) return e;
    // Kişi başka etkinlikte de eğitmen olabilir; etkinlik kilidi ona yetmez, kişi başına ayrıca kilit alınır. Sıralı alınır, kilitler birbirini beklemez.
    for (const id of v.staff.map((s) => s.userId).sort()) await sql`SELECT pg_advisory_xact_lock(727003, hashtext(${id}))`.execute(trx);
    // Onaylı hakedişi olan kişi, görevi geri alınmış olsa da bu eğitimin kaydında kalır; yoksa eğitim bir daha düzenlenemezdi.
    const kept = exceptId ? await trx.selectFrom('earnings').select(['user_id', 'role']).where('training_id', '=', exceptId).where('status', '<>', 'draft').execute() : [];
    const roles = await trx.selectFrom('role_assignments').select(['user_id', 'role']).where('event_id', '=', eventId).where('user_id', 'in', v.staff.map((s) => s.userId)).execute();
    if (v.staff.some((s) => ![...roles, ...kept].some((r) => r.user_id === s.userId && r.role === s.role))) throw invalid({ staff: 'Seçilen kişinin bu etkinlikte o görevi yok. Önce “Görevliler” bölümünden görev ver' });
    let q = trx.selectFrom('training_staff as s').innerJoin('trainings as t', 't.id', 's.training_id').innerJoin('users as u', 'u.id', 's.user_id').select(['u.full_name', 't.title'])
      .where('s.user_id', 'in', v.staff.map((s) => s.userId)).where('t.cancelled_at', 'is', null).where('t.starts_at', '<', new Date(v.endsAt)).where('t.ends_at', '>', new Date(v.startsAt));
    if (exceptId) q = q.where('t.id', '<>', exceptId);
    const clash = await q.executeTakeFirst();
    if (clash) throw invalid({ staff: `${clash.full_name} bu saatlerde “${clash.title}” eğitiminde` });
    return e;
  }

  /** Her görevliye taslak hakediş açılır. Süresi onaylanmış görevli eğitimden çıkarılamaz. */
  private async syncStaff(trx: Trx, id: string, v: TrainingInput) {
    const planned = Math.round((Date.parse(v.endsAt) - Date.parse(v.startsAt)) / 60000);
    const locked = await trx.selectFrom('earnings as e').innerJoin('users as u', 'u.id', 'e.user_id').select(['e.user_id', 'e.role', 'u.full_name']).where('e.training_id', '=', id).where('e.status', '<>', 'draft').execute();
    for (const l of locked) if (!v.staff.some((s) => s.userId === l.user_id && s.role === l.role)) throw conflict('has_earnings', `${l.full_name} için onaylanmış hakediş var, eğitimden çıkarılamaz.`);
    await trx.deleteFrom('training_staff').where('training_id', '=', id).execute();
    const keep = v.staff.map((s) => s.userId);
    await trx.deleteFrom('earnings').where('training_id', '=', id).where('status', '=', 'draft').$if(keep.length > 0, (q) => q.where('user_id', 'not in', keep)).execute();
    if (!v.staff.length) return;
    await trx.insertInto('training_staff').values(v.staff.map((s) => ({ training_id: id, user_id: s.userId, role: s.role }))).execute();
    await trx.insertInto('earnings').values(v.staff.map((s) => ({ training_id: id, user_id: s.userId, role: s.role, planned_minutes: planned })))
      .onConflict((oc) => oc.columns(['training_id', 'user_id']).doUpdateSet((eb) => ({ planned_minutes: eb.ref('excluded.planned_minutes'), role: eb.ref('excluded.role') })).where('earnings.status', '=', 'draft')).execute();
  }

  private async notify(trx: Trx, eventId: string, trainingId: string, template: string, params: Record<string, string>) {
    const people = await trx.selectFrom('users as u').select(['u.id', 'u.email']).where('u.status', '=', 'active').where((eb) => eb.or([
      eb.exists(eb.selectFrom('role_assignments as r').select('r.id').whereRef('r.user_id', '=', 'u.id').where('r.event_id', '=', eventId).where('r.role', '=', 'participant')),
      eb.exists(eb.selectFrom('training_staff as s').select('s.user_id').whereRef('s.user_id', '=', 'u.id').where('s.training_id', '=', trainingId)),
    ])).execute();
    for (const p of people) await enqueueEmail(trx, { to: p.email, userId: p.id, eventId, template, params });
  }

  async detail(auth: Auth, eventId: string, id: string): Promise<TrainingDetail> {
    const { training: t, canTeach } = await findTraining(this.db, auth, eventId, id);
    const isParticipant = rolesIn(auth, eventId).includes('participant');
    const [staff, materials, questions, answers, ratings, sessions] = await Promise.all([
      this.staffOf(this.db, [id]),
      this.db.selectFrom('training_materials as m').innerJoin('users as u', 'u.id', 'm.created_by').leftJoin('files as f', 'f.id', 'm.file_id').select(['m.id', 'm.kind', 'm.title', 'm.body', 'm.url', 'f.original_name', 'f.size_bytes', 'u.full_name', 'm.created_at']).where('m.training_id', '=', id).orderBy('m.created_at').execute(),
      this.db.selectFrom('training_questions as q').innerJoin('users as u', 'u.id', 'q.author_id').select(['q.id', 'q.body', 'q.author_id', 'q.created_at', 'u.full_name']).where('q.training_id', '=', id).orderBy('q.created_at', 'desc').limit(200).execute(),
      this.db.selectFrom('training_answers as a').innerJoin('training_questions as q', 'q.id', 'a.question_id').innerJoin('users as u', 'u.id', 'a.author_id').select(['a.id', 'a.question_id', 'a.body', 'a.created_at', 'u.full_name']).where('q.training_id', '=', id).orderBy('a.created_at').execute(),
      this.db.selectFrom('training_ratings').selectAll().where('training_id', '=', id).execute(),
      this.db.selectFrom('attendance_sessions').selectAll().where('training_id', '=', id).orderBy('starts_at').execute(),
    ]);
    const mine = ratings.find((r) => r.user_id === auth.userId);
    return {
      id, title: t.title, location: t.location, startsAt: iso(t.starts_at), endsAt: iso(t.ends_at), cancelled: !!t.cancelled_at, description: t.description, version: t.version, staff: staff.map(({ training_id: _, ...s }) => s),
      canTeach, canAsk: isParticipant && !t.cancelled_at, canRate: isParticipant && !t.cancelled_at && t.ends_at.getTime() <= Date.now(),
      materials: materials.map((m) => ({ id: m.id, kind: m.kind as never, title: m.title, body: m.body, url: m.url, fileName: m.original_name, sizeBytes: m.size_bytes === null ? null : Number(m.size_bytes), author: m.full_name, createdAt: iso(m.created_at) })),
      questions: questions.map((q) => ({ id: q.id, author: q.full_name, mine: q.author_id === auth.userId, body: q.body, createdAt: iso(q.created_at), answers: answers.filter((a) => a.question_id === q.id).map((a) => ({ id: a.id, author: a.full_name, body: a.body, createdAt: iso(a.created_at) })) })),
      myRating: mine ? { rating: mine.rating, comment: mine.comment } : null,
      // Eğitmen yorumları görür, kimin yazdığını görmez.
      ratings: canTeach ? { count: ratings.length, average: ratings.length ? Math.round((ratings.reduce((s, r) => s + r.rating, 0) / ratings.length) * 10) / 10 : null, comments: ratings.flatMap((r) => (r.comment ? [{ rating: r.rating, comment: r.comment }] : [])) } : null,
      sessions: canTeach ? sessions.map((s) => ({ id: s.id, label: s.label, startsAt: iso(s.starts_at), lateAfter: iso(s.late_after), closesAt: iso(s.closes_at), closed: s.closes_at.getTime() <= Date.now() })) : [],
    };
  }

  async addMaterial(auth: Auth, eventId: string, id: string, m: z.infer<typeof materialSchema>, file: Upload | undefined, ip: string) {
    if (m.kind === 'note' ? !m.body : m.kind === 'link' ? !m.url : !file && !m.url) throw invalid(m.kind === 'note' ? { body: 'Notu yaz' } : m.kind === 'link' ? { url: 'Bağlantıyı yaz' } : { file: 'Dosya seç veya bağlantı yaz' });
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await requireTeacher(trx, auth, eventId, id);
      const insert = (fileId: string | null) => trx.insertInto('training_materials').values({ training_id: id, kind: m.kind, title: m.title, body: m.body, url: m.url, file_id: fileId, created_by: auth.userId }).execute();
      if (file) await this.files.storeMaterial(trx, file, m.kind, { ownerId: auth.userId, eventId }, insert); else await insert(null);
      await audit(trx, { actorId: auth.userId, action: 'material.added', eventId, entityType: 'training', entityId: id, detail: { title: m.title }, ip });
    });
  }
  async removeMaterial(auth: Auth, eventId: string, id: string, materialId: string, ip: string) {
    const fileId = await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await requireTeacher(trx, auth, eventId, id);
      const m = await trx.deleteFrom('training_materials').where('id', '=', materialId).where('training_id', '=', id).returning(['file_id', 'title']).executeTakeFirst();
      if (!m) throw notFound('Materyal bulunamadı.');
      if (m.file_id) await this.files.markDeleted(trx, m.file_id);
      await audit(trx, { actorId: auth.userId, action: 'material.removed', eventId, entityType: 'training', entityId: id, detail: { title: m.title }, ip });
      return m.file_id;
    });
    if (fileId) await this.files.purge(fileId);
  }
  async downloadMaterial(eventId: string, id: string, materialId: string, res: Response) {
    const m = await this.db.selectFrom('training_materials as m').innerJoin('trainings as t', 't.id', 'm.training_id').select('m.file_id').where('m.id', '=', materialId).where('t.id', '=', id).where('t.event_id', '=', eventId).executeTakeFirst();
    if (!m?.file_id) throw notFound('Dosya bulunamadı.');
    return this.files.sendPrivate(m.file_id, res);
  }

  async ask(auth: Auth, eventId: string, id: string, body: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const { training } = await findTraining(trx, auth, eventId, id);
      if (training.cancelled_at) throw conflict('cancelled', 'İptal edilmiş eğitime soru sorulamaz.');
      await trx.insertInto('training_questions').values({ training_id: id, author_id: auth.userId, body }).execute();
    });
  }
  private async question(db: Queryable, id: string, questionId: string) {
    const q = await db.selectFrom('training_questions').selectAll().where('id', '=', questionId).where('training_id', '=', id).executeTakeFirst();
    if (!q) throw notFound('Soru bulunamadı.');
    return q;
  }
  async answer(auth: Auth, eventId: string, id: string, questionId: string, body: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await requireTeacher(trx, auth, eventId, id);
      await this.question(trx, id, questionId);
      await trx.insertInto('training_answers').values({ question_id: questionId, author_id: auth.userId, body }).execute();
    });
  }
  async removeQuestion(auth: Auth, eventId: string, id: string, questionId: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await findTraining(trx, auth, eventId, id);
      const q = await this.question(trx, id, questionId);
      if (q.author_id !== auth.userId && !isOrganizer(auth, eventId)) throw forbidden('Soruyu yalnızca soran kişi veya organizatör silebilir.');
      await trx.deleteFrom('training_questions').where('id', '=', questionId).execute();
      await audit(trx, { actorId: auth.userId, action: 'question.removed', eventId, entityType: 'training', entityId: id, ip });
    });
  }
  async rate(auth: Auth, eventId: string, id: string, r: z.infer<typeof ratingSchema>) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const { training } = await findTraining(trx, auth, eventId, id);
      if (training.cancelled_at || training.ends_at.getTime() > Date.now()) throw conflict('not_finished', 'Eğitim bittikten sonra değerlendirebilirsin.');
      await trx.insertInto('training_ratings').values({ training_id: id, user_id: auth.userId, rating: r.rating, comment: r.comment }).onConflict((oc) => oc.columns(['training_id', 'user_id']).doUpdateSet({ rating: r.rating, comment: r.comment })).execute();
    });
  }
}
