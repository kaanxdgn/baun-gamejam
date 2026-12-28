import { appSettingsSchema, type AuditRow, createUserSchema, type Faculty, facultySchema, type Page, type UserRow } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, errorText, get, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, Pager, toast } from '../ui/parts';
import { AuditTable } from './audit-table';
import { Emails } from './emails';
import { Templates } from './event-social';

const TABS = [['kullanicilar', 'Kullanıcılar'], ['epostalar', 'E-postalar'], ['kayitlar', 'İşlem kayıtları'], ['fakulteler', 'Fakülte ve bölümler'], ['ayarlar', 'Ayarlar']] as const;
export function Admin() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('bolum') ?? 'kullanicilar';
  return <div className="wrap"><h1>Yönetim</h1><nav className="tabs" aria-label="Yönetim bölümleri">{TABS.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ bolum: k })}>{l}</button>)}</nav>{tab === 'epostalar' ? <><Emails base="/admin" /><Templates base="/admin" note="Bütün etkinliklerin varsayılan metinleridir; etkinlik kendi metnini yazabilir." /></> : tab === 'kayitlar' ? <Audit /> : tab === 'fakulteler' ? <Faculties /> : tab === 'ayarlar' ? <Settings /> : <Users />}</div>;
}
const USER_STATUS = { active: 'Etkin', pending: 'Etkinleştirme bekliyor', disabled: 'Kapalı' };
type Action = { user: UserRow; kind: 'disable' | 'enable' | 'sessions' | 'admin' | 'unadmin' | 'erase' };

