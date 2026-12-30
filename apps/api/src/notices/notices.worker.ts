import { Inject, Injectable } from '@nestjs/common';
import type { EventRole, EventSettings } from '@gj/shared';
import { type Selectable, sql } from 'kysely';
import { IntervalWorker } from '../common/interval.worker';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database } from '../db/database';
import type { Events } from '../db/types';
import { notify } from '../mail/notices';
import { enqueueEmail, type OutgoingEmail } from '../mail/outbox';
import { formatTr } from '../training/access';
import { audienceOf } from './notices.service';

/** Zamanı gelen duyuruları dağıtır. */
@Injectable()
export class AnnouncementWorker extends IntervalWorker {
  protected override readonly everyMs = 10_000;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config) { super(); }
  async tick() {
    let n = 0;
    while (await this.next()) n++;
    return n;
  }
  /** Satır kilidi ve işaret aynı transaction'dadır: iki sunucu aynı duyuruyu iki kez dağıtamaz. */
  private next() {
    return this.db.transaction().execute(async (trx) => {
      const a = await trx.selectFrom('announcements as a').innerJoin('events as e', 'e.id', 'a.event_id').select(['a.id', 'a.event_id', 'a.title', 'a.body', 'a.send_email', sql<EventRole[]>`a.audience::text[]`.as('roles')])
        .where('a.dispatched_at', 'is', null).where('a.publish_at', '<=', new Date()).where('e.status', '=', 'published').orderBy('a.publish_at').limit(1).forUpdate('a').skipLocked().executeTakeFirst();
      if (!a) return false;
      await trx.updateTable('announcements').set({ dispatched_at: new Date() }).where('id', '=', a.id).execute();
      if (!a.roles.length) return true;
      const people = await audienceOf(trx, a.event_id, a.roles);
      const key = `announcement:${a.id}`;
      await notify(trx, { userIds: people.map((p) => p.id), eventId: a.event_id, kind: 'announcement', title: a.title, body: a.body, link: `/kamp/${a.event_id}?bolum=duyurular`, dedupeKey: key });
      if (a.send_email) for (const p of people) await enqueueEmail(trx, { to: p.email, userId: p.id, eventId: a.event_id, template: 'announcement', params: { baslik: a.title, metin: a.body }, dedupeKey: `${key}:${p.id}` });
      return true;
    });
  }
}

/**
 * Hatırlatmalar. Kaç saat önce gönderileceği etkinlik ayarından okunur, 0 kapatır.
 * dedupeKey hedef tarihi de içerir: tarih değişirse yeni hatırlatma gider, değişmezse aynı kişi ikinci kez almaz.
 */
