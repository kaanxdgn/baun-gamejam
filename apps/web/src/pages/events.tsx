import { ASSIGNABLE_ROLES, assignRoleSchema, type AuditRow, createEventSchema, eventPhase, type EventStatus, type EventSummary, type ManagedEvent, type Notice, type Page, PHASE_LABELS, ROLE_LABELS, type RoleRow, STATUS_LABELS, type TrainingRow, updateEventSchema } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api, get, queryClient, useMe } from '../lib/api';
import { formatDateTime, formatRange, fromInput, toInput } from '../lib/format';
import { Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, toast } from '../ui/parts';
import { AuditTable } from './audit-table';
import { AttendanceTab, FeesTab, TrainingsTab } from './event-camp';
import { JamAdminTab, JuryAdminTab, TeamsTab } from './event-jam';
import { BudgetTab, ResourcesTab } from './event-budget';
import { CertificatesTab } from './event-certificates';
import { ReportsTab } from './event-reports';
import { AnnouncementsTab, EmailsTab, MediaTab } from './event-social';
import { ApplicationsTab, SelectionTab } from './event-applications';
import { FormTab, ScoringTab, ThemeTab } from './event-config';
import { MyApplications } from './my-applications';

const useEvents = () => useQuery({ queryKey: ['events'], queryFn: () => get<EventSummary[]>('/events') });
export const Status = ({ value }: { value: EventStatus }) => <span className={`tag tag-${value}`}>{STATUS_LABELS[value]}</span>;

export function MyEvents() {
  const { data: me } = useMe();
  const { data, error, isPending, refetch } = useEvents();
  const [creating, setCreating] = useState(false);
  if (isPending) return <Loading />;
  if (error) return <Failure error={error} retry={refetch} />;
  const joined = me!.roles.filter((r) => r.role === 'participant');
  return (
    <div className="wrap">
      <div className="row row-between"><h1>Panelim</h1><div className="row">{(me!.isSystemAdmin || me!.roles.some((r) => r.role === 'organizer')) && <Link className="btn" to="/yillar">Yılları karşılaştır</Link>}{me!.isSystemAdmin && !creating && <button className="btn btn-main" onClick={() => setCreating(true)}>Etkinlik oluştur</button>}</div></div>
      {creating && <CreateEvent events={data} onClose={() => setCreating(false)} />}
      <NewNotices />
      <Teaching />
      <MyApplications />
      {data.length > 0 && <section><h2>Görevli olduğun etkinlikler</h2><ul className="lines">{data.map((e) => <li key={e.id}><div><Link to={me!.isSystemAdmin || me!.roles.some((r) => r.eventId === e.id && r.role === 'organizer') ? `/panel/etkinlik/${e.id}` : `/kamp/${e.id}`}><b>{e.name} {e.year}</b></Link><span>{[...me!.roles.filter((r) => r.eventId === e.id && r.role !== 'participant' && r.role !== 'applicant').map((r) => ROLE_LABELS[r.role]), PHASE_LABELS[eventPhase(e)], formatRange(e.applicationStartsAt, e.resultsAt)].join(', ')}</span></div><Status value={e.status} /></li>)}</ul></section>}
      {joined.length > 0 && <section><h2>Katıldığın etkinlikler</h2><ul className="lines">{joined.map((r) => <li key={r.role + r.eventId}><Link to={`/kamp/${r.eventId}`}><b>{r.eventName}</b></Link><span>Kamp alanını aç</span></li>)}</ul></section>}
      {!data.length && !me!.roles.length && !creating && <Empty title="Henüz bir etkinlikte yer almıyorsun"><p>Açık başvuruları görmek için <Link to="/">etkinliklere bak</Link>.</p></Empty>}
    </div>
  );
}
/** Eğitmen ve yardımcı eğitmenin başlangıç noktası: verdiği eğitimler, destek talepleri ve hakediş. */
function Teaching() {
  const { data: me } = useMe();
  const events = [...new Map(me!.roles.filter((r) => r.eventId && (r.role === 'instructor' || r.role === 'assistant_instructor')).map((r) => [r.eventId!, r.eventName])).entries()];
  if (!events.length) return null;
  return <section className="panel"><h2>Eğitmen panelin</h2>{events.map(([id, name]) => <TeachingEvent key={id} id={id} name={name ?? 'Etkinlik'} userId={me!.id} />)}</section>;
}
function TeachingEvent({ id, name, userId }: { id: string; name: string; userId: string }) {
  const q = useQuery({ queryKey: ['trainings', id], queryFn: () => get<TrainingRow[]>(`/events/${id}/trainings`) });
  const mine = (q.data ?? []).filter((t) => !t.cancelled && t.staff.some((s) => s.userId === userId));
  return <div><h3>{name}</h3>
    {q.isPending ? <Loading /> : q.error ? <Failure error={q.error} retry={q.refetch} /> : mine.length ? <><p>Yoklama açmak, materyal eklemek ve soruları yanıtlamak için eğitimini aç.</p><ul className="lines">{mine.map((t) => <li key={t.id}><div><Link to={`/kamp/${id}/egitim/${t.id}`}><b>{t.title}</b></Link><span>{formatDateTime(t.startsAt)}, {t.location}</span></div></li>)}</ul></> : <p>Eğitmen yetkin var ama henüz bir eğitime atanmadın. Organizatör seni bir eğitime ekleyince burada görünecek.</p>}
    <div className="row"><Link className="btn" to={`/kamp/${id}`}>Programın tamamı</Link><Link className="btn" to={`/kamp/${id}?bolum=destek`}>Destek talepleri</Link><Link className="btn" to={`/kamp/${id}?bolum=hakedis`}>Hakedişlerim</Link></div></div>;
}
/** Panelin başında, okunmamış son bildirimler. */
function NewNotices() {
  const { data } = useQuery({ queryKey: ['notices', 1, true], queryFn: () => get<Page<Notice>>('/notifications?unread=1') });
  if (!data?.items.length) return null;
  return <section className="panel"><div className="row row-between"><h2>Yeni bildirimler</h2><Link to="/bildirimler">Hepsini gör</Link></div><ul className="lines">{data.items.slice(0, 3).map((n) => <li key={n.id}><div>{n.link ? <Link to={n.link}><b>{n.title}</b></Link> : <b>{n.title}</b>}<span>{n.body.split('\n')[0]}</span></div></li>)}</ul></section>;
}
function CreateEvent({ events, onClose }: { events: EventSummary[]; onClose: () => void }) {
  const navigate = useNavigate();
  const f = useForm({ name: '', year: String(new Date().getFullYear()), copyFromId: '' }, createEventSchema, async (d) => { const { id } = await api<{ id: string }>('POST', '/events', d); await queryClient.invalidateQueries({ queryKey: ['events'] }); toast('Etkinlik taslak olarak oluşturuldu'); navigate(`/panel/etkinlik/${id}`); });
  return <form className="panel" onSubmit={f.submit} noValidate><h2>Yeni etkinlik</h2><FormError>{f.failure}</FormError><div className="grid"><Field label="Etkinlik adı" {...f.field('name')} /><Field label="Yıl" type="number" {...f.field('year')} />
    <Select label="Ayarları kopyala" hint="Metinler, tema, sorular, kriterler ve kontenjanlar kopyalanır. Tarihler ve kişiler kopyalanmaz." {...f.field('copyFromId')}><option value="">Boş başla</option>{events.map((e) => <option key={e.id} value={e.id}>{e.name} {e.year}</option>)}</Select></div>
    <div className="row"><button className="btn btn-main" disabled={f.busy}>Etkinlik oluştur</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}