function Users() {
  const { data: me } = useMe();
  const [filter, setFilter] = useState({ search: '', status: '', sort: 'created_at', page: 1 });
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const d = useDeferredValue(filter);
  const qs = new URLSearchParams({ page: String(d.page), sort: d.sort, dir: d.sort === 'created_at' ? 'desc' : 'asc', search: d.search, ...(d.status && { status: d.status }) });
  const q = useQuery({ queryKey: ['users', qs.toString()], queryFn: () => get<Page<UserRow>>(`/admin/users?${qs}`), placeholderData: (p) => p });
  const set = (v: Partial<typeof filter>) => setFilter((f) => ({ ...f, page: 1, ...v }));
  const info: Record<Action['kind'], [string, string, string]> = {
    disable: ['Hesabı kapat', 'Kişi giriş yapamaz ve açık oturumları hemen kapanır. Kayıtları silinmez.', 'Hesabı kapat'], enable: ['Hesabı aç', 'Kişi yeniden giriş yapabilir.', 'Hesabı aç'],
    erase: ['Kişisel verileri sil', 'Ad, iletişim, başvuru bilgileri, transkript ve paylaşımlar geri dönüşsüz silinir. Kişi KVKK kapsamında istediğinde kullan.', 'Kalıcı olarak sil'],
    sessions: ['Oturumları kapat', 'Kişi bütün cihazlarda yeniden giriş yapmak zorunda kalır.', 'Oturumları kapat'], admin: ['Sistem yöneticisi yap', 'Kişi bütün etkinlikleri, hesapları ve ayarları yönetebilir.', 'Yönetici yap'], unadmin: ['Yöneticiliği kaldır', 'Kişi yalnızca etkinliklerdeki görevlerini korur.', 'Yöneticiliği kaldır'],
  };
  async function run({ user, kind }: Action, reason: string) {
    const base = `/admin/users/${user.id}`;
    if (kind === 'disable' || kind === 'enable') await api('PATCH', `${base}/status`, { status: kind === 'disable' ? 'disabled' : 'active', reason });
    else if (kind === 'erase') await api('DELETE', base);
    else if (kind === 'sessions') await api('DELETE', `${base}/sessions`);
    else await api(kind === 'admin' ? 'PUT' : 'DELETE', `${base}/admin`);
    await q.refetch(); toast('İşlem tamamlandı');
  }
  return (
    <>
      <div className="filters"><Field label="Ad veya e-posta ara" type="search" value={filter.search} onChange={(e) => set({ search: e.target.value })} /><Select label="Durum" value={filter.status} onChange={(e) => set({ status: e.target.value })}><option value="">Hepsi</option>{Object.entries(USER_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Select label="Sıralama" value={filter.sort} onChange={(e) => set({ sort: e.target.value })}><option value="created_at">En yeni</option><option value="full_name">Ada göre</option><option value="email">E-postaya göre</option></Select>{!creating && <button className="btn btn-main" onClick={() => setCreating(true)}>Hesap aç</button>}</div>
      {creating && <CreateUser onClose={() => setCreating(false)} onDone={() => q.refetch()} />}
      {q.isPending ? <Loading /> : q.error ? <Failure error={q.error} retry={q.refetch} /> : !q.data.items.length ? <Empty title="Aramana uyan hesap yok"><p>Filtreleri temizleyip tekrar dene.</p></Empty> : <>
        <div className="table-wrap"><table><thead><tr><th>Kişi</th><th>Durum</th><th>Görev sayısı</th><th>Açılış</th><th><span className="sr">İşlemler</span></th></tr></thead><tbody>{q.data.items.map((u) => <tr key={u.id}><td><b>{u.fullName}</b><small>{u.email}</small></td><td>{USER_STATUS[u.status]}{u.isSystemAdmin && <small>Sistem yöneticisi</small>}</td><td>{u.roleCount}</td><td>{formatDateTime(u.createdAt)}</td>
          <td>{u.id === me?.id ? 'Senin hesabın' : <div className="row">{u.status === 'disabled' ? <><button className="btn" onClick={() => setAction({ user: u, kind: 'enable' })}>Hesabı aç</button><button className="btn" onClick={() => setAction({ user: u, kind: 'erase' })}>Kişisel verileri sil</button></> : <button className="btn" onClick={() => setAction({ user: u, kind: 'disable' })}>Hesabı kapat</button>}{u.status === 'active' && <><button className="btn" onClick={() => setAction({ user: u, kind: 'sessions' })}>Oturumları kapat</button><button className="btn" onClick={() => setAction({ user: u, kind: u.isSystemAdmin ? 'unadmin' : 'admin' })}>{u.isSystemAdmin ? 'Yöneticiliği kaldır' : 'Yönetici yap'}</button></>}</div>}</td></tr>)}</tbody></table></div>
        <Pager {...q.data} onPage={(page) => setFilter((f) => ({ ...f, page }))} /></>}
      {action && <Confirm title={info[action.kind][0]} action={info[action.kind][2]} danger={action.kind !== 'enable'} needsReason={action.kind === 'disable' || action.kind === 'enable'} onClose={() => setAction(null)} onConfirm={(reason) => run(action, reason)}><p><b>{action.user.fullName}</b> ({action.user.email})</p><p>{info[action.kind][1]}</p></Confirm>}
    </>
  );
}
function CreateUser({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const f = useForm({ fullName: '', email: '' }, createUserSchema, async (d) => { await api('POST', '/admin/users', d); toast('Hesap açıldı, etkinleştirme e-postası sıraya alındı'); onDone(); onClose(); });
  return <form className="panel" onSubmit={f.submit} noValidate><p>Kişi, e-postasına gelen bağlantıdan kendi şifresini belirler.</p><FormError>{f.failure}</FormError><div className="grid"><Field label="Ad soyad" {...f.field('fullName')} /><Field label="E-posta" type="email" {...f.field('email')} /></div><div className="row"><button className="btn btn-main" disabled={f.busy}>Hesap aç</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}
function Audit() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['audit', page], queryFn: () => get<Page<AuditRow>>(`/admin/audit?page=${page}`), placeholderData: (p) => p });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <AuditTable data={q.data} onPage={setPage} />;
}
type AppSettings = { studentEmailDomains: string[]; retention: { transcriptMonths: number; applicantMonths: number; mailMonths: number } };
function Settings() {
  const q = useQuery({ queryKey: ['settings'], queryFn: () => get<AppSettings>('/admin/settings') });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <SettingsForm s={q.data} />;
}
const PERIODS = { transcriptMonths: ['Transkript dosyaları (ay)', 'Etkinliğin sonuç tarihinden sonra silinir.'], applicantMonths: ['Başvurudaki kişisel bilgiler (ay)', 'Ad, numara, telefon, not ortalaması ve yazılar silinir; istatistikler kalır.'], mailMonths: ['Gönderilen e-posta kayıtları (ay)', 'Alıcı adresi ve içerik bilgisi silinir.'] } as const;
function SettingsForm({ s }: { s: AppSettings }) {
  const [text, setText] = useState(s.studentEmailDomains.join('\n'));
  const f = useForm({ studentEmailDomains: s.studentEmailDomains, retention: { transcriptMonths: String(s.retention.transcriptMonths), applicantMonths: String(s.retention.applicantMonths), mailMonths: String(s.retention.mailMonths) } }, appSettingsSchema, async (d) => { await api('PUT', '/admin/settings', d); toast('Ayarlar kaydedildi'); });
  return <form className="narrow-form" onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError><TextArea label="Öğrenci e-posta uzantıları" hint="Her satıra bir uzantı yaz. Yalnızca bu uzantılarla hesap açılabilir." error={f.errors.studentEmailDomains} value={text} onChange={(e) => { setText(e.target.value); f.setValues((v) => ({ ...v, studentEmailDomains: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })); }} />
    <h2>Veri saklama süreleri</h2><p>Süresi dolan veri saatlik bir işle geri dönüşsüz silinir.</p>{(Object.keys(PERIODS) as (keyof typeof PERIODS)[]).map((k) => <Field key={k} label={PERIODS[k][0]} hint={PERIODS[k][1]} inputMode="numeric" value={f.values.retention[k]} error={f.errors[`retention.${k}`]} onChange={(e) => f.setValues((v) => ({ ...v, retention: { ...v.retention, [k]: e.target.value } }))} />)}
    <button className="btn btn-main" disabled={f.busy}>Ayarları kaydet</button></form>;
}

