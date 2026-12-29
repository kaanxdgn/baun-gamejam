import { CERTIFICATE_FIELD_LABELS, CERTIFICATE_FIELDS, type Certificate, type CertificateAdmin, type CertificateKind, CERTIFICATE_KINDS, type CertificateTemplate, certificateTemplateSchema, type ManagedEvent } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, errorText, get } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';
import { Locked } from './event-jam';

const KINDS = Object.entries(CERTIFICATE_KINDS) as [CertificateKind, string][];
type Candidate = CertificateAdmin['candidates'][number];
export function CertificatesTab({ e }: { e: ManagedEvent }) {
  const url = `/events/${e.id}/certificates`;
  const q = useQuery({ queryKey: ['certificates', e.id], queryFn: () => get<CertificateAdmin>(url) });
  const t = useQuery({ queryKey: ['certificate-templates', e.id], queryFn: () => get<CertificateTemplate[]>(`/events/${e.id}/certificate-templates`) });
  const [kind, setKind] = useState<CertificateKind>('participant');
  const [revoking, setRevoking] = useState<Certificate | null>(null);
  const [single, setSingle] = useState<Candidate | null>(null);
  if (q.isPending || t.isPending) return <Loading />;
  if (q.error || t.error) return <Failure error={q.error ?? t.error} retry={q.refetch} />;
  const template = t.data.find((x) => x.kind === kind)!, waiting = q.data.candidates.filter((c) => c.kind === kind), ready = waiting.filter((c) => c.eligible), items = q.data.items.filter((c) => c.kind === kind);
  const issue = async () => { try { const { count } = await api<{ count: number }>('POST', url, { kind }); await q.refetch(); toast(count ? `${count} belge düzenlendi` : 'Düzenlenecek yeni belge yok'); } catch (x) { toast(errorText(x), true); } };
  return <>{!q.data.ready && <p className="banner">{q.data.readyNote}</p>}<Select label="Belge türü" value={kind} onChange={(x) => setKind(x.target.value as CertificateKind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
    <p>{items.filter((c) => !c.revokedAt).length} geçerli belge var. {ready.length ? `${ready.length} kişi koşulu sağlıyor, belgesi henüz düzenlenmedi.` : ''}</p>{q.data.ready && ready.length > 0 && <button className="btn btn-main" onClick={issue}>Koşulu sağlayanlara belge düzenle</button>}
    {waiting.some((c) => !c.eligible) && <section><h2>Koşulu sağlamayanlar</h2><ul className="lines">{waiting.filter((c) => !c.eligible).map((c) => <li key={c.userId + c.awardId}><div><b>{c.fullName}</b><span>{c.note}</span></div>{q.data.ready && <button className="btn" onClick={() => setSingle(c)}>Yine de düzenle</button>}</li>)}</ul></section>}
    {items.length > 0 && <section><h2>Düzenlenen belgeler</h2><div className="table-wrap"><table><thead><tr><th>Kişi</th><th>Numara</th><th>Düzenlenme</th><th><span className="sr">İşlemler</span></th></tr></thead><tbody>{items.map((c) => <tr key={c.id}><td><b>{c.holderName}</b><small>{c.body}</small></td><td>{c.serialNo}{c.revokedAt && <small className="note-error">İptal: {c.revokeReason}</small>}</td><td>{formatDateTime(c.issuedAt)}</td><td>{!c.revokedAt && <div className="row"><a className="btn" aria-label={`${c.holderName}: PDF indir`} href={`/api${url}/${c.id}/pdf`}>PDF</a><button className="btn" aria-label={`${c.holderName}: belgeyi iptal et`} onClick={() => setRevoking(c)}>İptal et</button></div>}</td></tr>)}</tbody></table></div></section>}
    <Locked e={e}><TemplateForm key={kind} e={e} t={template} onDone={() => Promise.all([t.refetch(), q.refetch()])} /></Locked>
    {revoking && <Confirm title="Belgeyi iptal et" action="Belgeyi iptal et" danger needsReason onClose={() => setRevoking(null)} onConfirm={async (reason) => { await api('POST', `${url}/${revoking.id}/revoke`, { reason }); await q.refetch(); toast('Belge iptal edildi'); }}><p>{revoking.holderName} adına düzenlenen {revoking.serialNo} numaralı belge doğrulama sayfasında geçersiz görünür. İptal geri alınamaz, gerekirse yeni belge düzenlenir.</p></Confirm>}
    {single && <Confirm title="Tek belge düzenle" action="Belge düzenle" needsReason onClose={() => setSingle(null)} onConfirm={async (reason) => { await api('POST', `${url}/one`, { kind: single.kind, userId: single.userId, awardId: single.awardId, reason }); await q.refetch(); toast('Belge düzenlendi'); }}><p>{single.fullName}: {single.note}. Gerekçen işlem kayıtlarına yazılır.</p></Confirm>}</>;
}
function TemplateForm({ e, t, onDone }: { e: ManagedEvent; t: CertificateTemplate; onDone: () => Promise<unknown> }) {
  const f = useForm({ title: t.title, body: t.body, auto: t.auto, minAttendance: String(t.minAttendance), requireSubmission: t.requireSubmission, signName: t.signName, signTitle: t.signTitle }, certificateTemplateSchema, async (d) => { await api('PUT', `/events/${e.id}/certificate-templates/${t.kind}`, d); await onDone(); toast('Şablon kaydedildi'); });
  const box = (k: 'auto' | 'requireSubmission') => ({ checked: f.values[k], onChange: (x: { target: { checked: boolean } }) => f.setValues((v) => ({ ...v, [k]: x.target.checked })) });
  return <form className="panel" onSubmit={f.submit} noValidate><h2>{CERTIFICATE_KINDS[t.kind]} şablonu</h2><p>Başlık ve metin değişikliği yalnızca bundan sonra düzenlenecek belgeleri etkiler. İmza değişikliği, daha önce düzenlenenlerin PDF’inde de görünür.</p><Field label="Belge başlığı" {...f.field('title')} /><TextArea label="Metin" hint={`Alanlar: ${CERTIFICATE_FIELDS[t.kind].map((k) => `{{${k}}} ${CERTIFICATE_FIELD_LABELS[k]}`).join(', ')}`} rows={3} {...f.field('body')} />
    {t.kind === 'participant' && <><Field label="En az devam oranı (%)" inputMode="numeric" hint="0 yazarsan devam aranmaz." {...f.field('minAttendance')} /><Check label="Takımı oyun teslim etmiş olmalı" {...box('requireSubmission')} /></>}
    <div className="grid"><Field label="İmzalayan" {...f.field('signName')} /><Field label="Unvanı" {...f.field('signTitle')} /></div><Check label="Sonuçlar açıklanınca kendiliğinden düzenle" hint={t.autoIssuedAt ? `${formatDateTime(t.autoIssuedAt)} tarihinde kendiliğinden düzenlendi.` : undefined} {...box('auto')} />
    <FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Şablonu kaydet</button><a className="btn" href={`/api/events/${e.id}/certificate-templates/${t.kind}/preview`}>Örnek PDF indir</a></div></form>;
}
