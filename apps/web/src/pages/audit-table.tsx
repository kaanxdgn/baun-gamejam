import type { AuditRow, Page } from '@gj/shared';
import { formatDateTime } from '../lib/format';
import { Empty, Pager } from '../ui/parts';

const LABELS: Record<string, string> = {
  'user.registered': 'Kayıt oldu', 'user.created': 'Hesap açtı', 'user.activated': 'Hesabını etkinleştirdi', 'user.password_reset': 'Şifresini sıfırladı', 'user.password_changed': 'Şifresini değiştirdi',
  'user.status_changed': 'Hesap durumunu değiştirdi', 'user.sessions_revoked': 'Oturumları kapattı', 'auth.login': 'Giriş yaptı', 'auth.login_failed': 'Başarısız giriş', 'role.granted': 'Görev verdi', 'role.revoked': 'Görev kaldırdı',
  'application.submitted': 'Başvuru yaptı', 'application.updated': 'Başvurusunu güncelledi', 'application.withdrawn': 'Başvurusunu geri çekti', 'application.transcript_viewed': 'Transkripti indirdi', 'application.reviewed': 'Başvuruyu puanladı', 'application.verified': 'Öğrenci durumunu onayladı', 'application.verification_removed': 'Öğrenci onayını kaldırdı', 'application.decided': 'Başvuru hakkında karar verdi', 'application.exported': 'Başvuruları dışa aktardı',
  'training.created': 'Eğitim ekledi', 'training.updated': 'Eğitimi düzenledi', 'training.cancelled': 'Eğitimi iptal etti', 'material.added': 'Materyal ekledi', 'material.removed': 'Materyal sildi', 'question.removed': 'Soru sildi', 'attendance.session_created': 'Yoklama açtı', 'attendance.recorded': 'Yoklama girdi', 'attendance.changed': 'Yoklamayı değiştirdi', 'attendance.exported': 'Devam listesini aktardı',
  'fee.rate_set': 'Ücret belirledi', 'fee.rate_removed': 'Ücreti kaldırdı', 'earning.reported': 'Süre bildirdi', 'earning.approved': 'Süreyi onayladı', 'earning.payment_approved': 'Ödemeyi onayladı', 'earning.paid': 'Ödendi olarak işaretledi', 'earning.adjusted': 'Hakedişi düzeltti', 'earning.exported': 'Hakedişleri aktardı',
  'selection.applied': 'Seçimi uyguladı', 'invitation.confirmed': 'Katılımını onayladı', 'invitation.declined': 'Daveti reddetti', 'invitation.waitlist_promoted': 'Yedekten çağrıldı', 'event.theme_updated': 'Temayı değiştirdi', 'event.image_changed': 'Görsel değiştirdi', 'event.faqs_updated': 'Soruları güncelledi', 'event.settings_updated': 'Etkinlik ayarlarını değiştirdi', 'event.form_updated': 'Başvuru formunu değiştirdi', 'event.criteria_updated': 'Kriterleri değiştirdi', 'faculty.created': 'Fakülte ekledi', 'department.created': 'Bölüm ekledi', 'faculty.visibility_changed': 'Fakülte listesini değiştirdi',
  'event.created': 'Etkinlik oluşturdu', 'event.updated': 'Etkinliği düzenledi', 'event.status_changed': 'Etkinlik durumunu değiştirdi', 'settings.updated': 'Ayarları değiştirdi', 'email.retried': 'E-postayı yeniden denedi',
};
export function AuditTable({ data, onPage }: { data: Page<AuditRow>; onPage: (p: number) => void }) {
  if (!data.items.length) return <Empty title="Kayıt yok" />;
  return <><div className="table-wrap"><table><thead><tr><th>Zaman</th><th>Kişi</th><th>İşlem</th><th>Ayrıntı</th></tr></thead><tbody>{data.items.map((r) => <tr key={r.id}><td>{formatDateTime(r.createdAt)}</td><td>{r.actorName ?? (r.action === 'auth.login_failed' ? 'Ziyaretçi' : 'Sistem')}</td><td>{LABELS[r.action] ?? r.action}{r.eventName && <small>{r.eventName}</small>}</td><td className="detail">{describe(r.detail)}</td></tr>)}</tbody></table></div><Pager {...data} onPage={onPage} /></>;
}
const describe = (d: Record<string, unknown>) => Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join('; ');
