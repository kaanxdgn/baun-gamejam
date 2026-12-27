import { type Me, profileSchema, ROLE_LABELS, type SessionInfo } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { api, errorText, get, reloadMe, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Field, FormError, TextArea, useForm } from '../ui/form';
import { Failure, Loading, toast } from '../ui/parts';
import { ChangePasswordForm } from './auth';

export function Profile() { const { data: me } = useMe(); return me ? <Loaded me={me} /> : <Loading />; }
function Loaded({ me }: { me: Me }) {
  const f = useForm({ fullName: me.fullName, phone: me.phone ?? '', bio: me.bio ?? '', githubUrl: me.githubUrl ?? '', portfolioUrl: me.portfolioUrl ?? '' }, profileSchema, async (d) => { await api('PATCH', '/auth/profile', d); await reloadMe(); toast('Profilin kaydedildi'); });
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => get<SessionInfo[]>('/auth/sessions') });
  const close = async (id: string) => { try { await api('DELETE', `/auth/sessions/${id}`); await sessions.refetch(); toast('Oturum kapatıldı'); } catch (e) { toast(errorText(e), true); } };
  return (
    <div className="wrap split">
      <section><h1>Profilim</h1><form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError>
        <Field label="E-posta" value={me.email} disabled /><Field label="Ad soyad" autoComplete="name" {...f.field('fullName')} /><Field label="Telefon" type="tel" autoComplete="tel" {...f.field('phone')} />
        <TextArea label="Kısa tanıtım" {...f.field('bio')} /><Field label="GitHub adresi" type="url" placeholder="https://github.com/…" {...f.field('githubUrl')} /><Field label="Portfolyo adresi" type="url" {...f.field('portfolioUrl')} />
        <button className="btn btn-main" disabled={f.busy}>Profili kaydet</button></form></section>
      <div>
        <section><h2>Rollerim</h2>{me.roles.length ? <ul className="lines">{me.roles.map((r) => <li key={r.role + r.eventId}><b>{ROLE_LABELS[r.role]}</b><span>{r.eventName ?? 'Bütün sistem'}</span></li>)}</ul> : <p>Henüz bir etkinlikte görevin yok.</p>}</section>
        <section><h2>Şifre</h2><ChangePasswordForm onDone={() => sessions.refetch()} /></section>
        <section><h2>Açık oturumlar</h2>{sessions.error ? <Failure error={sessions.error} retry={sessions.refetch} /> : !sessions.data ? <Loading /> : <ul className="lines">{sessions.data.map((s) => <li key={s.id}><div><b>{device(s.userAgent)}</b><span>Son kullanım {formatDateTime(s.lastSeenAt)}</span></div>{s.current ? <span>Bu cihaz</span> : <button className="btn" onClick={() => close(s.id)}>Oturumu kapat</button>}</li>)}</ul>}</section>
      </div>
    </div>
  );
}
function device(ua: string | null) {
  if (!ua) return 'Bilinmeyen cihaz';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Tarayıcı';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${browser} ${os}`.trim();
}
