import { creativeSchema, type JamInfo, type MyCreative, type Support, SUPPORT_STATUS, supportUpdateSchema, type TeamSummary } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, get, reloadMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Field, FormError, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, toast } from '../ui/parts';
import { useEventRoles } from './camp';

/** Geri sayım sunucu saatine göredir; bilgisayarın saati yanlış olsa da doğru gösterir. */
export function useServerClock(serverNow?: string, receivedAt?: number) {
  const [skew, setSkew] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (serverNow && receivedAt) setSkew(Date.parse(serverNow) - receivedAt); }, [serverNow, receivedAt]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now + skew;
}
export function Clock({ label, until, now }: { label: string; until: string; now: number }) {
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  return <div className="clock"><span>{label}</span><b role="timer">{Math.floor(s / 3600)}:{String(Math.floor(s / 60) % 60).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}</b><span>{formatDateTime(until)}</span></div>;
}

export function JamTab({ id }: { id: string }) {
  const { has } = useEventRoles();
  const q = useQuery({ queryKey: ['jam', id], queryFn: () => get<JamInfo>(`/events/${id}/jam`), refetchInterval: 60_000 });
  const teams = useQuery({ queryKey: ['teams', id], queryFn: () => get<TeamSummary[]>(`/events/${id}/teams`) });
  const now = useServerClock(q.data?.serverNow, q.dataUpdatedAt);
  const [leaving, setLeaving] = useState(false);
  const revealAt = q.data?.revealAt;
  const waiting = !!revealAt && !q.data?.theme && Date.parse(revealAt) <= now;
  useEffect(() => { if (waiting) void q.refetch(); }, [waiting]); // Tema anı gelince kendiliğinden getirilir.
  if (q.isPending || teams.isPending) return <Loading />;
  if (q.error || teams.error) return <Failure error={q.error ?? teams.error} retry={() => { void q.refetch(); void teams.refetch(); }} />;
  const j = q.data, deadline = j.myDeadline ?? j.endsAt;
  const team = teams.data.find((t) => t.id === j.myTeamId);
  return (
    <>
      {j.startsAt && now < Date.parse(j.startsAt) ? <Clock label="Yarışmanın başlamasına" until={j.startsAt} now={now} /> : deadline && now < Date.parse(deadline) ? <Clock label="Teslim için kalan süre" until={deadline} now={now} /> : deadline ? <p>Teslim süresi {formatDateTime(deadline)} tarihinde doldu.</p> : <p>Yarışma tarihleri henüz açıklanmadı.</p>}
      {j.theme ? <section className="panel"><h2>Yarışma teması{!j.theme.revealed && ' (yalnızca organizatörler görüyor)'}</h2><p className="jam-theme">{j.theme.title}</p><p className="pre">{j.theme.description}</p></section> : revealAt && <p>Tema {formatDateTime(revealAt)} tarihinde burada açıklanacak.</p>}
      {j.extensions.length > 0 && <section><h2>Süre uzatmaları</h2><ul className="lines">{j.extensions.map((x, i) => <li key={i}><div><b>{x.team ?? 'Bütün takımlar'}</b><span>{x.reason}</span></div><span>Yeni son tarih {formatDateTime(x.newDeadline)}</span></li>)}</ul></section>}
      {team ? <section><h2>Takımın: {team.name}</h2><p>{team.members.map((m) => m.fullName).join(', ')}</p><Link className="btn btn-main" to={`/kamp/${id}/takim/${team.id}`}>Takım alanını aç</Link></section> : has('participant') && <p>Takımın henüz belli olmadı.</p>}
      {teams.data.length > 0 && <section><h2>Takımlar</h2><ul className="lines">{teams.data.map((t) => <li key={t.id}><div><b>{t.name}</b><span>{t.members.map((m) => m.fullName).join(', ')}</span></div>{(has('organizer', 'instructor', 'assistant_instructor')) && <Link className="btn" to={`/kamp/${id}/takim/${t.id}`}>Aç</Link>}</li>)}</ul></section>}
      {j.catering.length > 0 && <section><h2>Yemek ve ikram</h2><ul className="lines">{j.catering.map((c) => <li key={c.servedAt + c.title}><div><b>{c.title}</b>{c.notes && <span>{c.notes}</span>}</div><span>{formatDateTime(c.servedAt)}</span></li>)}</ul></section>}
      {j.rules && <section><h2>Kurallar</h2><p className="pre">{j.rules}</p></section>}
      {has('participant') && <section><h2>Etkinlikten ayrılma</h2><p>Ayrılırsan takım alanına ve etkinlik sayfalarına erişimin hemen kapanır.</p><button className="btn" onClick={() => setLeaving(true)}>Etkinlikten ayrıl</button></section>}
      {leaving && <Confirm title="Etkinlikten ayrıl" action="Ayrıl" danger needsReason onClose={() => setLeaving(false)} onConfirm={async (reason) => { await api('POST', `/events/${id}/leave`, { reason }); toast('Etkinlikten ayrıldın'); await reloadMe(); location.assign('/panel'); }}><p>Bu işlemi yalnızca organizatör geri alabilir. Gerekçeni organizatörler görür.</p></Confirm>}
    </>
  );
}

