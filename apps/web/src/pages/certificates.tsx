import { type Certificate, type CertificateCheck, CERTIFICATE_KINDS } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, get } from '../lib/api';
import { formatDate } from '../lib/format';
import { Field } from '../ui/form';
import { Empty, Failure, Loading } from '../ui/parts';

export function MyCertificates() {
  const q = useQuery({ queryKey: ['my-certificates'], queryFn: () => get<Certificate[]>('/my-certificates') });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <div className="wrap wrap-text"><h1>Belgelerim</h1>{!q.data.length ? <Empty title="Henüz belgen yok"><p>Bir etkinliği tamamladığında belgen burada görünür.</p></Empty> : <ul className="lines">{q.data.map((c) => <li key={c.id}><div><b>{c.title}</b><span>{c.eventName}, {formatDate(c.issuedAt)}</span><span>{c.body}</span><span>{c.serialNo}</span>{c.revokedAt && <span className="note-error">{formatDate(c.revokedAt)} tarihinde iptal edildi: {c.revokeReason}</span>}</div><div className="row">{!c.revokedAt && <a className="btn btn-main" href={`/api/my-certificates/${c.id}/pdf`}>PDF indir</a>}<Link className="btn" to={`/belge/${c.serialNo}`}>Doğrulama sayfası</Link></div></li>)}</ul>}</div>;
}

/** Belgedeki QR bu sayfayı açar. */
export function VerifyCertificate() {
  const { serial = '' } = useParams();
  const navigate = useNavigate();
  const [text, setText] = useState(serial);
  const q = useQuery({ queryKey: ['certificate', serial], queryFn: () => get<CertificateCheck>(`/public/certificates/${encodeURIComponent(serial)}`), enabled: !!serial, retry: false });
  const go = (e: FormEvent) => { e.preventDefault(); if (text.trim()) navigate(`/belge/${encodeURIComponent(text.trim().toUpperCase())}`); };
  const c = q.data;
  return <div className="narrow narrow-wide"><h1>Belge doğrulama</h1>
    {serial && (q.isPending ? <Loading /> : q.error ? (q.error instanceof ApiError && q.error.status === 404 ? <p role="status" className="banner banner-error">{q.error.message}</p> : <Failure error={q.error} retry={q.refetch} />) : c && <section role="status" className={c.valid ? 'verdict verdict-ok' : 'verdict verdict-bad'}><h2>{c.valid ? 'Bu belge geçerli' : 'Bu belge geçersiz, iptal edilmiş'}</h2><dl className="facts"><dt>Ad soyad</dt><dd>{c.holderName}</dd><dt>Belge</dt><dd>{CERTIFICATE_KINDS[c.kind]}</dd><dt>Etkinlik</dt><dd><Link to={`/etkinlik/${c.eventSlug}`}>{c.eventName}</Link></dd><dt>Düzenlenme</dt><dd>{formatDate(c.issuedAt)}</dd>{c.revokedAt && <><dt>İptal</dt><dd>{formatDate(c.revokedAt)}</dd></>}<dt>Numara</dt><dd>{c.serialNo}</dd></dl></section>)}
    <form className="inline-form" onSubmit={go}><Field label="Belge numarası" placeholder="BAUN-2026-…" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn">Doğrula</button></form></div>;
}
