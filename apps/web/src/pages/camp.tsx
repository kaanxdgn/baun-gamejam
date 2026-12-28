import { type Announcement, ATTENDANCE_STATUS, type Earning, EARNING_STATUS, minutesSchema, type MyAttendance, STAFF_ROLES, type TrainingRow } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, get, useMe } from '../lib/api';
import { formatDate, formatDateTime, formatMinutes, formatMoney, formatPercent, formatTime } from '../lib/format';
import { Field, FormError, useForm } from '../ui/form';
import { Empty, Failure, Loading, toast } from '../ui/parts';
import { CreativeTab, JamTab, SupportTab } from './jam';
import { JuryTab } from './jury';

export function useEventRoles() {
  const { eventId } = useParams();
  const { data: me } = useMe();
  const mine = me!.roles.filter((r) => r.eventId === eventId);
  return { eventId: eventId!, name: mine[0]?.eventName ?? 'Kamp alanı', has: (...roles: string[]) => mine.some((r) => roles.includes(r.role)), manages: me!.isSystemAdmin || mine.some((r) => r.role === 'organizer') };
}

export function Camp() {
  const { eventId, name, has, manages } = useEventRoles();
  const [params, setParams] = useSearchParams();
  const tabs = [['program', 'Program'], ['duyurular', 'Duyurular'], ['yarisma', 'Yarışma'], ...(has('participant') ? [['girdiler', 'Yaratıcı girdilerim']] : []), ...(has('jury') ? [['juri', 'Jüri']] : []), ...(manages || has('instructor', 'assistant_instructor') ? [['destek', 'Destek talepleri']] : []), ...(has('participant') ? [['devam', 'Devam durumum']] : []), ...(has('instructor', 'assistant_instructor') ? [['hakedis', 'Hakedişlerim']] : [])];
  const tab = params.get('bolum') ?? 'program';
  return (
    <div className="wrap"><h1>{name}</h1>{manages && <p><Link to={`/panel/etkinlik/${eventId}?bolum=egitimler`}>Eğitimleri yönet</Link></p>}
      {tabs.length > 1 && <nav className="tabs" aria-label="Kamp bölümleri">{tabs.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ bolum: k })}>{l}</button>)}</nav>}
      {tab === 'duyurular' ? <News id={eventId} /> : tab === 'yarisma' ? <JamTab id={eventId} /> : tab === 'girdiler' ? <CreativeTab id={eventId} /> : tab === 'juri' ? <JuryTab id={eventId} /> : tab === 'destek' ? <SupportTab id={eventId} /> : tab === 'devam' ? <Attendance id={eventId} /> : tab === 'hakedis' ? <Earnings id={eventId} /> : <Program id={eventId} />}</div>
  );
}

