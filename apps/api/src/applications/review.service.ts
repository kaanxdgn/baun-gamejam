import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type ApplicationDetail, type applicationQuery, type ApplicationRow, BUILT_IN_FIELDS, type Category, CATEGORIES, CLASS_YEARS, APPLICATION_STATUS, type decisionSchema, type EventSettings, INVITATION_STATUS, type Page, type RankedApplication, type reviewSchema, type SelectionPreview, type verifySchema } from '@gj/shared';
import type { Response } from 'express';
import { sql } from 'kysely';
import type { z } from 'zod';
import { likePattern } from '../admin/audit.service';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { toCsv } from '../common/csv';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import { readCriteria, readFields } from '../events/config.service';
import { FilesService } from '../files/files.service';
import { decide, inviteNext } from './decisions';
import { GithubService } from './github.service';

const round = (n: number) => Math.round(n * 100) / 100;

/** Organizatörün başvuru işlemleri. Her sorgu event_id ile de sınırlıdır; yetki alınan etkinlik dışındaki başvuruya ulaşılamaz. */
@Injectable()
export class ReviewService {
  constructor(@Inject(DATABASE) private readonly db: Database, private readonly files: FilesService, private readonly gh: GithubService) {}

  private rows(eventId: string, userId: string) {
    return this.db.selectFrom('applications as a').innerJoin('faculties as f', 'f.id', 'a.faculty_id').innerJoin('departments as d', 'd.id', 'a.department_id').where('a.event_id', '=', eventId)
      .select(['a.id', 'a.full_name', 'a.email', 'a.student_no', 'f.name as faculty', 'd.name as department', 'a.class_year', 'a.gpa', 'a.category', 'a.status', 'a.previously_rejected', 'a.student_verified_at', 'a.created_at'])
      .select((eb) => [
        eb.selectFrom('application_reviews as r').whereRef('r.application_id', '=', 'a.id').select((b) => b.fn.countAll<string>().as('n')).as('review_count'),
        eb.exists(eb.selectFrom('application_reviews as r').select('r.id').whereRef('r.application_id', '=', 'a.id').where('r.reviewer_id', '=', userId)).as('mine'),
        eb.selectFrom('invitations as i').whereRef('i.application_id', '=', 'a.id').select('i.status').orderBy('i.created_at', 'desc').limit(1).as('invitation'),
      ]);
  }
  private filter(eventId: string, userId: string, q: z.infer<typeof applicationQuery>) {
    let r = this.rows(eventId, userId);
    if (q.search) r = r.where((eb) => eb.or([eb('a.full_name', 'ilike', likePattern(q.search)), eb('a.student_no', 'like', likePattern(q.search)), eb(sql<string>`a.email::text`, 'ilike', likePattern(q.search))]));
    if (q.status) r = r.where('a.status', '=', q.status);
    if (q.category) r = r.where('a.category', '=', q.category);
    if (q.classYear !== undefined) r = r.where('a.class_year', '=', q.classYear);
    if (q.facultyId) r = r.where('a.faculty_id', '=', q.facultyId);
    if (q.repeat) r = r.where('a.previously_rejected', '=', true);
    if (q.review) r = r.where((eb) => { const e = eb.exists(eb.selectFrom('application_reviews as x').select('x.id').whereRef('x.application_id', '=', 'a.id').where('x.reviewer_id', '=', userId)); return q.review === 'mine' ? e : eb.not(e); });
    return r;
  }

  async list(auth: Auth, eventId: string, q: z.infer<typeof applicationQuery>): Promise<Page<ApplicationRow>> {
    const base = this.filter(eventId, auth.userId, q);
    const total = await base.clearSelect().select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirstOrThrow();
    const rows = await base.orderBy(`a.${q.sort}`, q.sort === 'full_name' ? 'asc' : 'desc').orderBy('a.id').limit(q.pageSize).offset((q.page - 1) * q.pageSize).execute();
    return { items: rows.map(toRow), total: Number(total.n), page: q.page, pageSize: q.pageSize };
  }

  private async find(db: Queryable, eventId: string, id: string) {
    const a = await db.selectFrom('applications').selectAll().where('id', '=', id).where('event_id', '=', eventId).executeTakeFirst();
    if (!a) throw notFound('Başvuru bulunamadı.');
    return a;
  }