const GROUPS = [
  ['Etkinlik', [['bilgiler', 'Bilgiler'], ['tema', 'Tema ve sayfa'], ['gorevliler', 'Görevliler'], ['kayitlar', 'İşlem kayıtları']]],
  ['Başvuru', [['form', 'Başvuru formu'], ['puanlama', 'Puanlama ayarları'], ['basvurular', 'Başvurular'], ['secim', 'Seçim']]],
  ['Eğitim kampı', [['egitimler', 'Eğitimler'], ['devam', 'Devam durumu'], ['ucretler', 'Ücretler']]],
  ['Game Jam', [['takimlar', 'Takımlar'], ['yarisma', 'Yarışma'], ['juri', 'Jüri ve sonuçlar'], ['belgeler', 'Belgeler']]],
  ['İletişim', [['duyurular', 'Duyurular'], ['epostalar', 'E-postalar'], ['medya', 'Paylaşımlar']]],
  ['Organizasyon', [['butce', 'Sponsor ve bütçe'], ['kaynaklar', 'Kaynak ve görevler'], ['raporlar', 'Raporlar']]],
] as const;
export function ManageEvent() {
  const { eventId } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: e, error, isPending, refetch } = useQuery({ queryKey: ['event', eventId], queryFn: () => get<ManagedEvent>(`/events/${eventId}`) });
  if (isPending) return <Loading />;
  if (error) return <Failure error={error} retry={refetch} />;
  const tab = params.get('bolum') ?? 'bilgiler';
  return (
    <div className="wrap">
      <div className="row row-between"><h1>{e.name} {e.year}</h1><Status value={e.status} /></div>
      <p>{PHASE_LABELS[eventPhase(e)]}. <Link to={`/etkinlik/${e.slug}`}>{e.status === 'draft' ? 'Sayfayı ön izle' : 'Etkinlik sayfasını aç'}</Link>{' '}<Link to={`/kamp/${e.id}`}>Kamp alanı</Link></p>
      {!e.canManage ? <p>Bu etkinlikteki görevin: {e.myRoles.map((r) => ROLE_LABELS[r].toLocaleLowerCase('tr')).join(', ')}. Etkinlik ayarlarını organizatörler yönetir.</p> : <>
        <StatusActions e={e} />
        <div className="manage"><div className="side"><div className="side-select"><Select label="Bölüm" value={tab} onChange={(x) => setParams({ bolum: x.target.value })}>{GROUPS.map(([g, list]) => <optgroup key={g} label={g}>{list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}</Select></div>
          <nav aria-label="Etkinlik bölümleri">{GROUPS.map(([g, list]) => <div key={g} role="group" aria-label={g}><b>{g}</b>{list.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ bolum: k })}>{l}</button>)}</div>)}</nav></div><div className="manage-main">
        {tab === 'duyurular' ? <AnnouncementsTab e={e} /> : tab === 'medya' ? <MediaTab e={e} /> : tab === 'belgeler' ? <CertificatesTab e={e} /> : tab === 'butce' ? <BudgetTab e={e} /> : tab === 'kaynaklar' ? <ResourcesTab e={e} /> : tab === 'raporlar' ? <ReportsTab e={e} /> : tab === 'takimlar' ? <TeamsTab e={e} /> : tab === 'yarisma' ? <JamAdminTab e={e} /> : tab === 'juri' ? <JuryAdminTab e={e} /> : tab === 'egitimler' ? <TrainingsTab e={e} /> : tab === 'devam' ? <AttendanceTab e={e} /> : tab === 'ucretler' ? <FeesTab e={e} /> : tab === 'tema' ? <ThemeTab key={e.id} e={e} /> : tab === 'form' ? <FormTab e={e} /> : tab === 'puanlama' ? <ScoringTab e={e} /> : tab === 'basvurular' ? <ApplicationsTab e={e} /> : tab === 'secim' ? <SelectionTab e={e} /> : tab === 'epostalar' ? <EmailsTab e={e} /> : tab === 'gorevliler' ? <Staff e={e} /> : tab === 'kayitlar' ? <Log id={e.id} /> : <EditEvent key={e.version} e={e} />}</div></div>
      </>}
    </div>
  );
}
function StatusActions({ e }: { e: ManagedEvent }) {
  const { data: me } = useMe();
  const [target, setTarget] = useState<EventStatus | null>(null);
  const text: Record<EventStatus, [string, string, string]> = {
    published: ['Etkinliği yayınla', 'Etkinlik sayfası herkese açılır ve başvuru tarihleri geçerli olur.', 'Yayınla'],
    draft: ['Taslağa çevir', 'Etkinlik sayfası ziyaretçilere kapanır. Başvuru alınmışsa bu işlem yapılamaz.', 'Taslağa çevir'],
    archived: ['Etkinliği arşivle', 'Etkinlik bilgileri ve teması kilitlenir. Kilidi yalnızca sistem yöneticisi açabilir.', 'Arşivle'],
  };
  const reopening = e.status === 'archived';
  const [title, body, action] = target ? (reopening ? ['Arşivden çıkar', 'Etkinlik yeniden düzenlenebilir hale gelir. Gerekçen işlem kayıtlarına yazılır.', 'Arşivden çıkar'] : text[target]) : ['', '', ''];
  return (
    <div className="row">
      {e.status === 'draft' && <button className="btn btn-main" onClick={() => setTarget('published')}>Yayınla</button>}
      {e.status === 'published' && <><button className="btn" onClick={() => setTarget('draft')}>Taslağa çevir</button>{eventPhase(e) === 'finished' && <button className="btn" onClick={() => setTarget('archived')}>Arşivle</button>}</>}
      {reopening && me?.isSystemAdmin && <button className="btn" onClick={() => setTarget('published')}>Arşivden çıkar</button>}
      {target && <Confirm title={title} action={action} needsReason={reopening} onClose={() => setTarget(null)} onConfirm={async (reason) => { await api('POST', `/events/${e.id}/status`, { status: target, reason }); await queryClient.invalidateQueries(); toast('Etkinlik durumu değişti'); }}><p>{body}</p></Confirm>}
    </div>
  );
}

