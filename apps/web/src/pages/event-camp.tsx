import { adjustmentSchema, type AttendancePerson, type Earning, EARNING_STATUS, type EventSettings, eventSettingsSchema, type FeeReport, type ManagedEvent, minutesSchema, paymentSchema, rateSchema, type RoleRow, STAFF_ROLES, type StaffRole, type TrainingDetail, type TrainingRow, trainingSchema } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, get, queryClient } from '../lib/api';
import { formatDate, formatDateTime, formatMinutes, formatMoney, formatPercent, formatTime, fromInput, toInput } from '../lib/format';
import { anyShape, Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, toast } from '../ui/parts';

type P = { e: ManagedEvent };
const useStaff = (id: string) => useQuery({ queryKey: ['event-roles', id], queryFn: () => get<RoleRow[]>(`/events/${id}/roles`), select: (r) => r.filter((x): x is RoleRow & { role: StaffRole } => x.role in STAFF_ROLES) });

export function TrainingsTab({ e }: P) {
  const q = useQuery({ queryKey: ['trainings', e.id], queryFn: () => get<TrainingRow[]>(`/events/${e.id}/trainings`) });
  const [edit, setEdit] = useState<string | null>(null);
  const [cancel, setCancel] = useState<TrainingRow | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const locked = e.status === 'archived';
  const close = () => { setEdit(null); void queryClient.invalidateQueries({ queryKey: ['trainings', e.id] }); };
  return (
    <>
      {!locked && (edit === 'new' ? <Editor e={e} onClose={close} /> : <button className="btn btn-main" onClick={() => setEdit('new')}>Eğitim ekle</button>)}
      {!q.data.length && edit !== 'new' && <Empty title="Henüz eğitim yok"><p>Önce “Görevliler” bölümünden eğitmenlere görev ver, sonra eğitimleri ekle.</p></Empty>}
      <ul className="lines">{q.data.map((t) => <li key={t.id}><div><Link to={`/kamp/${e.id}/egitim/${t.id}`}><b>{t.title}</b></Link><span>{formatDate(t.startsAt, { weekday: 'short', day: 'numeric', month: 'short' })}, {formatTime(t.startsAt)} – {formatTime(t.endsAt)}, {t.location}</span><span>{t.staff.map((s) => s.fullName).join(', ') || 'Eğitmen atanmadı'}</span></div>
        {t.cancelled ? <span>İptal edildi</span> : !locked && <div className="row"><button className="btn" onClick={() => setEdit(t.id)}>Düzenle</button><button className="btn" onClick={() => setCancel(t)}>İptal et</button></div>}{edit === t.id && <EditLoader e={e} id={t.id} onClose={close} />}</li>)}</ul>
      {cancel && <Confirm title="Eğitimi iptal et" action="Eğitimi iptal et" danger onClose={() => setCancel(null)} onConfirm={async () => { await api('POST', `/events/${e.id}/trainings/${cancel.id}/cancel`); await q.refetch(); toast('Eğitim iptal edildi'); }}><p>“{cancel.title}” programda iptal görünür. Henüz başlamadıysa katılımcılara ve eğitmenlere e-posta gider.</p></Confirm>}
    </>
  );
}
function EditLoader({ e, id, onClose }: P & { id: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['training-edit', id], queryFn: () => get<TrainingDetail>(`/events/${e.id}/trainings/${id}`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  return q.isPending ? <Loading /> : q.error ? <Failure error={q.error} /> : <Editor e={e} t={q.data} onClose={onClose} />;
}
function Editor({ e, t, onClose }: P & { t?: TrainingDetail; onClose: () => void }) {
  const staff = useStaff(e.id);
  const f = useForm({ title: t?.title ?? '', description: t?.description ?? '', location: t?.location ?? '', startsAt: t?.startsAt ?? e.trainingStartsAt, endsAt: t?.endsAt ?? null, staff: (t?.staff ?? []).map((s) => ({ userId: s.userId, role: s.role })), version: t?.version }, trainingSchema, async (d) => { await api(t ? 'PATCH' : 'POST', `/events/${e.id}/trainings${t ? `/${t.id}` : ''}`, d); toast(t ? 'Eğitim kaydedildi' : 'Eğitim eklendi'); onClose(); });
  const time = (k: 'startsAt' | 'endsAt', label: string) => <Field label={label} type="datetime-local" value={toInput(f.values[k])} error={f.errors[k]} onChange={(x) => f.setValues((v) => ({ ...v, [k]: fromInput(x.target.value) }))} />;
  // Görevi sonradan geri alınan eğitmen listede görünmezse işareti de kaldırılamaz.
  const people = staff.data && [...staff.data, ...(t?.staff ?? []).filter((s) => !staff.data.some((r) => r.userId === s.userId && r.role === s.role)).map((s) => ({ id: s.userId, gone: true, ...s }))];
  const on = (r: { userId: string; role: StaffRole }) => f.values.staff.some((s) => s.userId === r.userId && s.role === r.role);
  return (
    <form className="panel full" onSubmit={f.submit} noValidate><h2>{t ? 'Eğitimi düzenle' : 'Yeni eğitim'}</h2><div className="grid"><Field label="Başlık" {...f.field('title')} /><Field label="Yer" {...f.field('location')} />{time('startsAt', 'Başlangıç')}{time('endsAt', 'Bitiş')}</div><TextArea label="Açıklama" rows={3} {...f.field('description')} />
      <fieldset><legend>Eğitmenler</legend>{people?.length ? people.map((r) => <Check key={r.id} label={`${r.fullName}, ${STAFF_ROLES[r.role].toLocaleLowerCase('tr')}${'gone' in r ? ' (görevi geri alındı)' : ''}`} checked={on(r)} onChange={(x) => f.setValues((v) => ({ ...v, staff: x.target.checked ? [...v.staff.filter((s) => s.userId !== r.userId), { userId: r.userId, role: r.role }] : v.staff.filter((s) => s.userId !== r.userId) }))} />) : <p>Bu etkinlikte eğitmen yok. “Görevliler” bölümünden ekle.</p>}{f.errors.staff && <p className="note note-error">{f.errors.staff}</p>}</fieldset>
      {t && <p>Zaman, yer veya başlık değişirse katılımcılara ve eğitmenlere e-posta gider.</p>}<FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>{t ? 'Eğitimi kaydet' : 'Eğitimi ekle'}</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>
  );
}

export function AttendanceTab({ e }: P) {
  const [low, setLow] = useState(false);
  const q = useQuery({ queryKey: ['attendance', e.id], queryFn: () => get<{ minPercent: number; people: AttendancePerson[] }>(`/events/${e.id}/attendance`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const failing = q.data.people.filter((p) => p.meets === false);
  const list = low ? failing : q.data.people;
  return (
    <>
      <p>{failing.length ? `${failing.length} katılımcı en az %${q.data.minPercent} devam koşulunu karşılamıyor.` : `Koşulu (%${q.data.minPercent}) karşılamayan katılımcı yok.`} Yoklamalar eğitimlerin kendi sayfasında açılır.</p>
      <div className="row row-between"><Check label="Yalnızca koşulu karşılamayanlar" checked={low} onChange={(x) => setLow(x.target.checked)} /><a className="btn" href={`/api/events/${e.id}/attendance-export`}>Listeyi CSV indir</a></div>
      {list.length ? <div className="table-wrap" tabIndex={0} role="group" aria-label="Devam tablosu"><table><thead><tr><th>Katılımcı</th><th>Katıldı</th><th>Geç</th><th>Mazeretli</th><th>Katılmadı</th><th>Oran</th></tr></thead><tbody>{list.map((p) => <tr key={p.userId}><td><b>{p.fullName}</b></td><td>{p.present}</td><td>{p.late}</td><td>{p.excused}</td><td>{p.absent}</td><td>{formatPercent(p.percent)}{p.meets === false && <small>Koşulun altında</small>}</td></tr>)}</tbody></table></div> : <Empty title={low ? 'Herkes koşulu karşılıyor' : 'Henüz katılımcı yok'} />}
      {e.status !== 'archived' && <AttendanceSettings e={e} />}
    </>
  );
}
function AttendanceSettings({ e }: P) {
  const a = e.settings.attendance;
  const f = useForm({ minPercent: String(a.minPercent), latePercent: String(a.latePercent), excused: a.excused as string, qrSeconds: String(a.qrSeconds) }, eventSettingsSchema.shape.attendance, async (attendance: EventSettings['attendance']) => { await api('PUT', `/events/${e.id}/settings`, { ...e.settings, attendance }); await Promise.all([queryClient.invalidateQueries({ queryKey: ['event', e.id] }), queryClient.invalidateQueries({ queryKey: ['attendance', e.id] })]); toast('Devam ayarları kaydedildi'); });
  return <form onSubmit={f.submit} noValidate><h2>Devam ayarları</h2><div className="grid"><Field label="En az devam oranı (%)" inputMode="numeric" {...f.field('minPercent')} /><Field label="Geç katılımın değeri (%)" hint="50 yazarsan geç gelen yarım katılmış sayılır." inputMode="numeric" {...f.field('latePercent')} /><Select label="Mazeretli oturum" {...f.field('excused')}><option value="exclude">Hesaba katılmaz</option><option value="present">Katılmış sayılır</option><option value="absent">Katılmamış sayılır</option></Select><Field label="QR kodun geçerlilik süresi (saniye)" inputMode="numeric" {...f.field('qrSeconds')} /></div><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Devam ayarlarını kaydet</button></form>;
}

type Act = { x: Earning; kind: 'approve' | 'pay' | 'adjust' };
export function FeesTab({ e }: P) {
  const q = useQuery({ queryKey: ['fees', e.id], queryFn: () => get<FeeReport>(`/events/${e.id}/fees`) });
  const [act, setAct] = useState<Act | null>(null);
  const [confirm, setConfirm] = useState<Earning | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const r = q.data;
  const base = `/events/${e.id}`;
  const locked = e.status === 'archived';
  const done = async () => { setAct(null); await q.refetch(); };
  return (
    <>
      <div className="row row-between"><h2>Eğitim maliyeti: {formatMoney(r.totalAmount)}</h2><a className="btn" href={`/api${base}/fees-export`}>Ödeme raporunu CSV indir</a></div><p>Onaylanan {formatMinutes(r.totalMinutes)}. Ödenen {formatMoney(r.totalPaid)}, kalan {formatMoney(r.totalAmount - r.totalPaid)}.</p>
      {r.people.length > 0 && <div className="table-wrap" tabIndex={0} role="group" aria-label="Hakediş tablosu"><table><thead><tr><th>Kişi</th><th>Onaylanan süre</th><th>Hakediş</th><th>Ödenen</th></tr></thead><tbody>{r.people.map((p) => <tr key={p.userId}><td><b>{p.fullName}</b></td><td>{formatMinutes(p.minutes)}</td><td>{formatMoney(p.amount)}</td><td>{formatMoney(p.paid)}</td></tr>)}</tbody></table></div>}
      <h2>Hakedişler</h2>{!r.earnings.length && <p>Eğitimlere eğitmen atadığında burada görünür.</p>}
      <ul className="lines">{r.earnings.map((x) => <li key={x.id}><div><b>{x.fullName}, {x.trainingTitle}</b><span>{formatDateTime(x.startsAt)}. Planlanan {formatMinutes(x.plannedMinutes)}{x.actualMinutes !== null && `, bildirilen ${formatMinutes(x.actualMinutes)}`}{x.approvedMinutes !== null && `, onaylanan ${formatMinutes(x.approvedMinutes)}, saati ${formatMoney(x.hourlyRate)}`}</span>{x.note && <span>{x.note}</span>}{x.adjustments.map((a, i) => <span key={i}>Düzeltme: {formatMoney(a.oldAmount)} yerine {formatMoney(a.newAmount)}. {a.reason} ({a.by}, {formatDate(a.at)})</span>)}</div><div className="right"><b>{formatMoney(x.amount)}</b><span>{EARNING_STATUS[x.status]}{x.paidAt && `, ${formatDate(x.paidAt)}`}</span></div>
        {!locked && <div className="row">{x.status === 'draft' && x.ended && <button className="btn" onClick={() => setAct({ x, kind: 'approve' })}>Süreyi onayla</button>}{x.status === 'pending_payment' && <button className="btn" onClick={() => setConfirm(x)}>Ödemeyi onayla</button>}{x.status === 'approved' && <button className="btn" onClick={() => setAct({ x, kind: 'pay' })}>Ödendi işaretle</button>}{x.status !== 'draft' && <button className="btn" onClick={() => setAct({ x, kind: 'adjust' })}>Düzelt</button>}</div>}
        {act?.x.id === x.id && <ActionForm key={act.kind} act={act} base={base} onDone={done} onClose={() => setAct(null)} />}</li>)}</ul>
      {!locked && <Rates e={e} r={r} reload={q.refetch} />}
      {confirm && <Confirm title="Ödemeyi onayla" action="Ödemeyi onayla" onClose={() => setConfirm(null)} onConfirm={async () => { await api('POST', `${base}/earnings/${confirm.id}/payment`, { status: 'approved' }); await done(); toast('Ödeme onaylandı'); }}><p>{confirm.fullName} için {formatMoney(confirm.amount)} ödenmeye hazır sayılır. Ödemeyi yapınca “Ödendi işaretle” düğmesini kullan.</p></Confirm>}
    </>
  );
}
function ActionForm({ act: { x, kind }, base, onDone, onClose }: { act: Act; base: string; onDone: () => Promise<void>; onClose: () => void }) {
  const url = `${base}/earnings/${x.id}`;
  const schema = { approve: minutesSchema, pay: paymentSchema, adjust: adjustmentSchema }[kind];
  const f = useForm({ minutes: String(x.approvedMinutes ?? x.actualMinutes ?? x.plannedMinutes), hourlyRate: String(x.hourlyRate ?? '').replace('.', ','), reason: '', status: 'paid', paidAt: new Date().toISOString() as string | null, note: '' }, schema, async (d) => { await api('POST', `${url}/${{ approve: 'approve', pay: 'payment', adjust: 'adjust' }[kind]}`, d); await onDone(); toast({ approve: 'Süre onaylandı, tutar hesaplandı', pay: 'Ödendi olarak işaretlendi', adjust: 'Hakediş düzeltildi' }[kind]); });
  return <form className="panel full" onSubmit={f.submit} noValidate><div className="grid">{kind !== 'pay' && <Field label={kind === 'approve' ? 'Onaylanan süre (dakika)' : 'Doğru süre (dakika)'} inputMode="numeric" {...f.field('minutes')} />}{kind === 'adjust' && <Field label="Saatlik ücret (TL)" inputMode="decimal" {...f.field('hourlyRate')} />}{kind === 'pay' && <><Field label="Ödeme tarihi" type="datetime-local" value={toInput(f.values.paidAt)} error={f.errors.paidAt} onChange={(v) => f.setValues((s) => ({ ...s, paidAt: fromInput(v.target.value) }))} /><Field label="Açıklama" hint="Örnek: dekont numarası" {...f.field('note')} /></>}</div>{kind === 'adjust' && x.status === 'paid' && <p>Bu hakediş ödendi. Düzeltince “ödenen” tutar da yeni tutar olur; aradaki farkı ayrıca öde ve gerekçeye yaz.</p>}{kind === 'adjust' && <TextArea label="Gerekçe" hint="Eski tutarla birlikte silinemez biçimde saklanır." rows={2} {...f.field('reason')} />}<FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>{{ approve: 'Onayla', pay: 'Kaydet', adjust: 'Düzeltmeyi kaydet' }[kind]}</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}
function Rates({ e, r, reload }: P & { r: FeeReport; reload: () => Promise<unknown> }) {
  const staff = useStaff(e.id);
  const trainings = [...new Map(r.earnings.map((x) => [x.trainingId, x.trainingTitle]))];
  const [removing, setRemoving] = useState<string | null>(null);
  const f = useForm({ who: '', trainingId: '', hourlyRate: '' }, anyShape, async () => {
    const [userId, role] = f.values.who.split('|');
    const d = rateSchema.safeParse({ userId, role, trainingId: f.values.trainingId, hourlyRate: f.values.hourlyRate });
    if (!d.success) { f.setErrors(Object.fromEntries(d.error.issues.map((i) => [i.path[0] === 'hourlyRate' ? 'hourlyRate' : 'who', i.path[0] === 'hourlyRate' ? i.message : 'Kişi seç']))); throw new Error('Bazı alanları düzeltmen gerekiyor.'); }
    await api('PUT', `/events/${e.id}/fee-rates`, d.data); f.setValues((v) => ({ ...v, hourlyRate: '' })); await reload(); toast('Ücret kaydedildi');
  });
  return <section><h2>Saatlik ücretler</h2><p>Değişiklik yalnızca henüz onaylanmamış süreleri etkiler. Eğitime özel ücret, genel ücretin önüne geçer.</p>
    <ul className="lines">{r.rates.map((x) => <li key={x.id}><div><b>{x.fullName}</b><span>{STAFF_ROLES[x.role]}, {x.trainingTitle ?? 'bütün eğitimler'}</span></div><b>{formatMoney(x.hourlyRate)}</b><button className="btn" onClick={() => setRemoving(x.id)}>Kaldır</button></li>)}</ul>
    <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Select label="Kişi ve görevi" {...f.field('who')}><option value="">Seç</option>{staff.data?.map((s) => <option key={s.id} value={`${s.userId}|${s.role}`}>{s.fullName}, {STAFF_ROLES[s.role].toLocaleLowerCase('tr')}</option>)}</Select><Select label="Eğitim" {...f.field('trainingId')}><option value="">Bütün eğitimler</option>{trainings.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</Select><Field label="Saatlik ücret (TL)" inputMode="decimal" {...f.field('hourlyRate')} /></div><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Ücreti kaydet</button></form>
    {removing && <Confirm title="Ücreti kaldır" action="Ücreti kaldır" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', `/events/${e.id}/fee-rates/${removing}`); await reload(); toast('Ücret kaldırıldı'); }}><p>Onaylanmış hakedişler değişmez. Yeni süre onaylamak için yeniden ücret belirlemen gerekir.</p></Confirm>}</section>;
}
