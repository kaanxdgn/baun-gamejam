import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type Certificate, type CertificateAdmin, CERTIFICATE_FIELDS, type CertificateCheck, type CertificateKind, CERTIFICATE_KINDS, type CertificateTemplate, type CertificateTemplateInput, type issueOneSchema } from '@gj/shared';
import { type Selectable, sql } from 'kysely';
import type { z } from 'zod';
import type { Auth } from '../common/access';
import { audit } from '../common/audit';
import { trNumber } from '../common/csv';
import { AppError, badRequest, conflict, notFound } from '../common/errors';
import { IntervalWorker } from '../common/interval.worker';
import { certificatePdf } from '../common/pdf';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database, type Queryable, type Trx } from '../db/database';
import type { Certificates, Events } from '../db/types';
import { enqueueEmail } from '../mail/outbox';
import { render } from '../mail/templates';
import { lockActiveEvent } from '../training/access';

const KINDS = Object.keys(CERTIFICATE_KINDS) as CertificateKind[];
const base = { auto: true, minAttendance: 0, requireSubmission: false, signName: '', signTitle: '' };
/** Şablon kaydedilmemişse kullanılan metinler. */
export const DEFAULT_CERTIFICATES: Record<CertificateKind, CertificateTemplateInput> = {
  participant: { ...base, title: 'Katılım Belgesi', body: '{{etkinlik}} {{yil}} kapsamındaki eğitimlere {{saat}} saat katıldı ve Game Jam’i {{takim}} takımıyla tamamladı.', minAttendance: 70, requireSubmission: true },
  instructor: { ...base, title: 'Eğitmen Belgesi', body: '{{etkinlik}} {{yil}} kapsamında toplam {{saat}} saat eğitim verdi: {{egitimler}}.' },
  assistant_instructor: { ...base, title: 'Yardımcı Eğitmen Belgesi', body: '{{etkinlik}} {{yil}} kapsamında toplam {{saat}} saat eğitime yardımcı oldu: {{egitimler}}.' },
  jury: { ...base, title: 'Jüri Üyeliği Belgesi', body: '{{etkinlik}} {{yil}} yarışmasında {{oyun_sayisi}} oyunu değerlendirerek jüri üyeliği yaptı.' },
  award: { ...base, title: 'Ödül Belgesi', body: '{{etkinlik}} {{yil}} yarışmasında, {{takim}} takımının {{oyun}} oyunuyla “{{odul}}” ödülünü kazandı.' },
};
interface Candidate { kind: CertificateKind; userId: string; fullName: string; email: string; awardId: string | null; eligible: boolean; note: string; vars: Record<string, string> }

