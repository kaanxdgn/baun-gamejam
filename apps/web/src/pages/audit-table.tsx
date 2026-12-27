import type { AuditRow, Page } from '@gj/shared';
import { formatDateTime } from '../lib/format';
import { Empty, Pager } from '../ui/parts';

const LABELS: Record<string, string> = {
  'user.registered': 'Kayıt oldu', 'user.created': 'Hesap açtı', 'user.activated': 'Hesabını etkinleştirdi', 'user.password_reset': 'Şifresini sıfırladı', 'user.password_changed': 'Şifresini değiştirdi',
  'user.status_changed': 'Hesap durumunu değiştirdi', 'user.sessions_revoked': 'Oturumları kapattı', 'auth.login': 'Giriş yaptı', 'auth.login_failed': 'Başarısız giriş', 'role.granted': 'Görev verdi', 'role.revoked': 'Görev kaldırdı',
  'event.created': 'Etkinlik oluşturdu', 'event.updated': 'Etkinliği düzenledi', 'event.status_changed': 'Etkinlik durumunu değiştirdi', 'settings.updated': 'Ayarları değiştirdi', 'email.retried': 'E-postayı yeniden denedi',
};
export function AuditTable({ data, onPage }: { data: Page<AuditRow>; onPage: (p: number) => void }) {
  if (!data.items.length) return <Empty title="Kayıt yok" />;
  return <><div className="table-wrap"><table><thead><tr><th>Zaman</th><th>Kişi</th><th>İşlem</th><th>Ayrıntı</th></tr></thead><tbody>{data.items.map((r) => <tr key={r.id}><td>{formatDateTime(r.createdAt)}</td><td>{r.actorName ?? 'Ziyaretçi'}</td><td>{LABELS[r.action] ?? r.action}{r.eventName && <small>{r.eventName}</small>}</td><td className="detail">{describe(r.detail)}</td></tr>)}</tbody></table></div><Pager {...data} onPage={onPage} /></>;
}
const describe = (d: Record<string, unknown>) => Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join('; ');
