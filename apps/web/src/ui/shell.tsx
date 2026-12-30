import { useQuery } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api, get, queryClient, useMe } from '../lib/api';
import { Failure, Loading, toast, Toasts } from './parts';
import { BlokSahne, BlokZemin, bolumOf } from './sahne';

type Mode = 'light' | 'dark';
const movesOff = () => { try { return localStorage.getItem('hareket') === 'dur'; } catch { return false; } };
const stored = (): Mode | null => { try { return localStorage.getItem('tema') as Mode | null; } catch { return null; } };
export const initialMode = (): Mode => stored() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

export function Shell() {
  const { data: me } = useMe();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [open, setOpen] = useState(false), [still, setStill] = useState(movesOff);
  useEffect(() => { document.documentElement.dataset.hareket = still ? 'dur' : 'var'; try { localStorage.setItem('hareket', still ? 'dur' : 'var'); } catch { /* bu oturumda geçerli kalır */ } }, [still]);
  const { pathname, search } = useLocation(), bolum = bolumOf(pathname, search);
  const navigate = useNavigate();
  useEffect(() => { document.documentElement.dataset.theme = mode; }, [mode]);
  const main = useRef<HTMLElement>(null), before = useRef(pathname);
  // Sayfa değişince tıklanan bağlantı ekrandan kalkar; klavye ve ekran okuyucu yeni içerikten devam eder.
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); if (before.current !== pathname) main.current?.focus({ preventScroll: true }); before.current = pathname; }, [pathname]);
  // Tarayıcı sekmesinin adı sayfanın başlığını izler; içerik sonradan geldiği için başlık beklenir.
  useEffect(() => {
    const name = () => { const h = pathname === '/' ? '' : main.current?.querySelector('h1')?.textContent; document.title = h ? `${h} | BAÜN Game Jam` : 'BAÜN Game Jam'; }, seen = new MutationObserver(name);
    name(); seen.observe(main.current!, { childList: true, characterData: true, subtree: true }); return () => seen.disconnect();
  }, [pathname]);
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
      <main id="icerik" ref={main} tabIndex={-1} className={bolum ? `bolum bolum-${bolum}` : undefined}>{bolum && <><BlokZemin /><BlokSahne bolum={bolum} /></>}<Suspense fallback={<Loading />}><Outlet /></Suspense></main>
      <footer className="foot">Balıkesir Üniversitesi Bilgisayar Mühendisliği dönem projesi. Kişiler ve etkinlikler örnek veridir. <Link to="/belge">Belge doğrula</Link> <Link to="/gizlilik">Gizlilik</Link> {pathname !== '/' && <button className="link hareket" onClick={() => setStill(!still)}>{still ? 'Arka planı hareket ettir' : 'Arka planı durdur'}</button>}</footer>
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