/** Tahmin edilemesin diye rastgele; karışan harfler (0/O, 1/I/L) yok. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newSerial = (year: number) => `BAUN-${year}-${Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

@Injectable()
export class CertificatesService {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) private readonly config: Config) {}

  async templates(eventId: string, db: Queryable = this.db): Promise<CertificateTemplate[]> {
    const rows = await db.selectFrom('certificate_templates').selectAll().where('event_id', '=', eventId).execute();
    return KINDS.map((kind) => {
      const r = rows.find((x) => x.kind === kind);
      return { kind, ...DEFAULT_CERTIFICATES[kind], ...(r && { title: r.title, body: r.body, ...(r.conditions as object), ...(r.design as object) }), autoIssuedAt: r?.auto_issued_at?.toISOString() ?? null };
    });
  }
  async saveTemplate(auth: Auth, eventId: string, kind: CertificateKind, t: CertificateTemplateInput, ip: string) {
    const wrong = [...t.body.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]).find((k) => !CERTIFICATE_FIELDS[kind].includes(k));
    if (wrong !== undefined) throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', { body: `{{${wrong}}} bu belgede kullanılamaz` });
    const row = { title: t.title, body: t.body, conditions: JSON.stringify({ auto: t.auto, minAttendance: t.minAttendance, requireSubmission: t.requireSubmission }), design: JSON.stringify({ signName: t.signName, signTitle: t.signTitle }) };
    await this.db.transaction().execute(async (trx) => {
      await lockActiveEvent(trx, eventId);
      await trx.insertInto('certificate_templates').values({ event_id: eventId, kind, ...row }).onConflict((oc) => oc.columns(['event_id', 'kind']).doUpdateSet(row)).execute();
      await audit(trx, { actorId: auth.userId, action: 'certificate.template_saved', eventId, detail: { kind }, ip });
    });
  }

  /** Belgeyi hak edebilecek herkes ve koşulu sağlayıp sağlamadığı. Kurallar şablondaki koşullardan okunur. Kişisel verisi silinmiş hesap, arşivde rolü kalsa da listeye girmez. */
  private async candidates(db: Queryable, e: Selectable<Events>, templates: CertificateTemplate[]): Promise<Candidate[]> {
    const common = { etkinlik: e.name, yil: String(e.year) };
    const rule = (k: CertificateKind) => templates.find((t) => t.kind === k)!;
    const p = rule('participant');
    const { rows: people } = await sql<{ id: string; full_name: string; email: string; percent: string | null; minutes: string | null; team: string | null; game: string | null; submitted: boolean }>`
      SELECT u.id, u.full_name, u.email, s.percent, m.minutes, t.name AS team, g.name AS game, EXISTS (SELECT 1 FROM game_submissions x WHERE x.game_id = g.id) AS submitted
      FROM role_assignments r JOIN users u ON u.id = r.user_id
      LEFT JOIN attendance_summary s ON s.event_id = r.event_id AND s.user_id = u.id
      LEFT JOIN LATERAL (SELECT sum(extract(epoch FROM tr.ends_at - tr.starts_at) / 60) AS minutes FROM trainings tr WHERE tr.event_id = r.event_id AND tr.cancelled_at IS NULL
        AND EXISTS (SELECT 1 FROM attendance_sessions a JOIN attendance_records c ON c.session_id = a.id WHERE a.training_id = tr.id AND c.user_id = u.id AND c.status IN ('present', 'late'))) m ON true
      LEFT JOIN team_members tm ON tm.event_id = r.event_id AND tm.user_id = u.id AND tm.left_at IS NULL LEFT JOIN teams t ON t.id = tm.team_id LEFT JOIN games g ON g.team_id = t.id
      WHERE r.event_id = ${e.id} AND r.role = 'participant' AND u.erased_at IS NULL ORDER BY u.full_name`.execute(db);
    const out: Candidate[] = people.map((x) => {
      const lacks = [p.minAttendance > 0 && Number(x.percent ?? 0) < p.minAttendance && (x.percent === null ? 'yoklama kaydı yok' : `devam %${trNumber(Math.floor(Number(x.percent)))}, en az %${p.minAttendance} gerekli`), p.requireSubmission && !x.submitted && 'teslim edilmiş oyunu yok'].filter(Boolean);
      return { kind: 'participant', userId: x.id, fullName: x.full_name, email: x.email, awardId: null, eligible: !lacks.length, note: lacks.join(', '), vars: { ...common, saat: trNumber(Number(x.minutes ?? 0) / 60), devam: trNumber(Math.floor(Number(x.percent ?? 0))), takim: x.team ?? '', oyun: x.game ?? '' } };
    });
    const { rows: staff } = await sql<{ id: string; full_name: string; email: string; role: 'instructor' | 'assistant_instructor'; minutes: string | null; titles: string | null }>`
      SELECT u.id, u.full_name, u.email, r.role, sum(coalesce(ea.approved_minutes, extract(epoch FROM t.ends_at - t.starts_at) / 60)) FILTER (WHERE t.id IS NOT NULL) AS minutes, string_agg(t.title, ', ' ORDER BY t.starts_at) AS titles
      FROM role_assignments r JOIN users u ON u.id = r.user_id
      LEFT JOIN (training_staff s JOIN trainings t ON t.id = s.training_id AND t.cancelled_at IS NULL AND t.ends_at <= now()) ON s.user_id = u.id AND s.role::text = r.role::text AND t.event_id = r.event_id
      LEFT JOIN earnings ea ON ea.training_id = t.id AND ea.user_id = u.id
      WHERE r.event_id = ${e.id} AND r.role IN ('instructor', 'assistant_instructor') AND u.erased_at IS NULL GROUP BY u.id, r.role ORDER BY u.full_name`.execute(db);
    for (const x of staff) out.push({ kind: x.role, userId: x.id, fullName: x.full_name, email: x.email, awardId: null, eligible: !!x.titles, note: x.titles ? '' : 'tamamlanmış eğitimi yok', vars: { ...common, saat: trNumber(Number(x.minutes ?? 0) / 60), egitimler: x.titles ?? '' } });
    const { rows: jury } = await sql<{ id: string; full_name: string; email: string; done: string; total: string }>`
      SELECT u.id, u.full_name, u.email, (SELECT count(*) FROM jury_evaluations v WHERE v.event_id = r.event_id AND v.jury_id = u.id AND v.status = 'submitted') AS done,
        (SELECT count(*) FROM games g WHERE g.event_id = r.event_id AND EXISTS (SELECT 1 FROM game_submissions s WHERE s.game_id = g.id)) AS total
      FROM role_assignments r JOIN users u ON u.id = r.user_id WHERE r.event_id = ${e.id} AND r.role = 'jury' AND u.erased_at IS NULL ORDER BY u.full_name`.execute(db);
    for (const x of jury) out.push({ kind: 'jury', userId: x.id, fullName: x.full_name, email: x.email, awardId: null, eligible: Number(x.done) > 0 && Number(x.done) >= Number(x.total), note: Number(x.done) < Number(x.total) || !Number(x.done) ? `${x.done} / ${x.total} oyunu değerlendirdi` : '', vars: { ...common, oyun_sayisi: x.done } });
    if (e.results_finalized_at) {
      const winners = await db.selectFrom('awards as a').innerJoin('games as g', 'g.id', 'a.winner_game_id').innerJoin('teams as t', 't.id', 'g.team_id').innerJoin('team_members as m', (j) => j.onRef('m.team_id', '=', 't.id').on('m.left_at', 'is', null)).innerJoin('users as u', 'u.id', 'm.user_id')
        .select(['a.id as award_id', 'a.name as award', 'g.name as game', 't.name as team', 'u.id', 'u.full_name', 'u.email']).where('a.event_id', '=', e.id).where('u.erased_at', 'is', null).orderBy('a.sort_order').orderBy('u.full_name').execute();
      for (const w of winners) out.push({ kind: 'award', userId: w.id, fullName: w.full_name, email: w.email, awardId: w.award_id, eligible: true, note: w.award, vars: { ...common, odul: w.award, oyun: w.game, takim: w.team } });
    }
    return out;
  }
  private readiness(e: Selectable<Events>): string {
    if (e.status === 'draft') return 'Etkinlik yayında değil.';
    if (!e.results_at || e.results_at.getTime() > Date.now()) return 'Belgeler, sonuçlar açıklandıktan sonra düzenlenebilir.';
    return e.results_finalized_at ? '' : 'Önce “Jüri ve sonuçlar” bölümünde sonuçları kesinleştir.';
  }

  private async issue(trx: Trx, e: Selectable<Events>, c: Candidate, t: CertificateTemplate) {
    const vars = { ...c.vars, ad: c.fullName };
    const row = await trx.insertInto('certificates').values({ event_id: e.id, user_id: c.userId, kind: c.kind, award_id: c.awardId, serial_no: newSerial(e.year), holder_name: c.fullName, title: t.title, body: render(t.body, vars).replace(/ {2,}/g, ' ') })
      .onConflict((oc) => oc.doNothing()).returning(['id', 'serial_no']).executeTakeFirst();
    if (!row) return false;
    await enqueueEmail(trx, { to: c.email, userId: c.userId, eventId: e.id, template: 'certificate_issued', params: { belge: t.title, numara: row.serial_no }, dedupeKey: `certificate:${row.id}` });
    return true;
  }
  /** Koşulu sağlayan ve geçerli belgesi olmayan herkese düzenler. Benzersiz dizin, iki eş zamanlı isteğin çift belge üretmesini engeller. */
  async issueAll(actorId: string | null, eventId: string, kind: CertificateKind, ip?: string) {
    return this.db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('events').selectAll().where('id', '=', eventId).forShare().executeTakeFirst();
      if (!e) throw notFound('Etkinlik bulunamadı.');
      const why = this.readiness(e);
      if (why) throw conflict('not_ready', why);
      const templates = await this.templates(eventId, trx), t = templates.find((x) => x.kind === kind)!;
      // Daha önce iptal edilmiş belge topluca yeniden düzenlenmez; iptal kararı yanlışlıkla geri alınmış olurdu.
      const revoked = await trx.selectFrom('certificates').select(['user_id', 'award_id']).where('event_id', '=', eventId).where('kind', '=', kind).where('revoked_at', 'is not', null).execute();
      let count = 0;
      for (const c of await this.candidates(trx, e, templates)) if (c.kind === kind && c.eligible && !revoked.some((r) => r.user_id === c.userId && r.award_id === c.awardId) && (await this.issue(trx, e, c, t))) count++;
      if (count) await audit(trx, { actorId, action: 'certificate.issued', eventId, detail: { kind, count }, ip });
      return { count };
    });
  }
  /** Koşulu sağlamayan veya belgesi iptal edilmiş kişiye gerekçeyle tek belge. */
  async issueOne(auth: Auth, eventId: string, v: z.infer<typeof issueOneSchema>, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('events').selectAll().where('id', '=', eventId).forShare().executeTakeFirstOrThrow();
      const why = this.readiness(e);
      if (why) throw conflict('not_ready', why);
      const templates = await this.templates(eventId, trx);
      const c = (await this.candidates(trx, e, templates)).find((x) => x.kind === v.kind && x.userId === v.userId && x.awardId === v.awardId);
      if (!c) throw notFound('Bu kişi için bu türde belge düzenlenemez.');
      if (!(await this.issue(trx, e, c, templates.find((x) => x.kind === v.kind)!))) throw conflict('duplicate', 'Bu kişinin geçerli bir belgesi zaten var.');
      await audit(trx, { actorId: auth.userId, action: 'certificate.issued_manually', eventId, entityType: 'user', entityId: v.userId, detail: { kind: v.kind, reason: v.reason }, ip });
    });
  }
  async revoke(auth: Auth, eventId: string, id: string, reason: string, ip: string) {
    await this.db.transaction().execute(async (trx) => {
      const c = await trx.selectFrom('certificates').select(['id', 'serial_no', 'revoked_at']).where('id', '=', id).where('event_id', '=', eventId).forUpdate().executeTakeFirst();
      if (!c) throw notFound('Belge bulunamadı.');
      if (c.revoked_at) throw conflict('revoked', 'Bu belge zaten iptal edilmiş.');
      await trx.updateTable('certificates').set({ revoked_at: new Date(), revoked_by: auth.userId, revoke_reason: reason }).where('id', '=', id).execute();
      await audit(trx, { actorId: auth.userId, action: 'certificate.revoked', eventId, entityType: 'certificate', entityId: id, detail: { serialNo: c.serial_no, reason }, ip });
    });
  }

  private rows(db: Queryable = this.db) { return db.selectFrom('certificates as c').innerJoin('events as e', 'e.id', 'c.event_id').selectAll('c').select(['e.name', 'e.year', 'e.slug']); }
  private toCertificate(c: Selectable<Certificates> & { name: string; year: number }): Certificate {
    return { id: c.id, serialNo: c.serial_no, kind: c.kind, title: c.title, holderName: c.holder_name, body: c.body, eventName: `${c.name} ${c.year}`, issuedAt: c.issued_at.toISOString(), revokedAt: c.revoked_at?.toISOString() ?? null, revokeReason: c.revoke_reason };
  }
  async admin(eventId: string): Promise<CertificateAdmin> {
    const e = await this.db.selectFrom('events').selectAll().where('id', '=', eventId).executeTakeFirst();
    if (!e) throw notFound('Etkinlik bulunamadı.');
    const items = await this.rows().where('c.event_id', '=', eventId).orderBy('c.issued_at', 'desc').orderBy('c.holder_name').execute();
    const active = new Set(items.filter((c) => !c.revoked_at).map((c) => `${c.kind}:${c.user_id}:${c.award_id}`));
    const candidates = (await this.candidates(this.db, e, await this.templates(eventId))).filter((c) => !active.has(`${c.kind}:${c.userId}:${c.awardId}`));
    for (const c of candidates) if (items.some((i) => i.revoked_at && i.kind === c.kind && i.user_id === c.userId && i.award_id === c.awardId)) { c.eligible = false; c.note = 'önceki belgesi iptal edildi'; }
    const why = this.readiness(e);
    return { items: items.map((c) => this.toCertificate(c)), candidates: candidates.map(({ kind, userId, fullName, eligible, note, awardId }) => ({ kind, userId, fullName, eligible, note, awardId })), ready: !why, readyNote: why };
  }
  async mine(auth: Auth): Promise<Certificate[]> {
    return (await this.rows().where('c.user_id', '=', auth.userId).orderBy('c.issued_at', 'desc').execute()).map((c) => this.toCertificate(c));
  }
  async verify(serial: string): Promise<CertificateCheck> {
    const c = await this.rows().where('c.serial_no', '=', serial.trim().toUpperCase()).executeTakeFirst();
    if (!c) throw notFound('Bu numarayla düzenlenmiş bir belge yok. Numarayı kontrol et.');
    return { valid: !c.revoked_at, serialNo: c.serial_no, kind: c.kind, title: c.title, holderName: c.holder_name, eventName: `${c.name} ${c.year}`, eventSlug: c.slug, issuedAt: c.issued_at.toISOString(), revokedAt: c.revoked_at?.toISOString() ?? null };
  }

  /** İptal edilmiş belge indirilemez; ekrandaki geçmişte iptal gerekçesiyle görünür. */
  async pdf(id: string, owner: { userId: string } | { eventId: string }) {
    const c = await this.rows().where('c.id', '=', id).where('userId' in owner ? 'c.user_id' : 'c.event_id', '=', 'userId' in owner ? owner.userId : owner.eventId).executeTakeFirst();
    if (!c) throw notFound('Belge bulunamadı.');
    if (c.revoked_at) throw new AppError(410, 'revoked', 'Bu belge iptal edilmiş, indirilemez.');
    return { name: c.serial_no, data: await this.draw(c.event_id, c.kind, { title: c.title, holderName: c.holder_name, body: c.body, serialNo: c.serial_no, issuedAt: c.issued_at, eventName: `${c.name} ${c.year}` }) };
  }
  async preview(eventId: string, kind: CertificateKind) {
    const e = await this.db.selectFrom('events').select(['name', 'year']).where('id', '=', eventId).executeTakeFirst();
    if (!e) throw notFound('Etkinlik bulunamadı.');
    const t = (await this.templates(eventId)).find((x) => x.kind === kind)!;
    const vars = { ad: 'Örnek Kişi', etkinlik: e.name, yil: String(e.year), saat: '12', devam: '85', takim: 'Örnek Takım', oyun: 'Örnek Oyun', egitimler: 'Unity’ye giriş, Bölüm tasarımı', oyun_sayisi: '8', odul: 'Birincilik' };
    return this.draw(eventId, kind, { title: t.title, holderName: vars.ad, body: render(t.body, vars), serialNo: `BAUN-${e.year}-ORNEK`, issuedAt: new Date(), eventName: `${e.name} ${e.year}` }, true);
  }
  private async draw(eventId: string, kind: CertificateKind, c: { title: string; holderName: string; body: string; serialNo: string; issuedAt: Date; eventName: string }, sample = false) {
    const [theme, templates] = await Promise.all([this.db.selectFrom('event_themes').select(['color_primary', 'color_accent']).where('event_id', '=', eventId).executeTakeFirstOrThrow(), this.templates(eventId)]);
    const { signName, signTitle } = templates.find((t) => t.kind === kind)!;
    return certificatePdf({ ...c, verifyUrl: `${this.config.APP_URL}/belge/${c.serialNo}`, primary: theme.color_primary, accent: theme.color_accent, signName, signTitle, sample });
  }
}

