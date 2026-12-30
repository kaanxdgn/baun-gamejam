import type { Queryable } from '../db/database';
import { render } from './templates';

export interface NoticeInput { userIds: string[]; eventId?: string | null; kind: string; title: string; body?: string; link?: string | null; dedupeKey?: string }

/** Uygulama içi bildirim. İş kaydıyla aynı transaction'da yazılır; aynı dedupeKey kişi başına bir kez işlenir. */
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
export async function notify(db: Queryable, n: NoticeInput) {
  const users = [...new Set(n.userIds)];
  if (!users.length) return;
  // PostgreSQL tek sorguda en çok 65.535 değer alır; kalabalık listeler parça parça yazılır.
  for (let i = 0; i < users.length; i += 1000) await db.insertInto('notifications').values(users.slice(i, i + 1000).map((user_id) => ({ user_id, event_id: n.eventId ?? null, kind: n.kind, title: clip(n.title, 200), body: clip(n.body ?? '', 1000), link: n.link ?? null, dedupe_key: n.dedupeKey ?? null })))
    .onConflict((oc) => oc.columns(['user_id', 'dedupe_key']).doNothing()).execute();
}

const CAMP = '/kamp/{{etkinlik_id}}';
/** Bu e-postaların uygulama içi karşılığı da oluşur; böylece e-posta ulaşmasa bile kişi haberi panelinde görür. */
export const MAIL_NOTICES: Record<string, { title: string; body: string; link: string }> = {
  application_received: { title: '{{etkinlik}}: başvurun alındı', body: 'Süre bitene kadar bilgilerini güncelleyebilirsin.', link: '/panel' },
  application_accepted: { title: '{{etkinlik}}: kabul edildin', body: 'Katılımını {{son_tarih}} tarihine kadar onayla.', link: '/panel' },
  application_waitlisted: { title: '{{etkinlik}}: yedek listedesin', body: 'Yer açılırsa haber vereceğiz.', link: '/panel' },
  application_rejected: { title: '{{etkinlik}} başvurunun sonucu', body: 'Bu kez sana yer ayıramadık.', link: '/panel' },
  invitation_expired: { title: '{{etkinlik}}: davetinin süresi doldu', body: 'Yerin yedek listeye açıldı.', link: '/panel' },
  training_changed: { title: '{{egitim}} programı değişti', body: '{{degisiklik}}', link: CAMP },
  training_cancelled: { title: '{{egitim}} iptal edildi', body: '{{tarih}} tarihindeki eğitim yapılmayacak.', link: CAMP },
  attendance_warning: { title: 'Devam oranın %{{oran}}', body: 'Tamamlamış sayılmak için en az %{{sinir}} gerekiyor.', link: `${CAMP}?bolum=devam` },
  team_assigned: { title: 'Takımın belli oldu: {{takim}}', body: 'Takım arkadaşlarını ve çalışma alanını gör.', link: `${CAMP}?bolum=yarisma` },
  deadline_extended: { title: 'Teslim süresi uzatıldı', body: 'Yeni son tarih: {{son_tarih}}. {{gerekce}}', link: `${CAMP}?bolum=yarisma` },
  reminder_confirmation: { title: '{{etkinlik}}: katılımını onayla', body: 'Son tarih {{son_tarih}}. Süre dolarsa yerin yedek listeye geçer.', link: '/panel' },
  reminder_training: { title: 'Yaklaşan eğitim: {{egitim}}', body: '{{tarih}}, {{konum}}', link: CAMP },
  reminder_submission: { title: 'Oyun teslimi için son tarih yaklaşıyor', body: '{{son_tarih}}. {{durum}}', link: `${CAMP}?bolum=yarisma` },
  reminder_jury: { title: '{{sayi}} oyun değerlendirmeni bekliyor', body: 'Sonuçlar {{son_tarih}} tarihinde açıklanacak.', link: `${CAMP}?bolum=juri` },
  certificate_issued: { title: 'Yeni belgen hazır: {{belge}}', body: 'Belgelerim sayfasından indirebilirsin.', link: '/belgelerim' },
};

export async function noticeForMail(db: Queryable, m: { template: string; userId?: string; eventId?: string; params?: Record<string, string>; dedupeKey?: string }) {
  const n = MAIL_NOTICES[m.template];
  if (!n || !m.userId) return;
  const event = m.eventId ? await db.selectFrom('events').select('name').where('id', '=', m.eventId).executeTakeFirst() : undefined;
  const vars = { ...m.params, etkinlik: event?.name ?? '', etkinlik_id: m.eventId ?? '' };
  await notify(db, { userIds: [m.userId], eventId: m.eventId, kind: m.template, title: render(n.title, vars), body: render(n.body, vars), link: render(n.link, vars), dedupeKey: m.dedupeKey });
}