const DATES = [['applicationStartsAt', 'Başvuru başlangıcı'], ['applicationEndsAt', 'Başvuru bitişi'], ['confirmationDeadline', 'Katılım onayı son tarihi'], ['trainingStartsAt', 'Eğitim başlangıcı'], ['trainingEndsAt', 'Eğitim bitişi'], ['jamStartsAt', 'Yarışma başlangıcı'], ['jamEndsAt', 'Yarışma bitişi'], ['resultsAt', 'Sonuçların açıklanması']] as const;
function EditEvent({ e }: { e: ManagedEvent }) {
  const locked = e.status === 'archived';
  const initial = { name: e.name, year: String(e.year), tagline: e.tagline ?? '', description: e.description, location: e.location, contactEmail: e.contactEmail ?? '', contactPhone: e.contactPhone ?? '', rules: e.rules, programmerQuota: String(e.programmerQuota), designerQuota: String(e.designerQuota), version: e.version,
    ...Object.fromEntries(DATES.map(([k]) => [k, e[k]])) as Record<(typeof DATES)[number][0], string | null> };
  const f = useForm(initial, updateEventSchema, async (d) => { await api('PATCH', `/events/${e.id}`, d); toast('Etkinlik kaydedildi'); await queryClient.invalidateQueries(); });
  return (
    <form onSubmit={f.submit} noValidate><fieldset disabled={locked}>
      {locked && <p className="banner">Bu etkinlik arşivlendi, bilgileri değiştirilemez.</p>}
      <h2>Tanıtım</h2><div className="grid"><Field label="Etkinlik adı" {...f.field('name')} /><Field label="Yıl" type="number" {...f.field('year')} /><Field label="Kısa tanıtım" {...f.field('tagline')} /><Field label="Konum" {...f.field('location')} /><Field label="İletişim e-postası" type="email" {...f.field('contactEmail')} /><Field label="İletişim telefonu" type="tel" {...f.field('contactPhone')} /></div>
      <TextArea label="Açıklama" rows={5} {...f.field('description')} /><TextArea label="Kurallar" hint="Her satır ayrı bir paragraf olur." rows={5} {...f.field('rules')} />
      <h2>Tarihler</h2><p>Bütün saatler Türkiye saatidir.</p><div className="grid">{DATES.map(([k, label]) => <Field key={k} label={label} type="datetime-local" value={toInput(f.values[k])} error={f.errors[k]} onChange={(ev) => f.setValues((v) => ({ ...v, [k]: fromInput(ev.target.value) }))} />)}</div>
      <h2>Kontenjan</h2><div className="grid"><Field label="Programcı" type="number" min={0} {...f.field('programmerQuota')} /><Field label="Tasarımcı" type="number" min={0} {...f.field('designerQuota')} /></div>
      <FormError>{f.failure}</FormError>{!locked && <button className="btn btn-main" disabled={f.busy}>{f.busy ? 'Kaydediliyor' : 'Etkinliği kaydet'}</button>}
    </fieldset></form>
  );
}
function Staff({ e }: { e: ManagedEvent }) {
  const { data: me } = useMe();
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['event-roles', e.id], queryFn: () => get<RoleRow[]>(`/events/${e.id}/roles`) });
  const [removing, setRemoving] = useState<RoleRow | null>(null);
  const roles = ASSIGNABLE_ROLES.filter((r) => r !== 'organizer' || me?.isSystemAdmin);
  const f = useForm({ email: '', role: 'instructor' }, assignRoleSchema, async (d) => { await api('POST', `/events/${e.id}/roles`, d); f.setValues((v) => ({ ...v, email: '' })); await refetch(); toast((d as { role: string }).role.endsWith('instructor') ? 'Görev verildi. Şimdi Eğitimler bölümünden bir eğitime ekle' : 'Görev verildi'); });
  if (isPending) return <Loading />;
  if (error) return <Failure error={error} retry={refetch} />;
  const locked = e.status === 'archived';
  return (
    <>
      {!locked && <form className="panel" onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError><div className="grid"><Field label="Kişinin e-postası" type="email" {...f.field('email')} /><Select label="Görev" {...f.field('role')}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></div><button className="btn btn-main" disabled={f.busy}>Görev ver</button></form>}
      {data.length ? <ul className="lines">{data.map((r) => <li key={r.id}><div><b>{r.fullName}</b><span>{r.email}</span></div><span>{ROLE_LABELS[r.role]}</span>{!locked && (r.role !== 'organizer' || me?.isSystemAdmin) && <button className="btn" onClick={() => setRemoving(r)}>Görevden al</button>}</li>)}</ul> : <Empty title="Henüz görevli yok" />}
      {removing && <Confirm title="Görevden al" action="Görevden al" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', `/events/${e.id}/roles/${removing.id}`); await refetch(); toast('Görev kaldırıldı'); }}><p>{removing.fullName} bu etkinlikteki {ROLE_LABELS[removing.role].toLocaleLowerCase('tr')} yetkisini hemen kaybeder.</p></Confirm>}
    </>
  );
}
function Log({ id }: { id: string }) {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ['event-audit', id, page], queryFn: () => get<Page<AuditRow>>(`/events/${id}/audit?page=${page}`), placeholderData: (p) => p });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <AuditTable data={q.data} onPage={setPage} />;
}