function Faculties() {
  const q = useQuery({ queryKey: ['faculties'], queryFn: () => get<Faculty[]>('/admin/faculties') });
  const run = async (fn: () => Promise<unknown>, text: string) => { try { await fn(); await q.refetch(); toast(text); } catch (e) { toast(errorText(e), true); } };
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const toggle = (path: string, isActive: boolean) => run(() => api('PATCH', path, { isActive }), isActive ? 'Listeye eklendi' : 'Listeden kaldırıldı');
  return <><p>Listeden kaldırılan birim yeni başvurularda görünmez, eski başvurularda korunur.</p><AddUnit label="Yeni fakülte veya yüksekokul" onAdd={(name) => run(() => api('POST', '/admin/faculties', { name }), 'Fakülte eklendi')} />
    {q.data.map((f) => <details key={f.id} className="unit"><summary>{f.name}{!f.isActive && ' (listede değil)'}</summary>
      <ul className="lines">{f.departments.map((d) => <li key={d.id}><span>{d.name}{!d.isActive && ' (listede değil)'}</span><button className="btn" onClick={() => toggle(`/admin/departments/${d.id}`, !d.isActive)}>{d.isActive ? 'Listeden kaldır' : 'Listeye ekle'}</button></li>)}</ul>
      <AddUnit label="Yeni bölüm" onAdd={(name) => run(() => api('POST', '/admin/departments', { facultyId: f.id, name }), 'Bölüm eklendi')} />
      <button className="btn" onClick={() => toggle(`/admin/faculties/${f.id}`, !f.isActive)}>{f.isActive ? 'Fakülteyi listeden kaldır' : 'Fakülteyi listeye ekle'}</button></details>)}</>;
}
function AddUnit({ label, onAdd }: { label: string; onAdd: (name: string) => Promise<void> }) {
  const f = useForm({ name: '' }, facultySchema, async (d: { name: string }) => { await onAdd(d.name); f.setValues({ name: '' }); });
  return <form className="inline-form" onSubmit={f.submit} noValidate><Field label={label} {...f.field('name')} /><button className="btn" disabled={f.busy}>Ekle</button></form>;
}
