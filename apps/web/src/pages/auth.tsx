import { changePasswordSchema, forgotSchema, loginSchema, password, registerSchema } from '@gj/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { api, reloadMe, useMe } from '../lib/api';
import { Field, FormError, useForm } from '../ui/form';
import { toast } from '../ui/parts';

const Card = ({ title, children }: { title: string; children: ReactNode }) => <section className="narrow"><h1>{title}</h1>{children}</section>;
const Submit = ({ busy, children }: { busy: boolean; children: string }) => <button className="btn btn-main" disabled={busy}>{busy ? 'Bekle' : children}</button>;

export function Login() {
  const { data: me } = useMe();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/panel';
  const f = useForm({ email: '', password: '' }, loginSchema, async (d) => { await api('POST', '/auth/login', d); await reloadMe(); });
  if (me) return <Navigate to={from} replace />;
  return (
    <Card title="Giriş yap"><form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError>
      <Field label="E-posta" type="email" autoComplete="username" {...f.field('email')} /><Field label="Şifre" type="password" autoComplete="current-password" {...f.field('password')} />
      <Submit busy={f.busy}>Giriş yap</Submit></form>
      <p><Link to="/sifremi-unuttum">Şifremi unuttum</Link></p><p>Hesabın yok mu? <Link to="/kayit">Hesap aç</Link></p></Card>
  );
}
const CheckMail = ({ email }: { email: string }) => <Card title="E-postanı kontrol et"><p><b>{email}</b> adresine bir bağlantı gönderdik. Birkaç dakika içinde gelmezse gereksiz klasörüne bak.</p><p>Adresi yanlış yazdıysan sayfayı yenileyip tekrar dene.</p></Card>;

export function Register() {
  const [sent, setSent] = useState('');
  const f = useForm({ fullName: '', email: '' }, registerSchema, async (d: { email: string }) => { await api('POST', '/auth/register', d); setSent(d.email); });
  if (sent) return <CheckMail email={sent} />;
  return <Card title="Hesap aç"><p>Yalnızca Balıkesir Üniversitesi öğrencileri hesap açabilir. Şifreni, e-postana gelen bağlantıdan belirlersin.</p><form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError>
    <Field label="Ad soyad" autoComplete="name" {...f.field('fullName')} /><Field label="Üniversite e-postası" type="email" autoComplete="email" {...f.field('email')} /><Submit busy={f.busy}>Bağlantı gönder</Submit></form></Card>;
}
export function Forgot() {
  const [sent, setSent] = useState('');
  const f = useForm({ email: '' }, forgotSchema, async (d: { email: string }) => { await api('POST', '/auth/forgot-password', d); setSent(d.email); });
  if (sent) return <Card title="E-postanı kontrol et"><p><b>{sent}</b> adresine ait bir hesap varsa şifre yenileme bağlantısı gönderdik. Bağlantı 1 saat geçerli.</p></Card>;
  return <Card title="Şifreni yenile"><form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError><Field label="E-posta" type="email" autoComplete="username" {...f.field('email')} /><Submit busy={f.busy}>Bağlantı gönder</Submit></form></Card>;
}

const newPasswordSchema = z.object({ password, repeat: z.string() }).refine((v) => v.password === v.repeat, { path: ['repeat'], message: 'Şifreler aynı değil' });
function TokenForm({ title, action }: { title: string; action: string }) {
  const navigate = useNavigate();
  // Okuma ve adresten silme ayrıdır: React ilk çizimi atıp yeniden başlarsa anahtar kaybolmaz.
  const [token] = useState(() => location.hash.slice(1));
  useEffect(() => { history.replaceState(history.state, '', location.pathname); }, []);
  const f = useForm({ password: '', repeat: '' }, newPasswordSchema, async (d: { password: string }) => { await api('POST', '/auth/complete-token', { token, password: d.password }); await reloadMe(); toast('Şifren kaydedildi'); navigate('/panel', { replace: true }); });
  if (!token) return <Card title="Bağlantı eksik"><p>E-postadaki bağlantıyı yeniden aç veya <Link to="/sifremi-unuttum">yeni bir bağlantı iste</Link>.</p></Card>;
  return <Card title={title}><form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError>
    <Field label="Yeni şifre" type="password" autoComplete="new-password" hint="En az 10 karakter. Birkaç kelimeden oluşan bir cümle iyi çalışır." {...f.field('password')} /><Field label="Yeni şifre, tekrar" type="password" autoComplete="new-password" {...f.field('repeat')} />
    <Submit busy={f.busy}>{action}</Submit></form><p><Link to="/sifremi-unuttum">Yeni bir bağlantı iste</Link></p></Card>;
}
export const Activate = () => <TokenForm title="Hesabını etkinleştir" action="Hesabı etkinleştir" />;
export const ResetPassword = () => <TokenForm title="Yeni şifre belirle" action="Şifreyi kaydet" />;

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const empty = { currentPassword: '', newPassword: '' };
  const f = useForm(empty, changePasswordSchema, async (d) => { await api('POST', '/auth/change-password', d); await reloadMe(); f.setValues(empty); toast('Şifren değişti, diğer cihazlardaki oturumlar kapandı'); onDone?.(); });
  return <form onSubmit={f.submit} noValidate><FormError>{f.failure}</FormError><Field label="Mevcut şifre" type="password" autoComplete="current-password" {...f.field('currentPassword')} /><Field label="Yeni şifre" type="password" autoComplete="new-password" hint="En az 10 karakter." {...f.field('newPassword')} /><Submit busy={f.busy}>Şifreyi değiştir</Submit></form>;
}
export function ChangePasswordPage() {
  const navigate = useNavigate();
  return <Card title="Önce şifreni değiştir"><p>Hesabın geçici bir şifreyle açıldı. Devam etmek için kendi şifreni belirle.</p><ChangePasswordForm onDone={() => navigate('/panel', { replace: true })} /></Card>;
}
