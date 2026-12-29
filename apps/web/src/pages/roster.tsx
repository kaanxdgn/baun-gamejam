import { ATTENDANCE_STATUS, type AttendanceStatus, type Roster } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { toDataURL } from 'qrcode';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, errorText, get } from '../lib/api';
import { formatDateTime, formatTime } from '../lib/format';
import { Select } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';

type Person = Roster['people'][number];
export function RosterPage() {
  const { eventId, sessionId } = useParams();
  const base = `/events/${eventId}/sessions/${sessionId}`;
  const [showQr, setShowQr] = useState(false);
  const [change, setChange] = useState<{ p: Person; to: AttendanceStatus } | null>(null);
  const q = useQuery({ queryKey: ['roster', sessionId], queryFn: () => get<Roster>(base), refetchInterval: (x) => (x.state.data?.session.closed ? false : 5000) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const { session: s, people, changes } = q.data;
  const opened = Date.parse(s.startsAt) <= Date.now();
  const came = people.filter((p) => p.status === 'present' || p.status === 'late').length;
  async function pick(p: Person, to: AttendanceStatus) {
    if (p.status) return setChange({ p, to });
    try { await api('PUT', `${base}/records/${p.userId}`, { status: to }); await q.refetch(); } catch (e) { toast(errorText(e), true); await q.refetch(); }
  }
  return (
    <div className="wrap"><p><Link to={`/kamp/${eventId}/egitim/${s.trainingId}`}>{s.trainingTitle}</Link></p><h1>{s.label}</h1><p>{formatDateTime(s.startsAt)} – {formatTime(s.closesAt)}. {formatTime(s.lateAfter)} sonrası geç sayılır. {s.closed ? 'Yoklama kapandı.' : opened ? 'Yoklama açık.' : 'Henüz açılmadı.'}</p>
      {opened && !s.closed && (showQr ? <Qr base={base} onClose={() => setShowQr(false)} /> : <button className="btn btn-main" onClick={() => setShowQr(true)}>QR kodu göster</button>)}
      <h2>{came} / {people.length} kişi geldi</h2>
      <div className="table-wrap"><table><thead><tr><th>Katılımcı</th><th>Durum</th><th>Kayıt</th></tr></thead><tbody>{people.map((p) => <tr key={p.userId}><td><b>{p.fullName}</b>{p.note && <small>{p.note}</small>}</td><td><Select label={`${p.fullName} durumu`} disabled={!opened} value={p.status ?? ''} onChange={(e) => pick(p, e.target.value as AttendanceStatus)}><option value="" disabled>Kayıt yok</option>{Object.entries(ATTENDANCE_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td><td>{p.recordedAt && <>{p.source === 'qr' ? 'QR ile' : p.source === 'manual' ? 'Elle' : 'Kapanışta'}<small>{formatTime(p.recordedAt)}</small></>}</td></tr>)}</tbody></table></div>
      {changes.length > 0 && <><h2>Değişiklik geçmişi</h2><ul className="lines">{changes.map((c, i) => <li key={i}><div><b>{c.fullName}: {ATTENDANCE_STATUS[c.from]} yerine {ATTENDANCE_STATUS[c.to].toLocaleLowerCase('tr')}</b><span>{c.reason}</span></div><span>{c.by}, {formatDateTime(c.at)}</span></li>)}</ul></>}
      {change && <Confirm title="Yoklamayı değiştir" action="Değiştir" needsReason onClose={() => setChange(null)} onConfirm={async (reason) => { await api('PUT', `${base}/records/${change.p.userId}`, { status: change.to, reason }); await q.refetch(); toast('Yoklama değiştirildi'); }}><p>{change.p.fullName}: “{ATTENDANCE_STATUS[change.p.status!]}” yerine “{ATTENDANCE_STATUS[change.to]}”. Eski kayıt ve gerekçen geçmişte kalır.</p></Confirm>}
    </div>
  );
}

/** Kod süresi dolmadan üçte bir önce yenilenir. Kalan süreyi sunucu söyler, bilgisayarın saati yanlış olsa da ekrandaki kod geçerlidir. */
function Qr({ base, onClose }: { base: string; onClose: () => void }) {
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let stop = false, timer: ReturnType<typeof setTimeout>;
    async function next() {
      try {
        const { token, validMs } = await api<{ token: string; validMs: number }>('POST', `${base}/qr`);
        const url = await toDataURL(`${location.origin}/yoklama#${token}`, { width: 640, margin: 2, errorCorrectionLevel: 'M' });
        if (stop) return;
        setImage(url); setError('');
        timer = setTimeout(next, Math.max(5000, validMs * 0.66));
      } catch (e) { if (!stop) { setError(errorText(e)); setImage(''); timer = setTimeout(next, 5000); } } // Kısa bir bağlantı kopması yenilemeyi durdurmaz.
    }
    void next();
    return () => { stop = true; clearTimeout(timer); };
  }, [base]);
  return <div className="qr">{error ? <p role="alert">{error}</p> : image ? <><img src={image} alt="Yoklama QR kodu" /><p>Telefonunun kamerasıyla okut ve hesabınla giriş yap. Kod kendiliğinden yenilenir.</p></> : <Loading />}<button className="btn" onClick={onClose}>QR kodu gizle</button></div>;
}