/** Sonuçlar açıklanınca, otomatik işaretli belgeleri etkinlik başına bir kez düzenler. */
@Injectable()
export class CertificateWorker extends IntervalWorker {
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config, private readonly certificates: CertificatesService) { super(); }
  async tick() {
    const { rows } = await sql<{ id: string; kind: CertificateKind }>`
      SELECT e.id, k.kind FROM events e CROSS JOIN unnest(enum_range(NULL::certificate_kind)) AS k(kind) LEFT JOIN certificate_templates t ON t.event_id = e.id AND t.kind = k.kind
      WHERE e.status = 'published' AND e.results_finalized_at IS NOT NULL AND e.results_at <= now() AND t.auto_issued_at IS NULL AND coalesce((t.conditions ->> 'auto')::boolean, true)`.execute(this.db);
    let n = 0;
    for (const r of rows) {
      try {
        n += (await this.certificates.issueAll(null, r.id, r.kind)).count;
        const d = DEFAULT_CERTIFICATES[r.kind];
        await this.db.insertInto('certificate_templates').values({ event_id: r.id, kind: r.kind, title: d.title, body: d.body, conditions: JSON.stringify({ auto: d.auto, minAttendance: d.minAttendance, requireSubmission: d.requireSubmission }), auto_issued_at: new Date() })
          .onConflict((oc) => oc.columns(['event_id', 'kind']).doUpdateSet({ auto_issued_at: new Date() })).execute();
      } catch (e) { this.log.error(`Belgeler düzenlenemedi (${r.kind}): ${(e as Error).message}`); }
    }
    return n;
  }
}
