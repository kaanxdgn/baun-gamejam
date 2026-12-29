import { Inject, Injectable } from '@nestjs/common';
import { type adjustmentSchema, type Earning, EARNING_STATUS, type FeeReport, type paymentSchema, type PersonTotal, type rateSchema, STAFF_ROLES } from '@gj/shared';
import type { z } from 'zod';
import { type Auth, isAdmin } from '../common/access';
import { audit } from '../common/audit';
import { toCsv, trNumber } from '../common/csv';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Trx } from '../db/database';
import { formatTr, isOrganizer, lockActiveEvent } from './access';

const toKurus = (tl: number) => Math.round(tl * 100);
const toTl = (k: string | number | bigint | null) => (k === null ? null : Number(k) / 100);
/** Kuruş ve dakika tam sayıdır; tek yuvarlama burada yapılır. */
export const amountKurus = (minutes: number, hourlyKurus: number) => Math.round((minutes * hourlyKurus) / 60);

@Injectable()
export class FeesService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private async earnings(eventId: string, userId?: string): Promise<Earning[]> {
    let q = this.db.selectFrom('earnings as e').innerJoin('trainings as t', 't.id', 'e.training_id').innerJoin('users as u', 'u.id', 'e.user_id').selectAll('e').select(['t.title', 't.starts_at', 't.ends_at', 'u.full_name']).where('t.event_id', '=', eventId).orderBy('t.starts_at').orderBy('u.full_name');
    if (userId) q = q.where('e.user_id', '=', userId);
    const rows = await q.execute();
    if (!rows.length) return [];
    const adj = await this.db.selectFrom('earning_adjustments as a').innerJoin('users as u', 'u.id', 'a.adjusted_by').select(['a.earning_id', 'a.old_values', 'a.new_values', 'a.reason', 'a.created_at', 'u.full_name']).where('a.earning_id', 'in', rows.map((r) => r.id)).orderBy('a.created_at', 'desc').execute();
    type V = { minutes: number; amountKurus: number };
    return rows.map((e) => ({
      id: e.id, trainingId: e.training_id, trainingTitle: e.title, startsAt: e.starts_at.toISOString(), ended: e.ends_at.getTime() <= Date.now(), userId: e.user_id, fullName: e.full_name, role: e.role,
      plannedMinutes: e.planned_minutes, actualMinutes: e.actual_minutes, approvedMinutes: e.approved_minutes, hourlyRate: toTl(e.rate_kurus_snapshot), amount: toTl(e.amount_kurus), status: e.status,
      approvedAt: e.approved_at?.toISOString() ?? null, paidAt: e.paid_at?.toISOString() ?? null, note: e.payment_note,
      adjustments: adj.filter((a) => a.earning_id === e.id).map((a) => { const [o, n] = [a.old_values as unknown as V, a.new_values as unknown as V]; return { oldAmount: o.amountKurus / 100, newAmount: n.amountKurus / 100, oldMinutes: o.minutes, newMinutes: n.minutes, reason: a.reason, by: a.full_name, at: a.created_at.toISOString() }; }),
    }));
  }
  mine(auth: Auth, eventId: string) { return this.earnings(eventId, auth.userId); }

  async report(eventId: string): Promise<FeeReport> {
    const [earnings, rates] = await Promise.all([
      this.earnings(eventId),
      this.db.selectFrom('fee_rates as r').innerJoin('users as u', 'u.id', 'r.user_id').leftJoin('trainings as t', 't.id', 'r.training_id').select(['r.id', 'r.user_id', 'u.full_name', 'r.role', 'r.training_id', 't.title', 'r.hourly_rate_kurus']).where('r.event_id', '=', eventId).orderBy('u.full_name').orderBy('r.training_id', (o) => o.asc().nullsFirst()).execute(),
    ]);
    const people = new Map<string, PersonTotal>();
    for (const e of earnings) {
      const p = people.get(e.userId) ?? { userId: e.userId, fullName: e.fullName, minutes: 0, amount: 0, paid: 0 };
      p.minutes += e.approvedMinutes ?? 0; p.amount += toKurus(e.amount ?? 0); if (e.status === 'paid') p.paid += toKurus(e.amount ?? 0);
      people.set(e.userId, p);
    }
    const list = [...people.values()];
    const sum = (k: 'minutes' | 'amount' | 'paid') => list.reduce((s, p) => s + p[k], 0);
    return {
      earnings, rates: rates.map((r) => ({ id: r.id, userId: r.user_id, fullName: r.full_name, role: r.role, trainingId: r.training_id, trainingTitle: r.title, hourlyRate: Number(r.hourly_rate_kurus) / 100 })),
      people: list.map((p) => ({ ...p, amount: p.amount / 100, paid: p.paid / 100 })), totalMinutes: sum('minutes'), totalAmount: sum('amount') / 100, totalPaid: sum('paid') / 100,
    };
  }

  /** Yalnızca henüz onaylanmamış süreleri etkiler; onaylı hakediş kendi ücret kopyasını taşır. */
  async setRate(auth: Auth, eventId: string, r: z.infer<typeof rateSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      if (r.userId === auth.userId && !isAdmin(auth)) throw forbidden('Kendi ücretini belirleyemezsin.');
      const role = await trx.selectFrom('role_assignments').select('id').where('event_id', '=', eventId).where('user_id', '=', r.userId).where('role', '=', r.role).executeTakeFirst();
      if (!role) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { userId: 'Bu kişinin bu etkinlikte o görevi yok' });
      const kurus = toKurus(r.hourlyRate);
      await trx.insertInto('fee_rates').values({ event_id: eventId, user_id: r.userId, role: r.role, training_id: r.trainingId, hourly_rate_kurus: kurus, updated_by: auth.userId })
        .onConflict((oc) => oc.columns(['event_id', 'user_id', 'role', 'training_id']).doUpdateSet({ hourly_rate_kurus: kurus, updated_by: auth.userId, updated_at: new Date() })).execute();
      await audit(trx, { actorId: auth.userId, action: 'fee.rate_set', eventId, entityType: 'user', entityId: r.userId, detail: { role: r.role, trainingId: r.trainingId, hourlyRate: r.hourlyRate }, ip });
    });
  }
  async removeRate(auth: Auth, eventId: string, id: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      const r = await trx.deleteFrom('fee_rates').where('id', '=', id).where('event_id', '=', eventId).returning('user_id').executeTakeFirst();
      if (!r) throw notFound('Ücret kaydı bulunamadı.');
      if (r.user_id === auth.userId && !isAdmin(auth)) throw forbidden('Kendi ücretini değiştiremezsin.');
      await audit(trx, { actorId: auth.userId, action: 'fee.rate_removed', eventId, entityType: 'user', entityId: r.user_id, ip });
    });
  }

  private change(eventId: string, id: string, fn: (trx: Trx, e: Awaited<ReturnType<FeesService['load']>>) => Promise<void>) {
    return this.db.transaction().execute(async (trx) => { await lockActiveEvent(trx, eventId); await fn(trx, await this.load(trx, eventId, id)); });
  }
  private async load(trx: Trx, eventId: string, id: string) {
    const e = await trx.selectFrom('earnings as e').innerJoin('trainings as t', 't.id', 'e.training_id').selectAll('e').select('t.ends_at').where('e.id', '=', id).where('t.event_id', '=', eventId).forUpdate('e').executeTakeFirst();
    if (!e) throw notFound('Hakediş bulunamadı.');
    return e;
  }

  /** Kişi gerçekleşen süresini kendisi bildirebilir; ödemeye esas süreyi organizatör onaylar. */
  async reportActual(auth: Auth, eventId: string, id: string, minutes: number, ip: string) {
    await this.change(eventId, id, async (trx, e) => {
      // Başkasının hakedişi "bulunamadı" döner; var olduğu bilgisi de sızmaz.
      if (e.user_id !== auth.userId && !isOrganizer(auth, eventId)) throw notFound('Hakediş bulunamadı.');
      if (e.status !== 'draft') throw conflict('approved', 'Süre onaylandı, artık değiştirilemez.');
      if (e.ends_at.getTime() > Date.now()) throw conflict('not_finished', 'Süre, eğitim bittikten sonra girilebilir.');
      await trx.updateTable('earnings').set({ actual_minutes: minutes, version: e.version + 1 }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'earning.reported', eventId, entityType: 'earning', entityId: id, detail: { minutes }, ip });
    });
  }

  async approve(auth: Auth, eventId: string, id: string, minutes: number, ip: string) {
    await this.change(eventId, id, async (trx, e) => {
      this.notOwn(auth, e.user_id);
      if (e.status !== 'draft') throw conflict('approved', 'Bu süre zaten onaylandı.');
      if (e.ends_at.getTime() > Date.now()) throw conflict('not_finished', 'Süre, eğitim bittikten sonra onaylanabilir.');
      const rate = await trx.selectFrom('fee_rates').select('hourly_rate_kurus').where('event_id', '=', eventId).where('user_id', '=', e.user_id).where('role', '=', e.role)
        .where((eb) => eb.or([eb('training_id', '=', e.training_id), eb('training_id', 'is', null)])).orderBy('training_id', (o) => o.asc().nullsLast()).limit(1).executeTakeFirst();
      if (!rate) throw conflict('no_rate', 'Önce bu kişi için saatlik ücret belirle.');
      const kurus = Number(rate.hourly_rate_kurus);
      await trx.updateTable('earnings').set({ actual_minutes: e.actual_minutes ?? minutes, approved_minutes: minutes, rate_kurus_snapshot: kurus, amount_kurus: amountKurus(minutes, kurus), status: 'pending_payment', approved_by: auth.userId, approved_at: new Date(), version: e.version + 1 }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'earning.approved', eventId, entityType: 'earning', entityId: id, detail: { minutes, hourlyRate: kurus / 100 }, ip });
    });
  }

  async setPayment(auth: Auth, eventId: string, id: string, p: z.infer<typeof paymentSchema>, ip: string) {
    await this.change(eventId, id, async (trx, e) => {
      this.notOwn(auth, e.user_id);
      if (`${e.status}>${p.status}` !== 'pending_payment>approved' && `${e.status}>${p.status}` !== 'approved>paid') throw conflict('invalid_transition', `Bu hakedişin durumu “${EARNING_STATUS[e.status]}”. Önce ödeme onaylanır, sonra ödendi olarak işaretlenir.`);
      const paidAt = p.status === 'paid' ? new Date(p.paidAt ?? Date.now()) : null;
      if (paidAt && paidAt.getTime() > Date.now() + 86_400_000) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { paidAt: 'Ödeme tarihi ileri bir tarih olamaz' });
      await trx.updateTable('earnings').set({ status: p.status, paid_at: paidAt, payment_note: p.note ?? e.payment_note, version: e.version + 1 }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: p.status === 'paid' ? 'earning.paid' : 'earning.payment_approved', eventId, entityType: 'earning', entityId: id, detail: { note: p.note ?? null }, ip });
    });
  }

  /** Onaylı kaydı değiştirmenin tek yolu. Eski ve yeni değer, gerekçe ve kişi silinemez biçimde saklanır. */
  async adjust(auth: Auth, eventId: string, id: string, a: z.infer<typeof adjustmentSchema>, ip: string) {
    await this.change(eventId, id, async (trx, e) => {
      this.notOwn(auth, e.user_id);
      if (e.status === 'draft') throw conflict('not_approved', 'Onaylanmamış süre için düzeltme gerekmez.');
      const rate = toKurus(a.hourlyRate);
      const before = { minutes: e.approved_minutes, rateKurus: Number(e.rate_kurus_snapshot), amountKurus: Number(e.amount_kurus) };
      const after = { minutes: a.minutes, rateKurus: rate, amountKurus: amountKurus(a.minutes, rate) };
      if (before.minutes === after.minutes && before.rateKurus === after.rateKurus) throw conflict('no_change', 'Süre ve ücret aynı, düzeltilecek bir şey yok.');
      await trx.insertInto('earning_adjustments').values({ earning_id: id, old_values: JSON.stringify(before), new_values: JSON.stringify(after), reason: a.reason, adjusted_by: auth.userId }).execute();
      await trx.updateTable('earnings').set({ approved_minutes: after.minutes, rate_kurus_snapshot: rate, amount_kurus: after.amountKurus, version: e.version + 1 }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'earning.adjusted', eventId, entityType: 'earning', entityId: id, detail: { before, after, reason: a.reason }, ip });
    });
  }
  private notOwn(auth: Auth, userId: string) { if (userId === auth.userId && !isAdmin(auth)) throw forbidden('Kendi hakedişini onaylayamazsın. Başka bir organizatör veya sistem yöneticisi yapmalı.'); }

  async exportCsv(auth: Auth, eventId: string, ip: string) {
    const r = await this.report(eventId);
    await audit(this.db, { actorId: auth.userId, action: 'earning.exported', eventId, entityType: 'event', entityId: eventId, ip });
    return toCsv([
      ['Kişi', 'Görev', 'Eğitim', 'Tarih', 'Planlanan dakika', 'Gerçekleşen dakika', 'Onaylanan dakika', 'Saatlik ücret (TL)', 'Tutar (TL)', 'Durum', 'Ödeme tarihi', 'Açıklama', 'Düzeltme sayısı'],
      ...r.earnings.map((e) => [e.fullName, STAFF_ROLES[e.role], e.trainingTitle, formatTr(new Date(e.startsAt)), String(e.plannedMinutes), trNumber(e.actualMinutes), trNumber(e.approvedMinutes), trNumber(e.hourlyRate), trNumber(e.amount), EARNING_STATUS[e.status], e.paidAt ? formatTr(new Date(e.paidAt)) : '', e.note ?? '', String(e.adjustments.length)]),
      ['Toplam', '', '', '', '', '', String(r.totalMinutes), '', trNumber(r.totalAmount), `Ödenen: ${trNumber(r.totalPaid)}`, '', '', ''],
    ]);
  }
}
