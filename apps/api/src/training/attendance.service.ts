import { Inject, Injectable } from '@nestjs/common';
import { type AttendancePerson, type AttendanceStatus, type AttendanceTotals, type CheckInResult, type EventSettings, type MyAttendance, type recordSchema, type Roster, type sessionSchema } from '@gj/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { type Auth, rolesIn } from '../common/access';
import { audit } from '../common/audit';
import { toCsv, trNumber } from '../common/csv';
import { newToken, sha256 } from '../common/crypto';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { IntervalWorker } from '../common/interval.worker';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable } from '../db/database';
import { enqueueEmail } from '../mail/outbox';
import { lockActiveEvent, requireTeacher } from './access';

async function settingsOf(db: Queryable, eventId: string) {
  const e = await db.selectFrom('events').select('settings').where('id', '=', eventId).executeTakeFirst();
  if (!e) throw forbidden();
  return (e.settings as unknown as EventSettings).attendance;
}
type SummaryRow = { total: number | null; present: number | null; late: number | null; excused: number | null; absent: number | null; percent: string | number | null };
function totals(r: SummaryRow | undefined, min: number): AttendanceTotals {
  const exact = r?.percent === null || r?.percent === undefined ? null : Number(r.percent);
  // Sınır karşılaştırması yuvarlanmamış oranla yapılır. Yuvarlanınca sınıra ulaşmış görünen eksik oran aşağı yuvarlanır.
  const meets = exact === null ? null : exact >= min - 1e-9;
  const near = exact === null ? null : Math.round(exact * 10) / 10;
  const percent = meets === false && near! >= min ? Math.floor(exact! * 10) / 10 : near;
  return { total: r?.total ?? 0, present: r?.present ?? 0, late: r?.late ?? 0, excused: r?.excused ?? 0, absent: r?.absent ?? 0, percent, meets };
}

