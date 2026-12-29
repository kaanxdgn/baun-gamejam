import { useQuery } from '@tanstack/react-query';
import { Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, get, queryClient, useMe } from '../lib/api';
import { Failure, Loading, toast, Toasts } from './parts';

type Mode = 'light' | 'dark';
const stored = (): Mode | null => { try { return localStorage.getItem('tema') as Mode | null; } catch { return null; } };
export const initialMode = (): Mode => stored() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

export function Shell() {
  const { data: me } = useMe();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { document.documentElement.dataset.theme = mode; }, [mode]);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [pathname]);
  const toggle = () => { const next = mode === 'dark' ? 'light' : 'dark'; setMode(next); try { localStorage.setItem('tema', next); } catch { /* saklanamazsa bu oturumda geçerli kalır */ } };
  async function logout() {
    try { await api('POST', '/auth/logout'); } catch (e) { return toast((e as Error).message, true); }
    queryClient.clear(); queryClient.setQueryData(['me'], null); navigate('/');
  }
  return (
    <>
      <a className="skip" href="#icerik">İçeriğe geç</a>
      <header className={pathname === '/' ? `top top-over${open ? ' top-open' : ''}` : 'top'}>
        <Link to="/" className="brand"><img src="/icon.svg" alt="" width="28" height="28" />BAÜN Game Jam</Link>
        <button className="btn menu-btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>Menü</button>
        <nav id="menu" className={open ? 'menu open' : 'menu'} aria-label="Ana menü">
          <NavLink to="/" end>Etkinlikler</NavLink>
          <NavLink to="/arsiv">Arşiv</NavLink>
          {me && <><NavLink to="/panel">Panelim</NavLink><Bell /><NavLink to="/belgelerim">Belgelerim</NavLink></>}
          {me?.isSystemAdmin && <NavLink to="/yonetim">Yönetim</NavLink>}
          {me ? <><NavLink to="/profil">{me.fullName}</NavLink><button className="link" onClick={logout}>Çıkış yap</button></> : <><NavLink to="/giris">Giriş yap</NavLink><NavLink to="/kayit">Hesap aç</NavLink></>}
          <button className="link" onClick={toggle}>{mode === 'dark' ? 'Açık tema' : 'Koyu tema'}</button>
        </nav>
      </header>
      <main id="icerik" tabIndex={-1}><Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      <footer className="foot">Balıkesir Üniversitesi Bilgisayar Mühendisliği dönem projesi. Kişiler ve etkinlikler örnek veridir. <Link to="/belge">Belge doğrula</Link> <Link to="/gizlilik">Gizlilik</Link></footer>
      <Toasts />
    </>
  );
}

function Bell() {
  const { data } = useQuery({ queryKey: ['unread'], queryFn: () => get<{ count: number }>('/notifications/unread'), refetchInterval: 45_000 });
  const n = data?.count ?? 0;
  return <NavLink to="/bildirimler">Bildirimler{n > 0 && <span className="count"><span className="sr">, okunmamış: </span>{n > 99 ? '99+' : n}</span>}</NavLink>;
}

/** Yalnızca gezinmeyi yönlendirir; asıl yetki kontrolü sunucudadır. */
export function RequireUser({ admin }: { admin?: boolean }) {
  const { data: me, isPending, error, refetch } = useMe();
  const loc = useLocation();
  if (isPending) return <Loading />;
  if (error) return <Failure error={error} retry={refetch} />;
  if (!me) return <Navigate to="/giris" replace state={{ from: loc.pathname + loc.search + loc.hash }} />;
  if (me.mustChangePassword && loc.pathname !== '/sifre-degistir') return <Navigate to="/sifre-degistir" replace />;
  if (admin && !me.isSystemAdmin) return <div className="state"><h1>Bu sayfayı yalnızca sistem yöneticisi açabilir</h1><Link to="/panel">Panelime dön</Link></div>;
  return <Outlet />;
}