export function CreativeTab({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['my-creative', id], queryFn: () => get<MyCreative>(`/events/${id}/my-creative`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <CreativeForm id={id} c={q.data} />;
}
function CreativeForm({ id, c }: { id: string; c: MyCreative }) {
  const f = useForm({ values: c.values }, creativeSchema, async (d) => { await api('PUT', `/events/${id}/my-creative`, d); toast('Girdilerin kaydedildi'); });
  const set = (key: string, i: number, v: string) => f.setValues((s) => ({ values: { ...s.values, [key]: s.values[key].map((x, k) => (k === i ? v : x)) } }));
  const empty = Object.values(f.values.values).flat().filter((v) => !v).length;
  if (!c.settings.inputs.length) return <Empty title="Bu etkinlikte yaratıcı girdi istenmiyor" />;
  return (
    <form className="narrow-form" onSubmit={f.submit} noValidate><fieldset disabled={!c.editable}>
      <p>Bu girdiler oyun fikrinize ilham olacak. Takımın kurulana kadar yalnızca sen görürsün, sonra takım arkadaşların da görür.{c.settings.deadline && ` Son tarih: ${formatDateTime(c.settings.deadline)}.`}</p>
      {c.closedReason && <p className="banner">{c.closedReason}</p>}
      {c.settings.inputs.map((x) => f.values.values[x.key].map((v, i) => {
        const p = { label: x.count > 1 ? `${i + 1}. ${x.label.toLocaleLowerCase('tr')}` : x.label, error: f.errors[`values.${x.key}.${i}`] };
        return x.type === 'color' ? <div key={x.key + i} className="color-field"><Field {...p} placeholder="#1a7f5a" value={v} onChange={(e) => set(x.key, i, e.target.value)} /><input type="color" aria-label={`${p.label} seçici`} value={/^#[0-9a-f]{6}$/i.test(v) ? v : '#888888'} onChange={(e) => set(x.key, i, e.target.value)} /></div>
          : x.type === 'word' ? <Field key={x.key + i} {...p} maxLength={40} value={v} onChange={(e) => set(x.key, i, e.target.value)} /> : <TextArea key={x.key + i} {...p} rows={2} maxLength={300} value={v} onChange={(e) => set(x.key, i, e.target.value)} />;
      }))}
      <FormError>{f.failure}</FormError>{c.editable && <><p>{empty ? `${empty} girdi eksik. Şimdi kaydedip sonra tamamlayabilirsin.` : 'Bütün girdiler dolu.'}</p><button className="btn btn-main" disabled={f.busy}>Girdileri kaydet</button></>}
    </fieldset></form>
  );
}

export function SupportTab({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['support', id], queryFn: () => get<Support[]>(`/events/${id}/support`), refetchInterval: 30_000 });
  const [solving, setSolving] = useState('');
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (!q.data.length) return <Empty title="Destek talebi yok"><p>Takımlar yardım istediğinde burada görünür.</p></Empty>;
  const take = async (s: Support) => { await api('PATCH', `/events/${id}/support/${s.id}`, { status: 'in_progress' }); await q.refetch(); };
  return <>{q.data.map((s) => <article key={s.id} className="panel"><div className="row row-between"><b>{s.team}: {s.subject}</b><span>{SUPPORT_STATUS[s.status]}{s.assignee && `, ${s.assignee}`}</span></div><p className="pre">{s.body}</p><small>{s.author}, {formatDateTime(s.createdAt)}</small>{s.resolution && <div className="reply"><p className="pre">{s.resolution}</p></div>}
    {s.status !== 'resolved' && (solving === s.id ? <SolveForm url={`/events/${id}/support/${s.id}`} onDone={() => { setSolving(''); void q.refetch(); }} /> : <div className="row">{s.status === 'open' && <button className="btn" onClick={() => take(s)}>Talebi üstlen</button>}<button className="btn" onClick={() => setSolving(s.id)}>Çözüldü olarak kapat</button></div>)}</article>)}</>;
}
function SolveForm({ url, onDone }: { url: string; onDone: () => void }) {
  const f = useForm({ status: 'resolved', resolution: '' }, supportUpdateSchema, async (d) => { await api('PATCH', url, d); toast('Talep kapatıldı'); onDone(); });
  return <form onSubmit={f.submit} noValidate><TextArea label="Çözüm" hint="Takım bu açıklamayı görür." rows={2} {...f.field('resolution')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Talebi kapat</button></form>;
}
