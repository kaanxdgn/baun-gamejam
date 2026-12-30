import { Inject, Injectable } from '@nestjs/common';
import { type ApplicationForm, type ApplicationInput, BUILT_IN_FIELDS, checkAnswers, type Faculty, type MyApplication } from '@gj/shared';
import type { Response } from 'express';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { AppError, badRequest, conflict, notFound } from '../common/errors';
import { isStudentEmail, readSettings } from '../common/settings';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { readFields } from '../events/config.service';
import { FilesService, type Upload } from '../files/files.service';
import { enqueueEmail } from '../mail/outbox';
import { closeInvitation } from './decisions';

const invalid = (fields: Record<string, string>) => badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);

/** Karar işlemleriyle aynı kilit: aday geri çekilirken veya güncellerken seçim araya giremez. */
async function lockEvent(trx: Trx, eventId: string) {
  const e = await trx.selectFrom('events').select('status').where('id', '=', eventId).forUpdate().executeTakeFirst();
  if (e?.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
}

export async function readFaculties(db: Queryable, activeOnly: boolean): Promise<Faculty[]> {
  const [f, d] = await Promise.all([db.selectFrom('faculties').selectAll().orderBy('name').execute(), db.selectFrom('departments').selectAll().orderBy('name').execute()]);
  const keep = (x: { is_active: boolean }) => !activeOnly || x.is_active;
  return f.filter(keep).map((x) => ({ id: x.id, name: x.name, isActive: x.is_active, departments: d.filter((y) => y.faculty_id === x.id && keep(y)).map((y) => ({ id: y.id, name: y.name, isActive: y.is_active })) }));
}

/** Başvuru sahibinin kendi işlemleri. Her sorgu user_id ile sınırlıdır; başkasının kaydına kimlik yazarak ulaşılamaz. */
@Injectable()
export class ApplicantService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService) {}

  private async openEvent(db: Queryable, eventId: string) {
    const e = await db.selectFrom('events').select(['id', 'name', 'status', 'application_starts_at', 'application_ends_at']).where('id', '=', eventId).where('status', '<>', 'draft').executeTakeFirst();
    if (!e) throw notFound('Etkinlik bulunamadı.');
    const now = Date.now();
    return { ...e, open: e.status === 'published' && !!e.application_starts_at && !!e.application_ends_at && e.application_starts_at.getTime() <= now && now < e.application_ends_at.getTime() };
  }

  async form(auth: Auth, eventId: string): Promise<ApplicationForm> {
    const e = await this.openEvent(this.db, eventId);
    const user = await this.db.selectFrom('users').select('email').where('id', '=', auth.userId).executeTakeFirstOrThrow();
    const [fields, faculties, settings, mine] = await Promise.all([readFields(this.db, eventId), readFaculties(this.db, true), readSettings(this.db), this.list(auth, eventId)]);
    return { eventId, eventName: e.name, email: user.email, isStudent: isStudentEmail(user.email, settings), open: e.open, fields: fields.filter((f) => f.isEnabled), faculties, mine: mine[0] ?? null };
  }

  async list(auth: Auth, eventId?: string): Promise<MyApplication[]> {
    let q = this.db.selectFrom('applications as a').innerJoin('events as e', 'e.id', 'a.event_id').innerJoin('files as f', 'f.id', 'a.transcript_file_id').selectAll('a')
      .select(['e.name as event_name', 'e.slug as event_slug', 'e.status as event_status', 'e.application_ends_at', 'f.original_name']).where('a.user_id', '=', auth.userId).orderBy('a.created_at', 'desc');
    if (eventId) q = q.where('a.event_id', '=', eventId);
    const rows = await q.execute();
    if (!rows.length) return [];
    const invites = await this.db.selectFrom('invitations').selectAll().where('application_id', 'in', rows.map((r) => r.id)).orderBy('created_at').execute();
    return rows.map((a) => {
      const inv = invites.filter((i) => i.application_id === a.id).at(-1);
      return {
        id: a.id, eventId: a.event_id, eventName: a.event_name, eventSlug: a.event_slug, archived: a.event_status === 'archived', status: a.status, createdAt: a.created_at.toISOString(), updatedAt: a.updated_at.toISOString(),
        canEdit: ['submitted', 'withdrawn'].includes(a.status) && !inv && a.event_status === 'published' && !!a.application_ends_at && Date.now() < a.application_ends_at.getTime(),
        data: {
          fullName: a.full_name, phone: a.phone, studentNo: a.student_no, facultyId: a.faculty_id, departmentId: a.department_id, classYear: a.class_year, gpa: Number(a.gpa), category: a.category,
          answers: { ...(a.extra as Record<string, unknown>), ...Object.fromEntries(BUILT_IN_FIELDS.filter((k) => a[k] !== null).map((k) => [k, a[k]])) },
        },
        transcriptName: a.original_name, invitation: inv ? { status: inv.status, respondBy: inv.respond_by.toISOString() } : null,
      };
    });
  }

  async submit(auth: Auth, eventId: string, input: ApplicationInput, file: Upload | undefined, ip: string) {
    if (!file) throw invalid({ transcript: 'Transkriptini PDF olarak ekle' });
    await this.save(async (trx) => {
      const { columns, email } = await this.prepare(trx, auth, eventId, input);
      await this.files.storeTranscript(trx, file, { ownerId: auth.userId, eventId }, async (fileId) => {
        const { id } = await trx.insertInto('applications').values({ ...columns, event_id: eventId, user_id: auth.userId, email, transcript_file_id: fileId }).returning('id').executeTakeFirstOrThrow();
        await trx.insertInto('role_assignments').values({ user_id: auth.userId, role: 'applicant', event_id: eventId }).onConflict((oc) => oc.columns(['user_id', 'role', 'event_id']).doNothing()).execute();
        await enqueueEmail(trx, { to: email, userId: auth.userId, eventId, template: 'application_received', dedupeKey: `application_received:${id}` });
        await audit(trx, { actorId: auth.userId, action: 'application.submitted', eventId, entityType: 'application', entityId: id, ip });
      });
    });
  }

  /** Süre içinde güncelleme. Geri çekilmiş başvuru yeniden gönderilmiş sayılır. Öğrenci onayı, belge veya transkriptte yazan bir bilgi değişince düşer. */
  async update(auth: Auth, eventId: string, input: ApplicationInput, file: Upload | undefined, ip: string) {
    const old = await this.save(async (trx) => {
      await lockEvent(trx, eventId);
      const a = await trx.selectFrom('applications').selectAll().where('event_id', '=', eventId).where('user_id', '=', auth.userId).forUpdate().executeTakeFirst();
      if (!a) throw notFound('Başvurun bulunamadı.');
      if (!['submitted', 'withdrawn'].includes(a.status) || await trx.selectFrom('invitations').select('id').where('application_id', '=', a.id).executeTakeFirst()) throw conflict('decided', 'Sonuçlanan başvuru değiştirilemez.');
      const { columns } = await this.prepare(trx, auth, eventId, input);
      const set = async (extra: { transcript_file_id?: string }) => {
        const keepVerified = !extra.transcript_file_id && a.student_no === input.studentNo && a.faculty_id === input.facultyId && a.department_id === input.departmentId && a.class_year === input.classYear && Number(a.gpa).toFixed(2) === input.gpa.toFixed(2);
        await trx.updateTable('applications').set({ ...columns, ...extra, status: 'submitted', version: a.version + 1, ...(!keepVerified && { student_verified_at: null, student_verified_by: null }) }).where('id', '=', a.id).execute();
      };
      if (file) await this.files.storeTranscript(trx, file, { ownerId: auth.userId, eventId }, (fileId) => set({ transcript_file_id: fileId })); else await set({});
      await audit(trx, { actorId: auth.userId, action: 'application.updated', eventId, entityType: 'application', entityId: a.id, detail: { newTranscript: !!file }, ip });
      if (!file) return null;
      await this.files.markDeleted(trx, a.transcript_file_id);
      return a.transcript_file_id;
    });
    if (old) await this.files.purge(old);
  }

  private async prepare(trx: Trx, auth: Auth, eventId: string, i: ApplicationInput) {
    const e = await this.openEvent(trx, eventId);
    if (!e.open) throw conflict('applications_closed', 'Bu etkinliğin başvuruları şu anda açık değil.');
    const { email } = await trx.selectFrom('users').select('email').where('id', '=', auth.userId).executeTakeFirstOrThrow();
    if (!isStudentEmail(email, await readSettings(trx))) throw new AppError(403, 'not_student', 'Yalnızca üniversite e-postasıyla açılmış hesaplar başvurabilir.');
    const { values, errors } = checkAnswers(await readFields(trx, eventId), i.answers);
    const dep = await trx.selectFrom('departments as d').innerJoin('faculties as f', 'f.id', 'd.faculty_id').select('d.id').where('d.id', '=', i.departmentId).where('d.faculty_id', '=', i.facultyId).where('d.is_active', '=', true).where('f.is_active', '=', true).executeTakeFirst();
    if (!dep) errors.departmentId = 'Fakülteye ait bir bölüm seç';
    if (Object.keys(errors).length) throw invalid(errors);
    // Numara sonradan düzeltilebilir; önceki ret bu yüzden güncellemede de yeniden aranır.
    const previous = await trx.selectFrom('applications').select('id').where('event_id', '<>', eventId).where('status', '=', 'rejected').where((eb) => eb.or([eb('student_no', '=', i.studentNo), eb('user_id', '=', auth.userId)])).limit(1).executeTakeFirst();
    const text = (k: string) => (values[k] as string | undefined) ?? null;
    const extra = Object.fromEntries(Object.entries(values).filter(([k]) => !(BUILT_IN_FIELDS as readonly string[]).includes(k)));
    return { email, columns: {
      full_name: i.fullName, phone: i.phone, student_no: i.studentNo, faculty_id: i.facultyId, department_id: i.departmentId, class_year: i.classYear, gpa: i.gpa, category: i.category,
      github_url: text('github_url'), portfolio_url: text('portfolio_url'), experience: text('experience'), tools: text('tools'), motivation: text('motivation'), extra: JSON.stringify(extra), previously_rejected: !!previous,
    } };
  }

  /** Mükerrer başvuruyu veritabanı kısıtı yakalar; burada yalnızca anlaşılır mesaja çevrilir. */
  private async save<T>(fn: (trx: Trx) => Promise<T>) {
    try { return await this.db.transaction().execute(fn); }
    catch (e) {
      const c = (e as { constraint?: string }).constraint;
      if (c === 'applications_event_id_user_id_key' || c === 'applications_event_id_email_key') throw conflict('duplicate_application', 'Bu etkinliğe zaten başvurdun.');
      if (c === 'applications_event_id_student_no_key') throw new AppError(409, 'duplicate_application', 'Bu öğrenci numarasıyla zaten başvuru yapılmış.', { studentNo: 'Bu öğrenci numarasıyla zaten başvuru yapılmış' });
      throw e;
    }
  }

  async withdraw(auth: Auth, eventId: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockEvent(trx, eventId);
      const a = await trx.selectFrom('applications').selectAll().where('event_id', '=', eventId).where('user_id', '=', auth.userId).forUpdate().executeTakeFirst();
      if (!a) throw notFound('Başvurun bulunamadı.');
      if (!['submitted', 'waitlisted'].includes(a.status)) throw conflict('decided', 'Bu başvuru geri çekilemez.');
      await trx.updateTable('applications').set({ status: 'withdrawn', waitlist_rank: null }).where('id', '=', a.id).execute();
      await trx.insertInto('selection_decisions').values({ application_id: a.id, from_status: a.status, to_status: 'withdrawn', is_manual: false, reason: 'Aday başvurusunu geri çekti', decided_by: auth.userId }).execute();
      await audit(trx, { actorId: auth.userId, action: 'application.withdrawn', eventId, entityType: 'application', entityId: a.id, ip });
    });
  }

  async respond(auth: Auth, eventId: string, accept: boolean, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockEvent(trx, eventId);
      const inv = await trx.selectFrom('invitations as i').innerJoin('applications as a', 'a.id', 'i.application_id').select(['i.id', 'i.respond_by', 'a.id as application_id', 'a.category'])
        .where('a.event_id', '=', eventId).where('a.user_id', '=', auth.userId).where('i.status', '=', 'pending').executeTakeFirst();
      if (!inv) throw notFound('Yanıt bekleyen bir davetin yok.');
      if (inv.respond_by.getTime() <= Date.now()) throw conflict('invitation_expired', 'Davetin yanıt süresi doldu.');
      if (accept) {
        await trx.updateTable('invitations').set({ status: 'confirmed', responded_at: new Date() }).where('id', '=', inv.id).execute();
        await trx.insertInto('role_assignments').values({ user_id: auth.userId, role: 'participant', event_id: eventId }).onConflict((oc) => oc.columns(['user_id', 'role', 'event_id']).doNothing()).execute();
      } else await closeInvitation(trx, eventId, inv.application_id, 'declined');
      await audit(trx, { actorId: auth.userId, action: accept ? 'invitation.confirmed' : 'invitation.declined', eventId, entityType: 'application', entityId: inv.application_id, ip });
    });
  }

  async transcript(auth: Auth, eventId: string, res: Response) {
    const a = await this.db.selectFrom('applications').select('transcript_file_id').where('event_id', '=', eventId).where('user_id', '=', auth.userId).executeTakeFirst();
    if (!a) throw notFound('Başvurun bulunamadı.');
    return this.files.sendPrivate(a.transcript_file_id, res);
  }
}
