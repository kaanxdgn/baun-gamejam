import type { CheckInResult } from '@gj/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api, errorText } from '../lib/api';
import { Empty, Loading } from '../ui/parts';

export function CheckIn() {
  const [token] = useState(() => location.hash.slice(1));
  const [done, setDone] = useState<CheckInResult | null>(null);
  const [error, setError] = useState(token ? '' : 'Yoklama için eğitmenin ekranındaki QR kodu okut.');
  const sent = useRef(false);
  // Sayfa açıkken yeni kod okutulursa tarayıcı yalnızca # sonrasını değiştirir; yeni kodun gönderilmesi için sayfa yenilenir.
  useEffect(() => { const again = () => location.reload(); addEventListener('hashchange', again); return () => removeEventListener('hashchange', again); }, []);
  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true; // Geliştirme kipinde etki iki kez çalışır; ikinci istek "zaten alındı" hatası verirdi.
    history.replaceState(history.state, '', location.pathname);
    api<CheckInResult>('POST', '/attendance/check-in', { token }).then(setDone, (e) => setError(errorText(e)));
  }, [token]);
  if (error) return <Empty title="Yoklama alınamadı"><p role="alert">{error}</p><Link to="/panel">Panelime dön</Link></Empty>;
  if (!done) return <Loading />;
  return <Empty title={done.status === 'late' ? 'Yoklaman geç olarak alındı' : 'Yoklaman alındı'}><p>{done.training}, {done.session}</p><Link to="/panel">Panelime dön</Link></Empty>;
}