@Injectable()
export class AttendanceService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async createSession(auth: Auth, eventId: string, trainingId: string, s: z.infer<typeof sessionSchema>, ip: string) {
    return this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const t = await requireTeacher(trx, auth, eventId, trainingId);
      if (t.cancelled_at) throw conflict('cancelled', 'İptal edilmiş eğitim için yoklama açılamaz.');
      if (Date.parse(s.closesAt) <= Date.now()) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { closesAt: 'Kapanış saati geçmişte olamaz' });
      const row = await trx.insertInto('attendance_sessions').values({ training_id: trainingId, label: s.label, starts_at: s.startsAt, late_after: s.lateAfter, closes_at: s.closesAt, created_by: auth.userId })
        .onConflict((oc) => oc.columns(['training_id', 'label']).doNothing()).returning('id').executeTakeFirst();
      if (!row) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { label: 'Bu eğitimde aynı adda bir oturum var' });
      await audit(trx, { actorId: auth.userId, action: 'attendance.session_created', eventId, entityType: 'attendance_session', entityId: row.id, detail: { label: s.label }, ip });
      return row;
    });
  }

  private async session(db: Queryable, auth: Auth, eventId: string, id: string) {
    const s = await db.selectFrom('attendance_sessions as s').innerJoin('trainings as t', 't.id', 's.training_id').selectAll('s').select(['t.title', 't.cancelled_at']).where('s.id', '=', id).where('t.event_id', '=', eventId).executeTakeFirst();
    if (!s) throw notFound('Yoklama oturumu bulunamadı.');
    await requireTeacher(db, auth, eventId, s.training_id);
    return s;
  }

  async roster(auth: Auth, eventId: string, id: string): Promise<Roster> {
    const s = await this.session(this.db, auth, eventId, id);
    // Etkinlikten ayrılmış ama bu oturumda kaydı olan kişi de listede kalır.
    const people = await this.db.selectFrom('users as u').leftJoin('attendance_records as r', (j) => j.onRef('r.user_id', '=', 'u.id').on('r.session_id', '=', id)).select(['u.id', 'u.full_name', 'r.status', 'r.source', 'r.note', 'r.recorded_at'])
      .where((eb) => eb.or([eb('r.id', 'is not', null), eb.exists(eb.selectFrom('role_assignments as p').select('p.id').whereRef('p.user_id', '=', 'u.id').where('p.event_id', '=', eventId).where('p.role', '=', 'participant'))])).orderBy('u.full_name').execute();
    const changes = await this.db.selectFrom('attendance_changes as c').innerJoin('attendance_records as r', 'r.id', 'c.record_id').innerJoin('users as u', 'u.id', 'r.user_id').innerJoin('users as b', 'b.id', 'c.changed_by').select(['u.full_name', 'c.old_status', 'c.new_status', 'c.reason', 'b.full_name as by', 'c.created_at']).where('r.session_id', '=', id).orderBy('c.id', 'desc').execute();
    return {
      session: { id, label: s.label, startsAt: s.starts_at.toISOString(), lateAfter: s.late_after.toISOString(), closesAt: s.closes_at.toISOString(), closed: s.closes_at.getTime() <= Date.now(), trainingId: s.training_id, trainingTitle: s.title },
      people: people.map((p) => ({ userId: p.id, fullName: p.full_name, status: p.status, source: p.source, note: p.note, recordedAt: p.recorded_at?.toISOString() ?? null })),
      changes: changes.map((c) => ({ fullName: c.full_name, from: c.old_status, to: c.new_status, reason: c.reason, by: c.by, at: c.created_at.toISOString() })),
    };
  }

  /** Ekrandaki kod sürekli yenilenir; fotoğrafı paylaşılan kod kısa sürede geçersiz olur. Veritabanında yalnızca özeti durur. */
  async issueQr(auth: Auth, eventId: string, id: string) {
    const s = await this.session(this.db, auth, eventId, id);
    const now = Date.now();
    if (s.cancelled_at || s.starts_at.getTime() > now) throw conflict('not_open', 'Yoklama henüz açılmadı.');
    if (s.closes_at.getTime() <= now) throw conflict('closed', 'Yoklama kapandı.');
    const { qrSeconds } = await settingsOf(this.db, eventId);
    const token = newToken();
    const expiresAt = new Date(Math.min(now + qrSeconds * 1000, s.closes_at.getTime()));
    await this.db.deleteFrom('attendance_qr_tokens').where('session_id', '=', id).where('expires_at', '<', new Date(now - 3600_000)).execute();
    await this.db.insertInto('attendance_qr_tokens').values({ session_id: id, token_hash: sha256(token), expires_at: expiresAt }).execute();
    return { token, expiresAt: expiresAt.toISOString(), validMs: expiresAt.getTime() - now };
  }

  async checkIn(auth: Auth, token: string): Promise<CheckInResult> {
    const s = await this.db.selectFrom('attendance_qr_tokens as q').innerJoin('attendance_sessions as s', 's.id', 'q.session_id').innerJoin('trainings as t', 't.id', 's.training_id').innerJoin('events as e', 'e.id', 't.event_id')
      .select(['s.id', 's.label', 's.late_after', 's.closes_at', 'q.expires_at', 't.title', 't.event_id', 't.cancelled_at', 'e.status as event_status']).where('q.token_hash', '=', sha256(token)).executeTakeFirst();
    const now = Date.now();
    if (!s || s.expires_at.getTime() <= now || s.closes_at.getTime() <= now || s.cancelled_at || s.event_status !== 'published') throw badRequest('qr_expired', 'Bu QR kodun süresi doldu. Ekrandaki yeni kodu okut.');
    if (!rolesIn(auth, s.event_id).includes('participant')) throw forbidden('Bu etkinliğin katılımcısı değilsin.');
    const status = now > s.late_after.getTime() ? 'late' : 'present';
    const row = await this.db.insertInto('attendance_records').values({ session_id: s.id, user_id: auth.userId, status, source: 'qr' }).onConflict((oc) => oc.columns(['session_id', 'user_id']).doNothing()).returning('id').executeTakeFirst();
    if (!row) throw conflict('already_recorded', 'Bu oturum için yoklaman zaten alındı.');
    return { status, training: s.title, session: s.label };
  }

  /** İlk kayıt serbesttir; var olan kaydı değiştirmek gerekçe ister ve geçmişe yazılır. */
  async setRecord(auth: Auth, eventId: string, sessionId: string, userId: string, r: z.infer<typeof recordSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const s = await this.session(trx, auth, eventId, sessionId);
      if (s.starts_at.getTime() > Date.now()) throw conflict('not_open', 'Yoklama henüz açılmadı.');
      if (userId === auth.userId) throw forbidden('Kendi yoklamanı giremezsin.');
      const created = (await trx.selectFrom('role_assignments').select('id').where('event_id', '=', eventId).where('user_id', '=', userId).where('role', '=', 'participant').executeTakeFirst())
        && await trx.insertInto('attendance_records').values({ session_id: sessionId, user_id: userId, status: r.status, source: 'manual', note: r.note ?? null, recorded_by: auth.userId }).onConflict((oc) => oc.columns(['session_id', 'user_id']).doNothing()).returning('id').executeTakeFirst();
      let from: AttendanceStatus | null = null;
      if (!created) {
        const old = await trx.selectFrom('attendance_records').selectAll().where('session_id', '=', sessionId).where('user_id', '=', userId).forUpdate().executeTakeFirst();
        if (!old) throw notFound('Bu kişi etkinliğin katılımcısı değil.');
        if (old.status === r.status) throw conflict('no_change', 'Yoklama zaten bu durumda.');
        if ((r.reason?.length ?? 0) < 5) throw badRequest('validation', 'Kaydı değiştirmek için gerekçe yaz.', { reason: 'En az 5 karakterlik bir gerekçe yaz' });
        from = old.status;
        await trx.updateTable('attendance_records').set({ status: r.status, source: 'manual', note: r.note ?? old.note, recorded_by: auth.userId, recorded_at: new Date() }).where('id', '=', old.id).execute();
        await trx.insertInto('attendance_changes').values({ record_id: old.id, old_status: old.status, new_status: r.status, reason: r.reason!, changed_by: auth.userId }).execute();
      }
      await audit(trx, { actorId: auth.userId, action: from ? 'attendance.changed' : 'attendance.recorded', eventId, entityType: 'user', entityId: userId, detail: { session: s.label, from, to: r.status, reason: r.reason ?? null }, ip });
    });
  }

  async summary(eventId: string): Promise<{ minPercent: number; people: AttendancePerson[] }> {
    const { minPercent } = await settingsOf(this.db, eventId);
    const rows = await this.db.selectFrom('role_assignments as r').innerJoin('users as u', 'u.id', 'r.user_id').leftJoin('attendance_summary as s', (j) => j.onRef('s.user_id', '=', 'u.id').onRef('s.event_id', '=', 'r.event_id'))
      .select(['u.id', 'u.full_name', 's.total', 's.present', 's.late', 's.excused', 's.absent', 's.percent']).where('r.event_id', '=', eventId).where('r.role', '=', 'participant').orderBy('u.full_name').execute();
    return { minPercent, people: rows.map((r) => ({ userId: r.id, fullName: r.full_name, ...totals(r as SummaryRow, minPercent) })) };
  }
  async mine(auth: Auth, eventId: string): Promise<MyAttendance> {
    const { minPercent } = await settingsOf(this.db, eventId);
    const [row, records] = await Promise.all([
      this.db.selectFrom('attendance_summary').selectAll().where('event_id', '=', eventId).where('user_id', '=', auth.userId).executeTakeFirst(),
      this.db.selectFrom('attendance_records as r').innerJoin('attendance_sessions as s', 's.id', 'r.session_id').innerJoin('trainings as t', 't.id', 's.training_id').select(['t.title', 's.label', 's.starts_at', 'r.status']).where('t.event_id', '=', eventId).where('t.cancelled_at', 'is', null).where('r.user_id', '=', auth.userId).orderBy('s.starts_at').execute(),
    ]);
    return { ...totals(row as SummaryRow | undefined, minPercent), minPercent, records: records.map((r) => ({ training: r.title, session: r.label, startsAt: r.starts_at.toISOString(), status: r.status })) };
  }
  async exportCsv(auth: Auth, eventId: string, ip: string) {
    const { people, minPercent } = await this.summary(eventId);
    await audit(this.db, { actorId: auth.userId, action: 'attendance.exported', eventId, entityType: 'event', entityId: eventId, ip });
    return toCsv([['Katılımcı', 'Oturum', 'Katıldı', 'Geç', 'Mazeretli', 'Katılmadı', 'Devam oranı (%)', `En az %${minPercent}`], ...people.map((p) => [p.fullName, ...[p.total, p.present, p.late, p.excused, p.absent].map(String), trNumber(p.percent), p.meets === null ? '' : p.meets ? 'Karşılıyor' : 'Karşılamıyor'])]);
  }
}