/** Her gün bir sütun; eğitimler başlama saatine göre sıralı. Telefonda günler alt alta gelir. */
function Program({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['trainings', id], queryFn: () => get<TrainingRow[]>(`/events/${id}/trainings`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (!q.data.length) return <Empty title="Program henüz hazırlanmadı"><p>Eğitimler eklendiğinde burada görünecek.</p></Empty>;
  const key = (iso: string) => formatDate(iso, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const days = [...new Set(q.data.map((t) => key(t.startsAt)))];
  const now = Date.now();
  return <div className="calendar">{days.map((d) => { const list = q.data.filter((t) => key(t.startsAt) === d); return <section key={d} aria-label={formatDate(list[0].startsAt)}><h2>{formatDate(list[0].startsAt, { weekday: 'long' })}<small>{formatDate(list[0].startsAt, { day: 'numeric', month: 'long' })}</small></h2>
    {list.map((t) => <Link key={t.id} to={`/kamp/${id}/egitim/${t.id}`} className={`slot${t.cancelled ? ' slot-off' : Date.parse(t.endsAt) < now ? ' slot-past' : Date.parse(t.startsAt) <= now ? ' slot-now' : ''}`}><span>{formatTime(t.startsAt)} – {formatTime(t.endsAt)}{t.cancelled ? ', iptal' : Date.parse(t.startsAt) <= now && now < Date.parse(t.endsAt) ? ', şimdi' : ''}</span><b>{t.title}</b><span>{t.location}</span>{t.staff.length > 0 && <span>{t.staff.map((s) => s.fullName).join(', ')}</span>}</Link>)}</section>; })}</div>;
}

function Attendance({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['my-attendance', id], queryFn: () => get<MyAttendance>(`/events/${id}/my-attendance`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const a = q.data;
  return <><h2>Devam oranın: {formatPercent(a.percent)}</h2><p>{a.meets === null ? `Etkinliği tamamlamak için en az %${a.minPercent} devam gerekir.` : a.meets ? `En az %${a.minPercent} devam koşulunu karşılıyorsun.` : `En az %${a.minPercent} gerekiyor. Şu an koşulu karşılamıyorsun.`}</p>
    {a.records.length ? <ul className="lines">{a.records.map((r, i) => <li key={i}><div><b>{r.training}</b><span>{r.session}, {formatDateTime(r.startsAt)}</span></div><span>{ATTENDANCE_STATUS[r.status]}</span></li>)}</ul> : <p>Henüz yoklama alınmadı.</p>}</>;
}

function Earnings({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['my-earnings', id], queryFn: () => get<Earning[]>(`/events/${id}/my-earnings`) });
  const [open, setOpen] = useState('');
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (!q.data.length) return <Empty title="Sana atanmış eğitim yok" />;
  const total = q.data.reduce((s, e) => s + Math.round((e.amount ?? 0) * 100), 0) / 100;
  return <><h2>Onaylanan toplam: {formatMoney(total)}</h2><p>Bu sayfadaki tutarları yalnızca sen, organizatörler ve sistem yöneticisi görür.</p><ul className="lines">{q.data.map((e) => <li key={e.id}><div><b>{e.trainingTitle}</b><span>{formatDateTime(e.startsAt)}, {STAFF_ROLES[e.role].toLocaleLowerCase('tr')}. Planlanan {formatMinutes(e.plannedMinutes)}{e.approvedMinutes !== null ? `, onaylanan ${formatMinutes(e.approvedMinutes)}` : e.actualMinutes !== null ? `, bildirdiğin ${formatMinutes(e.actualMinutes)}` : ''}</span>{e.note && <span>{e.note}</span>}{e.adjustments.map((a, i) => <span key={i}>Düzeltme: {formatMoney(a.oldAmount)} yerine {formatMoney(a.newAmount)}. {a.reason}</span>)}
    {open === e.id && <ActualForm eventId={id} e={e} onDone={() => { setOpen(''); void q.refetch(); }} />}</div><div className="right"><b>{formatMoney(e.amount)}</b><span>{EARNING_STATUS[e.status]}{e.paidAt && `, ${formatDate(e.paidAt)}`}</span></div>{e.status === 'draft' && e.ended && open !== e.id && <button className="btn" onClick={() => setOpen(e.id)}>Gerçekleşen süreyi bildir</button>}</li>)}</ul></>;
}
function ActualForm({ eventId, e, onDone }: { eventId: string; e: Earning; onDone: () => void }) {
  const f = useForm({ minutes: String(e.actualMinutes ?? e.plannedMinutes) }, minutesSchema, async (d) => { await api('PUT', `/events/${eventId}/earnings/${e.id}/actual`, d); toast('Süre bildirildi'); onDone(); });
  return <form className="inline-form" onSubmit={f.submit} noValidate><Field label="Gerçekleşen süre (dakika)" inputMode="numeric" {...f.field('minutes')} /><button className="btn btn-main" disabled={f.busy}>Bildir</button><FormError>{f.failure}</FormError></form>;
}

function News({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['announcements', id], queryFn: () => get<Announcement[]>(`/events/${id}/announcements`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const list = q.data.filter((a) => a.published);
  return !list.length ? <Empty title="Henüz duyuru yok" /> : <>{list.map((a) => <article key={a.id} className="answer"><h2>{a.title}</h2><small>{formatDateTime(a.publishAt)}</small><p className="pre">{a.body}</p></article>)}</>;
}
