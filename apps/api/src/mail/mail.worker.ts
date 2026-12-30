import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { newToken, sha256 } from '../common/crypto';
import { IntervalWorker } from '../common/interval.worker';
import { CONFIG, type Config } from '../config';
import { DATABASE, type Database } from '../db/database';
import { isPermanent, mailErrorText, mailReason } from './errors';
import { DEFAULT_TEMPLATES, render, TOKEN_HOURS } from './templates';
import { MAIL_TRANSPORT, type MailTransport } from './transport';

const MAX_ATTEMPTS = 6;
const LEASE_MINUTES = 5;

/**
 * Kuyruktaki e-postaları gönderir. SKIP LOCKED sayesinde birden fazla sunucu aynı satırı almaz.
 * Sunucu gönderim ortasında kapanırsa satır, kira süresi dolunca yeniden denenir.
 */
@Injectable()
export class MailWorker extends IntervalWorker {
  protected override readonly everyMs = 3000;
  constructor(@Inject(DATABASE) private readonly db: Database, @Inject(CONFIG) protected readonly config: Config, @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport) { super(); }

  /** Sırası gelen e-postaları gönderir; kişinin beklediği hesap e-postaları toplu duyuruların önüne geçer. İşlenen sayıyı döndürür. */
  async tick(): Promise<number> {
    const { rows } = await sql<{ id: string }>`
      UPDATE email_outbox SET status = 'sending', attempts = attempts + 1, next_attempt_at = now() + make_interval(mins => ${LEASE_MINUTES})
      WHERE id IN (SELECT id FROM email_outbox WHERE status IN ('queued', 'sending') AND next_attempt_at <= now()
                   ORDER BY template_key IN ('account_activation', 'password_reset', 'account_exists') DESC, next_attempt_at LIMIT 10 FOR UPDATE SKIP LOCKED)
      RETURNING id`.execute(this.db);
    for (const { id } of rows) await this.deliver(id);
    return rows.length;
  }

  private async deliver(id: string) {
    const m = await this.db.selectFrom('email_outbox').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    try {
      const { tokenId, ...mail } = await this.compose(m);
      const note = await this.transport.send(mail);
      // Eski bağlantılar ancak yenisi gidince geçersiz olur; gönderilemeyen e-posta kişinin elindeki bağlantıyı bozmaz.
      if (tokenId) await this.db.updateTable('account_tokens').set({ used_at: new Date() }).where('user_id', '=', m.user_id!).where('used_at', 'is', null)
        .where('created_at', '<', (eb) => eb.selectFrom('account_tokens').select('created_at').where('id', '=', tokenId)).execute();
      await this.db.updateTable('email_outbox').set({ status: 'sent', sent_at: new Date(), last_error: note ?? null }).where('id', '=', id).execute();
    } catch (e) {
      const giveUp = m.attempts >= MAX_ATTEMPTS || isPermanent(e);
      const waitMs = Math.min(60, 2 ** m.attempts) * 60_000;
      await this.db.updateTable('email_outbox').set({
        status: giveUp ? 'failed' : 'queued', next_attempt_at: new Date(Date.now() + waitMs), last_error: mailErrorText(e),
      }).where('id', '=', id).execute();
      this.log.warn(`E-posta ${id} gönderilemedi (deneme ${m.attempts})${mailReason(e) && `: ${mailReason(e)}`}`);
    }
  }

  private async compose(m: { user_id: string | null; event_id: string | null; to_email: string; template_key: string; params: unknown }) {
    const base = DEFAULT_TEMPLATES[m.template_key];
    if (!base) throw new Error(`Bilinmeyen şablon: ${m.template_key}`);
    const custom = await this.db.selectFrom('email_templates').select(['subject', 'body']).where('key', '=', m.template_key)
      .where((eb) => eb.or([eb('event_id', 'is', null), ...(m.event_id ? [eb('event_id', '=', m.event_id)] : [])]))
      .orderBy('event_id', (ob) => ob.asc().nullsLast()).limit(1).executeTakeFirst();
    const vars: Record<string, string> = { ...(m.params as Record<string, string>) };
    if (m.user_id) vars.ad = (await this.db.selectFrom('users').select('full_name').where('id', '=', m.user_id).executeTakeFirst())?.full_name ?? '';
    vars.adres = this.config.APP_URL;
    if (m.event_id) vars.etkinlik_id = m.event_id;
    if (m.event_id) vars.etkinlik = (await this.db.selectFrom('events').select('name').where('id', '=', m.event_id).executeTakeFirst())?.name ?? '';
    let tokenId: string | undefined;
    if (base.token) {
      if (!m.user_id) throw new Error('Hesap bulunamadı');
      const token = newToken();
      tokenId = (await this.db.insertInto('account_tokens').values({ user_id: m.user_id, purpose: base.token, token_hash: sha256(token), expires_at: new Date(Date.now() + TOKEN_HOURS[base.token] * 3600_000) }).returning('id').executeTakeFirstOrThrow()).id;
      // # sonrası sunucuya gönderilmez; anahtar erişim günlüklerine ve Referer başlığına düşmez.
      vars.baglanti = `${this.config.APP_URL}/${base.token === 'activation' ? 'hesap-etkinlestir' : 'sifre-yenile'}#${token}`;
    }
    const text = custom ?? base;
    return { tokenId, to: m.to_email, subject: render(text.subject, vars).replace(/[\r\n]+/g, ' '), text: render(text.body, vars) };
  }
}