@Injectable()
export class ReminderWorker extends IntervalWorker {
  protected override readonly everyMs = 5 * 60_000;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config) { super(); }

  async tick() {
    const events = await this.db.selectFrom('events').select(['id', 'name', 'slug', 'settings', 'application_ends_at', 'results_at', 'results_finalized_at']).where('status', '=', 'published').execute();
    let sent = 0;
    // Bir etkinlikteki sorun diğerlerinin hatırlatmasını durdurmaz.
    for (const e of events) try { sent += await this.remind(e); } catch (x) { this.log.error(`Hatırlatma gönderilemedi (${e.id}): ${(x as Error).message}`); }
    return sent;
  }

  private async remind(e: Pick<Selectable<Events>, 'id' | 'name' | 'slug' | 'settings' | 'application_ends_at' | 'results_at' | 'results_finalized_at'>) {
    const r = (e.settings as unknown as EventSettings).reminders;
    const now = new Date(), within = (h: number) => new Date(Date.now() + h * 3600_000);
    const soon = (d: Date | null, h: number) => !!d && h > 0 && d > now && d <= within(h);
    const mails: (OutgoingEmail & { dedupeKey: string })[] = [];
    const add = (p: { id: string; email: string }, template: string, key: string, params: Record<string, string>) => mails.push({ to: p.email, userId: p.id, eventId: e.id, template, params, dedupeKey: `${key}:${p.id}` });

    // Başvurmamış kişilere yalnızca uygulama içi bildirim gider; istemedikleri bir e-posta almazlar.
    if (soon(e.application_ends_at, r.application)) {
      const people = await this.db.selectFrom('users as u').select('u.id').where('u.status', '=', 'active').where((eb) => eb.not(eb.exists(eb.selectFrom('role_assignments as x').select('x.id').whereRef('x.user_id', '=', 'u.id').where((w) => w.or([w('x.event_id', '=', e.id), w('x.role', 'in', ['system_admin', 'organizer', 'instructor', 'assistant_instructor', 'jury'])]))))).execute();
      await notify(this.db, { userIds: people.map((p) => p.id), eventId: e.id, kind: 'reminder_application', title: `${e.name} başvuruları kapanıyor`, body: `Son başvuru: ${formatTr(e.application_ends_at!)}`, link: `/etkinlik/${e.slug}`, dedupeKey: `remind:application:${e.id}:${e.application_ends_at!.getTime()}` });
    }
    if (r.confirmation > 0) for (const p of await this.db.selectFrom('invitations as i').innerJoin('applications as a', 'a.id', 'i.application_id').innerJoin('users as u', 'u.id', 'a.user_id').select(['u.id', 'u.email', 'i.id as invitation', 'i.respond_by'])
      .where('a.event_id', '=', e.id).where('i.status', '=', 'pending').where('i.respond_by', '>', now).where('i.respond_by', '<=', within(r.confirmation)).execute())
      add(p, 'reminder_confirmation', `remind:confirmation:${p.invitation}`, { son_tarih: formatTr(p.respond_by) });
    if (r.training > 0) {
      const trainings = await this.db.selectFrom('trainings').selectAll().where('event_id', '=', e.id).where('cancelled_at', 'is', null).where('starts_at', '>', now).where('starts_at', '<=', within(r.training)).execute();
      for (const t of trainings) {
        const staff = await this.db.selectFrom('training_staff as s').innerJoin('users as u', 'u.id', 's.user_id').select(['u.id', 'u.email']).where('s.training_id', '=', t.id).where('u.status', '=', 'active').execute();
        for (const p of [...await audienceOf(this.db, e.id, ['participant']), ...staff]) add(p, 'reminder_training', `remind:training:${t.id}:${t.starts_at.getTime()}`, { egitim: t.title, tarih: formatTr(t.starts_at), konum: t.location || 'Yer sonra duyurulacak' });
      }
    }
    if (r.submission > 0) {
      const { rows } = await sql<{ id: string; email: string; team_id: string; team: string; deadline: Date; versions: string }>`
        SELECT u.id, u.email, t.id AS team_id, t.name AS team, d.deadline, (SELECT count(*) FROM games g JOIN game_submissions s ON s.game_id = g.id WHERE g.team_id = t.id) AS versions
        FROM teams t CROSS JOIN LATERAL (SELECT team_deadline(t.id) AS deadline) d JOIN team_members m ON m.team_id = t.id AND m.left_at IS NULL JOIN users u ON u.id = m.user_id AND u.status = 'active'
        WHERE t.event_id = ${e.id} AND d.deadline > now() AND d.deadline <= ${within(r.submission)}`.execute(this.db);
      for (const m of rows) add(m, 'reminder_submission', `remind:submission:${m.team_id}:${m.deadline.getTime()}`, { takim: m.team, son_tarih: formatTr(m.deadline), durum: Number(m.versions) ? `Şu ana kadar ${m.versions} sürüm teslim ettiniz.` : 'Henüz sürüm teslim etmediniz.' });
    }
    if (soon(e.results_at, r.jury) && !e.results_finalized_at) {
      const { rows } = await sql<{ id: string; email: string; missing: string }>`
        SELECT u.id, u.email, count(*) AS missing FROM role_assignments r JOIN users u ON u.id = r.user_id AND u.status = 'active' JOIN games g ON g.event_id = r.event_id AND EXISTS (SELECT 1 FROM game_submissions s WHERE s.game_id = g.id)
        WHERE r.event_id = ${e.id} AND r.role = 'jury' AND NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = g.team_id AND m.user_id = u.id) AND NOT EXISTS (SELECT 1 FROM jury_evaluations v WHERE v.game_id = g.id AND v.jury_id = u.id AND v.status = 'submitted') GROUP BY u.id`.execute(this.db);
      for (const j of rows) add(j, 'reminder_jury', `remind:jury:${e.id}:${e.results_at!.getTime()}`, { sayi: j.missing, son_tarih: formatTr(e.results_at!) });
    }
    if (!mails.length) return 0;
    let sent = 0;
    const done = new Set((await this.db.selectFrom('email_outbox').select('dedupe_key').where('dedupe_key', 'in', mails.map((m) => m.dedupeKey)).execute()).map((x) => x.dedupe_key));
    for (const m of mails) if (!done.has(m.dedupeKey)) { await this.db.transaction().execute((trx) => enqueueEmail(trx, m)); sent++; }
    return sent;
  }
}
