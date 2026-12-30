import { MATERIAL_KINDS, type MaterialKind, materialSchema, messageSchema, ratingSchema, sessionSchema, STAFF_ROLES, type TrainingDetail } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, errorText, get } from '../lib/api';
import { formatDate, formatDateTime, formatTime, fromInput, toInput } from '../lib/format';
import { Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';
import { useEventRoles } from './camp';

const size = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
type Props = { t: TrainingDetail; base: string; reload: () => Promise<unknown> };

export function Training() {
  const { eventId, trainingId } = useParams();
  const { manages } = useEventRoles();
  const base = `/events/${eventId}/trainings/${trainingId}`;
  const q = useQuery({ queryKey: ['training', trainingId], queryFn: () => get<TrainingDetail>(base) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const t = q.data;
  const p = { t, base, reload: q.refetch };
  return (
    <div className="wrap"><p><Link to={`/kamp/${eventId}`}>Programa dön</Link></p><h1>{t.title}</h1>
      {t.cancelled && <p className="banner">Bu eğitim iptal edildi.</p>}
      <dl className="facts"><dt>Zaman</dt><dd>{formatDate(t.startsAt, { weekday: 'long', day: 'numeric', month: 'long' })}, {formatTime(t.startsAt)} – {formatTime(t.endsAt)}</dd><dt>Yer</dt><dd>{t.location}</dd>{t.staff.length > 0 && <><dt>Eğitmenler</dt><dd>{t.staff.map((s) => `${s.fullName} (${STAFF_ROLES[s.role].toLocaleLowerCase('tr')})`).join(', ')}</dd></>}</dl>
      {t.description && <p className="pre">{t.description}</p>}
      {t.canTeach && !t.cancelled && <Sessions {...p} eventId={eventId!} />}
      <Materials {...p} /><Questions {...p} manages={manages} />
      {t.canRate && <Rating key={t.myRating?.rating} {...p} />}
      {t.ratings && <section><h2>Değerlendirmeler</h2>{t.ratings.count ? <><p>{t.ratings.count} katılımcı, ortalama {String(t.ratings.average).replace('.', ',')} / 5. Yorumlar isimsiz gösterilir.</p><ul className="lines">{t.ratings.comments.map((c, i) => <li key={i}><span>{c.comment}</span><b>{c.rating} / 5</b></li>)}</ul></> : <p>Henüz değerlendirme yok.</p>}</section>}
    </div>
  );
}

function Sessions({ t, base, reload, eventId }: Props & { eventId: string }) {
  const [adding, setAdding] = useState(false);
  return <section><h2>Yoklama</h2>{t.sessions.length > 0 ? <ul className="lines">{t.sessions.map((s) => <li key={s.id}><div><Link to={`/kamp/${eventId}/yoklama/${s.id}`}><b>{s.label}</b></Link><span>{formatDateTime(s.startsAt)} – {formatTime(s.closesAt)}</span></div><span>{s.closed ? 'Kapandı' : Date.parse(s.startsAt) > Date.now() ? 'Açılacak' : 'Açık'}</span></li>)}</ul> : <p>Bu eğitim için yoklama açılmadı.</p>}
    {adding ? <SessionForm base={base} eventId={eventId} t={t} onClose={() => { setAdding(false); void reload(); }} /> : <button className="btn btn-main" onClick={() => setAdding(true)}>Yoklama oluştur</button>}</section>;
}
function SessionForm({ base, eventId, t, onClose }: { base: string; eventId: string; t: TrainingDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const [start] = useState(() => { const begins = Date.parse(t.startsAt); return begins - Date.now() > 3600_000 ? begins : Math.floor(Date.now() / 60_000) * 60_000; }); // Haftaya olan ders için yoklama yanlışlıkla bugün açılıp herkesi yok yazmasın.
  const plus = (m: number) => new Date(start + m * 60_000).toISOString();
  const f = useForm({ label: t.sessions.length ? `Oturum ${t.sessions.length + 1}` : 'Derse giriş', startsAt: plus(0) as string | null, lateAfter: plus(15) as string | null, closesAt: plus(30) as string | null }, sessionSchema, async (d) => { const { id } = await api<{ id: string }>('POST', `${base}/sessions`, d); navigate(`/kamp/${eventId}/yoklama/${id}`); });
  const time = (k: 'startsAt' | 'lateAfter' | 'closesAt', label: string) => <Field label={label} type="datetime-local" value={toInput(f.values[k])} error={f.errors[k]} onChange={(e) => f.setValues((v) => ({ ...v, [k]: fromInput(e.target.value) }))} />;
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Oturum adı" {...f.field('label')} />{time('startsAt', 'Açılış')}{time('lateAfter', 'Geç sayılma')}{time('closesAt', 'Kapanış')}</div><p>Kapanınca kaydı olmayan katılımcılar “katılmadı” yazılır.</p><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Yoklamayı oluştur</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}

function Materials({ t, base, reload }: Props) {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; title: string } | null>(null);
  return <section><h2>Materyaller</h2>{t.materials.length ? <ul className="lines">{t.materials.map((m) => <li key={m.id}><div><b>{m.title}</b><span>{MATERIAL_KINDS[m.kind]}, {m.author}, {formatDate(m.createdAt)}</span>{m.body && <p className="pre">{m.body}</p>}</div><div className="row">{m.fileName && <a className="btn" href={`/api${base}/materials/${m.id}/file`}>İndir ({size(m.sizeBytes!)})</a>}{m.url && <a className="btn" href={m.url} target="_blank" rel="noopener noreferrer">Bağlantıyı aç</a>}{t.canTeach && <button className="btn" onClick={() => setRemoving(m)}>Sil</button>}</div></li>)}</ul> : <p>Henüz materyal paylaşılmadı.</p>}
    {t.canTeach && (adding ? <MaterialForm base={base} onClose={() => { setAdding(false); void reload(); }} /> : <button className="btn" onClick={() => setAdding(true)}>Materyal ekle</button>)}
    {removing && <Confirm title="Materyali sil" action="Sil" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', `${base}/materials/${removing.id}`); await reload(); toast('Materyal silindi'); }}><p>“{removing.title}” katılımcılardan da kalkar ve geri getirilemez.</p></Confirm>}</section>;
}
const FILE_HINT: Partial<Record<MaterialKind, [string, string]>> = { slides: ['.pdf,.pptx', 'PDF veya PPTX, en fazla 25 MB'], pdf: ['.pdf', 'PDF, en fazla 25 MB'], source: ['.zip,.txt,.md,.cs,.py,.js,.ts,.cpp,.c,.h,.gd,.lua,.json', 'ZIP veya kaynak dosyası, en fazla 25 MB'], video: ['.mp4', 'MP4, en fazla 25 MB. Büyük videolar için bağlantı yaz.'] };
function MaterialForm({ base, onClose }: { base: string; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const f = useForm({ kind: 'note', title: '', body: '', url: '' }, materialSchema, async (d) => { const form = new FormData(); form.append('data', JSON.stringify(d)); if (file && FILE_HINT[f.values.kind as MaterialKind]) form.append('file', file); await api('POST', `${base}/materials`, form); toast('Materyal eklendi'); onClose(); });
  const kind = f.values.kind as MaterialKind;
  const hint = FILE_HINT[kind];
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Select label="Tür" {...f.field('kind')} onChange={(e) => { f.field('kind').onChange(e); setFile(null); }}>{Object.entries(MATERIAL_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Field label="Başlık" {...f.field('title')} /></div>
    {hint && <Field key={kind} label="Dosya" type="file" accept={hint[0]} hint={hint[1]} error={f.errors.file} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}{kind !== 'note' && <Field label={hint ? 'Bağlantı (dosya yerine)' : 'Bağlantı'} type="url" placeholder="https://" {...f.field('url')} />}<TextArea label={kind === 'note' ? 'Not' : 'Açıklama (isteğe bağlı)'} {...f.field('body')} />
    <FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>{f.busy ? 'Yükleniyor' : 'Materyali ekle'}</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}

function Questions({ t, base, reload, manages }: Props & { manages: boolean }) {
  const remove = async (id: string) => { try { await api('DELETE', `${base}/questions/${id}`); await reload(); toast('Soru silindi'); } catch (e) { toast(errorText(e), true); } };
  return <section><h2>Sorular</h2>{t.canAsk && <MessageForm label="Eğitmene sor" action="Soruyu gönder" send={(d) => api('POST', `${base}/questions`, d)} onDone={reload} />}{!t.questions.length && <p>Henüz soru yok.</p>}
    {t.questions.map((q) => <article key={q.id} className="panel"><b>{q.author}</b> <small>{formatDateTime(q.createdAt)}</small><p className="pre">{q.body}</p>{q.answers.map((a) => <div key={a.id} className="reply"><b>{a.author}</b> <small>{formatDateTime(a.createdAt)}</small><p className="pre">{a.body}</p></div>)}{t.canTeach && <MessageForm label="Yanıtın" action="Yanıtla" send={(d) => api('POST', `${base}/questions/${q.id}/answers`, d)} onDone={reload} />}{(q.mine || manages) && <button className="btn" onClick={() => remove(q.id)}>Soruyu sil</button>}</article>)}</section>;
}
function MessageForm({ label, action, send, onDone }: { label: string; action: string; send: (d: unknown) => Promise<unknown>; onDone: () => Promise<unknown> }) {
  const f = useForm({ body: '' }, messageSchema, async (d) => { await send(d); f.setValues({ body: '' }); await onDone(); });
  return <form onSubmit={f.submit} noValidate><TextArea label={label} rows={2} {...f.field('body')} /><FormError>{f.failure}</FormError><button className="btn" disabled={f.busy}>{action}</button></form>;
}
function Rating({ t, base, reload }: Props) {
  const f = useForm({ rating: String(t.myRating?.rating ?? ''), comment: t.myRating?.comment ?? '' }, ratingSchema, async (d) => { await api('PUT', `${base}/rating`, d); await reload(); toast('Değerlendirmen kaydedildi'); });
  return <section><h2>Eğitimi değerlendir</h2><form className="narrow-form" onSubmit={f.submit} noValidate><Select label="Puan" {...f.field('rating')}><option value="">Seç</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} / 5</option>)}</Select><TextArea label="Yorum (isteğe bağlı)" hint="Eğitmen adını görmez." rows={2} {...f.field('comment')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Değerlendirmeyi kaydet</button></form></section>;
}
