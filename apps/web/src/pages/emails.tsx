import type { EmailRow, Page } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorText, get } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Select } from '../ui/form';
import { Empty, Failure, Loading, Pager, toast } from '../ui/parts';

export const EMAIL_STATUS = { queued: 'Sırada', sending: 'Gönderiliyor', sent: 'Gönderildi', failed: 'Gönderilemedi' };
export const EMAIL_KIND: Record<string, string> = { account_activation: 'Hesap etkinleştirme', password_reset: 'Şifre sıfırlama', account_exists: 'Hesap zaten var', application_received: 'Başvuru alındı', application_accepted: 'Kabul', application_waitlisted: 'Yedek liste', application_rejected: 'Ret', invitation_expired: 'Davet süresi doldu', training_changed: 'Program değişikliği', training_cancelled: 'Eğitim iptali', attendance_warning: 'Devam uyarısı', team_assigned: 'Takım bilgisi', deadline_extended: 'Süre uzatma', announcement: 'Duyuru', reminder_confirmation: 'Hatırlatma: katılım onayı', reminder_training: 'Hatırlatma: eğitim', reminder_submission: 'Hatırlatma: oyun teslimi', reminder_jury: 'Hatırlatma: jüri', certificate_issued: 'Belge düzenlendi' };
export function Emails({ base }: { base: string }) {
  const [page, setPage] = useState(1), [filter, setFilter] = useState('all');
  const q = useQuery({ queryKey: ['emails', base, page, filter], queryFn: () => get<Page<EmailRow>>(`${base}/emails?page=${page}&filter=${filter}`), placeholderData: (p) => p });
  const retry = async (id: string) => { try { await api('POST', `${base}/emails/${id}/retry`); await q.refetch(); toast('E-posta yeniden sıraya alındı'); } catch (e) { toast(errorText(e), true); } };
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const pick = <><Select label="Göster" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }}><option value="all">Bütün e-postalar</option><option value="problem">Yalnızca gönderilemeyenler</option></Select>
    <p className="note">“Gönderildi”, e-posta sunucusunun iletiyi aldığını gösterir. Alıcının okulu iletiyi sonradan reddederse uyarı, gönderen hesabın gelen kutusuna düşer.</p></>;
  if (!q.data.items.length) return filter === 'all' ? <Empty title="Henüz e-posta gönderilmedi" /> : <>{pick}<Empty title="Gönderilemeyen e-posta yok" /></>;
  return <>{pick}<div className="table-wrap" tabIndex={0} role="group" aria-label="E-posta tablosu"><table><thead><tr><th>Alıcı</th><th>Tür</th><th>Durum</th><th>Deneme</th><th>Zaman</th><th><span className="sr">İşlem</span></th></tr></thead><tbody>{q.data.items.map((m) => <tr key={m.id}><td>{m.toEmail}</td><td>{EMAIL_KIND[m.templateKey] ?? m.templateKey}</td><td>{m.status === 'sent' && m.lastError ? 'Gerçekten gönderilmedi' : EMAIL_STATUS[m.status]}{m.lastError && <small>{m.lastError}</small>}{m.nextAttemptAt && <small>Yeniden denenecek: {formatDateTime(m.nextAttemptAt)}</small>}</td><td>{m.attempts}</td><td>{formatDateTime(m.sentAt ?? m.createdAt)}</td><td>{(m.status === 'failed' || (m.status === 'queued' && m.attempts > 0)) && <button className="btn" onClick={() => retry(m.id)}>Yeniden dene</button>}</td></tr>)}</tbody></table></div><Pager {...q.data} onPage={setPage} /></>;
}