/** Kapanan oturumda kaydı olmayan katılımcıyı "katılmadı" yazar ve oranı sınırın altına düşeni uyarır. */
@Injectable()
export class AttendanceWorker extends IntervalWorker {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config) { super(); }

  async tick() {
    const due = await this.db.selectFrom('attendance_sessions as s').innerJoin('trainings as t', 't.id', 's.training_id').innerJoin('events as e', 'e.id', 't.event_id').select(['s.id', 't.event_id'])
      .where('s.processed_at', 'is', null).where('s.closes_at', '<=', new Date()).where('t.cancelled_at', 'is', null).where('e.status', '=', 'published').orderBy('s.closes_at').limit(50).execute();
    for (const s of due) {
      try { await this.process(s.id, s.event_id); } catch (e) { this.log.error(`Yoklama ${s.id} kapatılamadı: ${(e as Error).message}`); }
    }
    return due.length;
  }
  private process(id: string, eventId: string) {
    return this.db.transaction().execute(async (trx) => {
      const claimed = await trx.updateTable('attendance_sessions').set({ processed_at: new Date() }).where('id', '=', id).where('processed_at', 'is', null).returning('id').executeTakeFirst();
      if (!claimed) return;
      await trx.insertInto('attendance_records').columns(['session_id', 'user_id', 'status', 'source'])
        .expression((eb) => eb.selectFrom('role_assignments').select([eb.val(id).$castTo<string>().as('session_id'), 'user_id', sql<AttendanceStatus>`'absent'::attendance_status`.as('status'), sql<string>`'system'`.as('source')]).where('event_id', '=', eventId).where('role', '=', 'participant'))
        .onConflict((oc) => oc.columns(['session_id', 'user_id']).doNothing()).execute();
      // Eğitmenin elle "katılmadı" veya "geç" yazdığı kişi de oranı düştüyse uyarılır.
      const missed = await trx.selectFrom('attendance_records').select('user_id').where('session_id', '=', id).where('status', 'in', ['absent', 'late']).execute();
      if (!missed.length) return;
      const { minPercent } = await settingsOf(trx, eventId);
      const low = await trx.selectFrom('attendance_summary as s').innerJoin('users as u', 'u.id', 's.user_id').select(['u.id', 'u.email', 's.percent']).where('s.event_id', '=', eventId).where('s.user_id', 'in', missed.map((a) => a.user_id)).where('s.percent', '<', String(minPercent)).execute();
      for (const p of low) await enqueueEmail(trx, { to: p.email, userId: p.id, eventId, template: 'attendance_warning', params: { oran: trNumber(Math.floor(Number(p.percent) * 10) / 10), sinir: String(minPercent) }, dedupeKey: `attendance:${id}:${p.id}` });
    });
  }
}
