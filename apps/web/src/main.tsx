import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@fontsource-variable/bitter';
import '@fontsource-variable/unbounded';
import '@fontsource-variable/handjet';
import './styles.css';
import './blok.css';
import './sahne.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ComponentType, lazy, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Link, RouterProvider } from 'react-router';
import { z } from 'zod';
import { queryClient } from './lib/api';
import { Home } from './pages/home';
import { initialMode, RequireUser, Shell } from './ui/shell';

// İçerik güvenlik politikası eval benzeri kod üretimine izin vermez.
z.config({ jitless: true });
document.documentElement.dataset.theme = initialMode();
/** Yönetim ekranları ziyaretçinin indirdiği pakete girmez. */
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => { const C: ComponentType = lazy(async () => ({ default: (await load())[name] as ComponentType })); return <C />; };
const auth = () => import('./pages/auth');
const admin = () => import('./pages/admin');
const events = () => import('./pages/events');

const gallery = () => import('./pages/gallery');
const certificates = () => import('./pages/certificates');

const router = createBrowserRouter([{
  element: <Shell />,
  errorElement: <div className="state"><h1>Bu sayfa açılamadı</h1><a href="/">Etkinliklere dön</a></div>,
  children: [
    { path: '/', element: <Home /> },
    { path: '/etkinlik/:slug', element: page(() => import('./pages/event-public'), 'EventPublic') },
    { path: '/etkinlik/:slug/oyun/:gameSlug', element: page(() => import('./pages/game'), 'GamePage') },
    { path: '/etkinlik/:slug/galeri', element: page(gallery, 'Gallery') }, { path: '/etkinlik/:slug/duvar', element: page(gallery, 'Wall') },
    { path: '/gizlilik', element: page(() => import('./pages/privacy'), 'Privacy') },
    { path: '/arsiv', element: page(() => import('./pages/archive'), 'Archive') }, { path: '/belge', element: page(certificates, 'VerifyCertificate') }, { path: '/belge/:serial', element: page(certificates, 'VerifyCertificate') },
    { path: '/giris', element: page(auth, 'Login') }, { path: '/kayit', element: page(auth, 'Register') }, { path: '/sifremi-unuttum', element: page(auth, 'Forgot') },
    { path: '/hesap-etkinlestir', element: page(auth, 'Activate') }, { path: '/sifre-yenile', element: page(auth, 'ResetPassword') },
    { element: <RequireUser />, children: [
      { path: '/etkinlik/:slug/basvuru', element: page(() => import('./pages/apply'), 'Apply') },
      { path: '/panel', element: page(events, 'MyEvents') }, { path: '/panel/etkinlik/:eventId', element: page(events, 'ManageEvent') },
      { path: '/kamp/:eventId', element: page(() => import('./pages/camp'), 'Camp') }, { path: '/kamp/:eventId/egitim/:trainingId', element: page(() => import('./pages/training'), 'Training') },
      { path: '/kamp/:eventId/takim/:teamId', element: page(() => import('./pages/team'), 'Team') }, { path: '/kamp/:eventId/juri/:gameId', element: page(() => import('./pages/jury'), 'JuryGamePage') },
      { path: '/kamp/:eventId/yoklama/:sessionId', element: page(() => import('./pages/roster'), 'RosterPage') }, { path: '/yoklama', element: page(() => import('./pages/check-in'), 'CheckIn') },
      { path: '/bildirimler', element: page(() => import('./pages/notices'), 'Notices') }, { path: '/belgelerim', element: page(certificates, 'MyCertificates') }, { path: '/yillar', element: page(() => import('./pages/event-reports'), 'YearsPage') },
      { path: '/profil', element: page(() => import('./pages/profile'), 'Profile') }, { path: '/sifre-degistir', element: page(auth, 'ChangePasswordPage') },
    ] },
    { element: <RequireUser admin />, children: [{ path: '/yonetim', element: page(admin, 'Admin') }] },
    { path: '*', element: <div className="state"><h1>Sayfa bulunamadı</h1><Link to="/">Etkinliklere dön</Link></div> },
  ],
}]);
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={queryClient}><RouterProvider router={router} /></QueryClientProvider></StrictMode>);