  /** Diğer organizatörlerin puanları, kişi kendi puanını verene kadar gizlidir. Özel notu yalnızca yazan görür. */
  async detail(auth: Auth, eventId: string, id: string): Promise<ApplicationDetail> {
    const a = await this.find(this.db, eventId, id);
    const [row, file, fields, criteria, reviews, scores, board, decisions, emails, invite] = await Promise.all([
      this.rows(eventId, auth.userId).where('a.id', '=', id).executeTakeFirstOrThrow(),
      this.db.selectFrom('files').select('original_name').where('id', '=', a.transcript_file_id).executeTakeFirstOrThrow(),
      readFields(this.db, eventId), readCriteria(this.db, eventId, 'application'),
      this.db.selectFrom('application_reviews as r').innerJoin('users as u', 'u.id', 'r.reviewer_id').select(['r.id', 'r.reviewer_id', 'r.private_note', 'u.full_name']).where('r.application_id', '=', id).orderBy('u.full_name').execute(),
      this.db.selectFrom('application_scores as s').innerJoin('application_reviews as r', 'r.id', 's.review_id').selectAll('s').where('r.application_id', '=', id).execute(),
      this.db.selectFrom('application_scoreboard').select('bonus').where('application_id', '=', id).executeTakeFirstOrThrow(),
      this.db.selectFrom('selection_decisions as s').leftJoin('users as u', 'u.id', 's.decided_by').select(['s.from_status', 's.to_status', 's.is_manual', 's.reason', 'u.full_name', 's.created_at']).where('s.application_id', '=', id).orderBy('s.created_at', 'desc').execute(),
      this.db.selectFrom('email_outbox').select(['id', 'template_key', 'status', 'created_at']).where('event_id', '=', eventId).where('user_id', '=', a.user_id).orderBy('created_at', 'desc').limit(20).execute(),
      this.db.selectFrom('invitations').select('respond_by').where('application_id', '=', id).orderBy('created_at', 'desc').limit(1).executeTakeFirst(),
    ]);
    const visible = reviews.filter((r) => row.mine || r.reviewer_id === auth.userId);
    const answers = { ...(a.extra as Record<string, unknown>), ...Object.fromEntries(BUILT_IN_FIELDS.map((k) => [k, a[k]])) };
    return {
      ...toRow(row), phone: a.phone, githubUrl: a.github_url, transcriptName: file.original_name, respondBy: invite?.respond_by.toISOString() ?? null, criteria, version: a.version, bonus: Number(board.bonus), hiddenReviews: reviews.length - visible.length,
      answers: Object.entries(answers).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => ({ label: fields.find((f) => f.key === k)?.label ?? k, value: v === true ? 'Evet' : Array.isArray(v) ? v.join(', ') : String(v) })),
      reviews: visible.map((r) => {
        const own = Object.fromEntries(scores.filter((s) => s.review_id === r.id).map((s) => [s.criterion_id, Number(s.score)]));
        return { reviewer: r.full_name, mine: r.reviewer_id === auth.userId, scores: own, total: round(criteria.reduce((t, c) => t + (((own[c.id] ?? c.minScore) - c.minScore) / (c.maxScore - c.minScore)) * c.weight, 0)), privateNote: r.reviewer_id === auth.userId ? r.private_note : null };
      }),
      decisions: decisions.map((d) => ({ from: d.from_status, to: d.to_status, manual: d.is_manual, reason: d.reason, by: d.full_name, at: d.created_at.toISOString() })),
      emails: emails.map((m) => ({ id: m.id, templateKey: m.template_key, status: m.status, at: m.created_at.toISOString() })),
    };
  }

  async transcript(auth: Auth, eventId: string, id: string, res: Response, ip: string) {
    const a = await this.find(this.db, eventId, id);
    await audit(this.db, { actorId: auth.userId, action: 'application.transcript_viewed', eventId, entityType: 'application', entityId: id, ip });
    return this.files.sendPrivate(a.transcript_file_id, res);
  }
  async github(eventId: string, id: string) { return this.gh.summary((await this.find(this.db, eventId, id)).github_url); }

  private locked<T>(eventId: string, fn: (trx: Trx) => Promise<T>) {
    return this.db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('events').select('status').where('id', '=', eventId).forUpdate().executeTakeFirst();
      if (!e) throw forbidden();
      if (e.status === 'archived') throw conflict('archived', 'Arşivlenmiş etkinlik değiştirilemez.');
      return fn(trx);
    });
  }

  async review(auth: Auth, eventId: string, id: string, input: z.infer<typeof reviewSchema>, ip: string) {
    await this.locked(eventId, async (trx) => {
      const a = await this.find(trx, eventId, id);
      if (a.user_id === auth.userId) throw forbidden('Kendi başvurunu puanlayamazsın.');
      if (a.status !== 'submitted' && a.status !== 'waitlisted') throw conflict('decided', 'Sonuçlanan başvurunun puanı değiştirilemez.');
      const criteria = await readCriteria(trx, eventId, 'application');
      const errors: Record<string, string> = {};
      for (const c of criteria) { const v = input.scores[c.id]; if (v === undefined || !(v >= c.minScore && v <= c.maxScore)) errors[`scores.${c.id}`] = `${c.minScore} ile ${c.maxScore} arasında bir puan ver`; }
      if (!criteria.length) throw conflict('no_criteria', 'Önce değerlendirme kriterlerini ekle.');
      if (Object.keys(errors).length) throw badRequest('validation', 'Bütün kriterlere geçerli puan ver.', errors);
      const { id: reviewId } = await trx.insertInto('application_reviews').values({ application_id: id, reviewer_id: auth.userId, private_note: input.privateNote })
        .onConflict((oc) => oc.columns(['application_id', 'reviewer_id']).doUpdateSet({ private_note: input.privateNote, updated_at: new Date() })).returning('id').executeTakeFirstOrThrow();
      await trx.deleteFrom('application_scores').where('review_id', '=', reviewId).execute();
      await trx.insertInto('application_scores').values(criteria.map((c) => ({ review_id: reviewId, criterion_id: c.id, score: input.scores[c.id] }))).execute();
      await audit(trx, { actorId: auth.userId, action: 'application.reviewed', eventId, entityType: 'application', entityId: id, ip });
    });
  }

  async verify(auth: Auth, eventId: string, id: string, { verified, version }: z.infer<typeof verifySchema>, ip: string) {
    await this.locked(eventId, async (trx) => {
      const a = await this.find(trx, eventId, id);
      if (a.user_id === auth.userId) throw forbidden('Kendi başvurunu onaylayamazsın.');
      if (version !== undefined && version !== a.version) throw conflict('stale', 'Aday, sen bakarken başvurusunu değiştirdi. Sayfayı yenileyip güncel transkripti incele.');
      if (!verified && a.status === 'accepted') throw conflict('decided', 'Kabul edilmiş adayın öğrenci onayı kaldırılamaz.');
      await trx.updateTable('applications').set(verified ? { student_verified_at: new Date(), student_verified_by: auth.userId } : { student_verified_at: null, student_verified_by: null }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: verified ? 'application.verified' : 'application.verification_removed', eventId, entityType: 'application', entityId: id, ip });
    });
  }

  async manualDecision(auth: Auth, eventId: string, id: string, input: z.infer<typeof decisionSchema>, ip: string) {
    await this.locked(eventId, async (trx) => {
      const a = await this.find(trx, eventId, id);
      if (a.user_id === auth.userId) throw forbidden('Kendi başvurun hakkında karar veremezsin.');
      await decide(trx, a, input.status, { actorId: auth.userId, manual: true, reason: input.reason });
      await audit(trx, { actorId: auth.userId, action: 'application.decided', eventId, entityType: 'application', entityId: id, detail: { from: a.status, to: input.status, reason: input.reason }, ip });
      if (a.status === 'accepted') await inviteNext(trx, eventId, a.category, a.id);
    });
  }

  /** Eşitlikte sırayla: yüksek ortalama puan, yüksek not ortalaması, önce başvuran. Sonuç her hesapta aynıdır. */
  private async compute(db: Queryable, eventId: string): Promise<SelectionPreview> {
    const e = await db.selectFrom('events').select(['programmer_quota', 'designer_quota', 'settings']).where('id', '=', eventId).executeTakeFirst();
    if (!e) throw forbidden();
    const waitlist = (e.settings as unknown as EventSettings).selection.waitlist;
    const rows = await db.selectFrom('applications as a').innerJoin('application_scoreboard as s', 's.application_id', 'a.id').where('a.event_id', '=', eventId).where('s.event_id', '=', eventId) // İkinci koşul görünümü daraltır; olmazsa bütün yılların puanı hesaplanır.
      .select(['a.id', 'a.full_name', 'a.class_year', 'a.status', 'a.category', 'a.previously_rejected', 'a.student_verified_at', 's.review_count', 's.average_score', 's.bonus'])
      .orderBy(sql`s.average_score + s.bonus`, (o) => o.desc().nullsLast()).orderBy('s.average_score', 'desc').orderBy('a.gpa', 'desc').orderBy('a.created_at').orderBy('a.id').execute();
    const open = rows.filter((r) => r.status === 'submitted' || r.status === 'waitlisted');
    const problem = (r: (typeof rows)[number]) => (!r.student_verified_at ? 'Öğrenci durumu onaylanmadı' : r.average_score === null ? 'Henüz puanlanmadı' : null);
    const categories = (Object.keys(CATEGORIES) as Category[]).map((category) => {
      const quota = category === 'programmer' ? e.programmer_quota : e.designer_quota;
      const taken = rows.filter((r) => r.category === category && r.status === 'accepted').length;
      const seats = Math.max(0, quota - taken);
      const ranked = open.filter((r) => r.category === category && !problem(r)).map((r, i): RankedApplication => ({
        id: r.id, fullName: r.full_name, classYear: r.class_year, status: r.status, average: round(Number(r.average_score)), bonus: Number(r.bonus), final: round(Number(r.average_score) + Number(r.bonus)), reviewCount: Number(r.review_count), previouslyRejected: r.previously_rejected,
        proposed: i < seats ? 'accepted' : i < seats + waitlist[category] ? 'waitlisted' : 'rejected',
      }));
      return { category, quota, taken, ranked };
    });
    const token = createHash('sha256').update(JSON.stringify(categories.map((c) => c.ranked.map((r) => [r.id, r.proposed])))).digest('hex');
    return { token, categories, blocked: open.flatMap((r) => { const reason = problem(r); return reason ? [{ id: r.id, fullName: r.full_name, reason }] : []; }) };
  }
  preview(eventId: string) { return this.compute(this.db, eventId); }

  /** token, organizatörün ekranda gördüğü listenin özetidir. Arada puan değiştiyse liste uygulanmaz. */
  async apply(auth: Auth, eventId: string, token: string, ip: string) {
    return this.locked(eventId, async (trx) => {
      const e = await trx.selectFrom('events').select(['application_ends_at', 'status']).where('id', '=', eventId).executeTakeFirstOrThrow();
      if (e.status !== 'published' || !e.application_ends_at || e.application_ends_at.getTime() > Date.now()) throw conflict('applications_open', 'Seçim, başvuru süresi bittikten sonra uygulanabilir.');
      const plan = await this.compute(trx, eventId);
      if (plan.token !== token) throw conflict('stale', 'Liste sen bakarken değişti. Yeni sıralamayı inceleyip tekrar dene.');
      const counts = { accepted: 0, waitlisted: 0, rejected: 0 };
      let moved = 0;
      for (const c of plan.categories) {
        let rank = 0;
        for (const r of c.ranked) {
          const a = await this.find(trx, eventId, r.id);
          if (r.proposed === 'waitlisted') rank++;
          if (a.status === r.proposed) {
            // Zaten yedekte: yalnızca sırası güncellenir, aynı e-posta ikinci kez gitmez.
            if (a.waitlist_rank !== rank) { await trx.updateTable('applications').set({ waitlist_rank: rank }).where('id', '=', a.id).execute(); moved++; }
            continue;
          }
          await decide(trx, a, r.proposed, { actorId: auth.userId, manual: false, reason: `Puan sıralaması: ${r.final}`, ...(r.proposed === 'waitlisted' && { rank }) });
          counts[r.proposed]++;
        }
      }
      if (!counts.accepted && !counts.waitlisted && !counts.rejected && !moved) throw conflict('nothing_to_apply', 'Uygulanacak yeni bir sonuç yok.');
      await audit(trx, { actorId: auth.userId, action: 'selection.applied', eventId, entityType: 'event', entityId: eventId, detail: counts, ip });
      return counts;
    });
  }

  async exportCsv(auth: Auth, eventId: string, q: z.infer<typeof applicationQuery>, ip: string) {
    const rows = await this.filter(eventId, auth.userId, q).innerJoin('application_scoreboard as s', 's.application_id', 'a.id').where('s.event_id', '=', eventId).select(['a.phone', 's.average_score', 's.bonus']).orderBy('a.category').orderBy('a.full_name').execute();
    await audit(this.db, { actorId: auth.userId, action: 'application.exported', eventId, entityType: 'event', entityId: eventId, detail: { count: rows.length }, ip });
    const head = ['Ad soyad', 'Öğrenci no', 'E-posta', 'Telefon', 'Fakülte', 'Bölüm', 'Sınıf', 'Not ortalaması', 'Kategori', 'Durum', 'Davet', 'Önceden reddedildi', 'Puan', 'Öncelik puanı'];
    const tr = (n: unknown) => (n === null ? '' : String(round(Number(n))).replace('.', ','));
    return toCsv([head, ...rows.map((r) => [r.full_name, r.student_no, r.email, r.phone, r.faculty, r.department, CLASS_YEARS[r.class_year], tr(r.gpa), CATEGORIES[r.category], APPLICATION_STATUS[r.status], r.invitation ? INVITATION_STATUS[r.invitation] : '', r.previously_rejected ? 'Evet' : 'Hayır', tr(r.average_score), tr(r.bonus)])]);
  }
}

type Raw = Awaited<ReturnType<ReturnType<ReviewService['rows']>['executeTakeFirstOrThrow']>>;
const toRow = (r: Raw): ApplicationRow => ({
  id: r.id, fullName: r.full_name, email: r.email, studentNo: r.student_no, faculty: r.faculty, department: r.department, classYear: r.class_year, gpa: Number(r.gpa), category: r.category, status: r.status,
  previouslyRejected: r.previously_rejected, verified: !!r.student_verified_at, reviewCount: Number(r.review_count), reviewedByMe: Boolean(r.mine), invitation: r.invitation, createdAt: r.created_at.toISOString(),
});
