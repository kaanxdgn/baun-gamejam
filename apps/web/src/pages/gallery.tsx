import { type MediaDetail, type MediaList, mediaReportSchema, mediaSchema, type MediaPost, MEDIA_VIDEO_BYTES, type TagOptions, commentSchema, type PublicEvent } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, errorText, get, queryClient, upload, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, Pager, toast, useReturnFocus } from '../ui/parts';
import { BlokSahne, BlokZemin } from '../ui/sahne';
import { themeVars } from './home';

export const Tile = ({ post: p, onOpen }: { post: MediaPost; onOpen: () => void }) => (
  <button className="tile" onClick={onOpen} aria-label={`${p.caption || 'Açıklamasız paylaşım'}, ${p.author}`}>
    {p.thumbUrl ? <img src={p.thumbUrl} alt="" loading="lazy" width={p.width ?? 640} height={p.height ?? 480} /> : <video src={`${p.url}#t=0.1`} preload="metadata" muted playsInline />}
    <span>{p.caption}</span><small>{p.author}{p.type === 'video' && ', video'}{p.likes > 0 && `, ${p.likes} beğeni`}</small>
  </button>
);
const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['media'] }), queryClient.invalidateQueries({ queryKey: ['media-post'] })]);

export function Gallery() {
  const { slug } = useParams();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const keys = ['page', 'album', 'type', 'from', 'to', 'team'];
  const qs = new URLSearchParams([...params].filter(([k, v]) => keys.includes(k) && v)).toString();
  const event = useQuery({ queryKey: ['public-event', slug], queryFn: () => get<PublicEvent>(`/public/events/${encodeURIComponent(slug!)}`) });
  const q = useQuery({ queryKey: ['media', slug, qs], queryFn: () => get<MediaList>(`/public/events/${encodeURIComponent(slug!)}/media?${qs}`), placeholderData: (p) => p });
  const set = (v: Record<string, string>) => setParams((p) => { const n = new URLSearchParams(p); if (!('page' in v)) n.delete('page'); for (const [k, x] of Object.entries(v)) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true });
  if (event.isPending || q.isPending) return <Loading />;
  if (event.error || q.error) return <Failure error={event.error ?? q.error} retry={() => { void event.refetch(); void q.refetch(); }} />;
  const d = q.data, open = params.get('paylasim');
  return (
    <article className="event" style={themeVars(event.data)}><BlokZemin /><BlokSahne bolum="galeri" /><div className="event-body">
      <p><Link to={`/etkinlik/${slug}`}>{event.data.name} {event.data.year}</Link></p>
      <div className="row row-between"><h1>Galeri</h1><div className="row">{d.canUpload && !adding && <button className="btn btn-main" onClick={() => setAdding(true)}>Fotoğraf veya video paylaş</button>}<Link className="btn" to={`/etkinlik/${slug}/duvar`}>Canlı duvar</Link></div></div>
      {adding && <ShareForm d={d} onDone={() => { setAdding(false); void refresh(); }} onClose={() => setAdding(false)} />}
      <div className="filters filters-media"><Select label="Albüm" value={params.get('album') ?? ''} onChange={(e) => set({ album: e.target.value })}><option value="">Hepsi</option>{d.albums.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.count})</option>)}</Select><Select label="Tür" value={params.get('type') ?? ''} onChange={(e) => set({ type: e.target.value })}><option value="">Hepsi</option><option value="image">Fotoğraf</option><option value="video">Video</option></Select><Field label="Başlangıç" type="date" value={params.get('from') ?? ''} onChange={(e) => set({ from: e.target.value })} /><Field label="Bitiş" type="date" value={params.get('to') ?? ''} onChange={(e) => set({ to: e.target.value })} /></div>
      {!d.items.length ? <Empty title={qs ? 'Bu süzgece uyan paylaşım yok' : 'Henüz paylaşım yok'}>{d.canUpload && !qs && <p>İlk fotoğrafı sen paylaşabilirsin.</p>}</Empty> : <div className="tiles">{d.items.map((p) => <Tile key={p.id} post={p} onOpen={() => set({ page: String(d.page), paylasim: p.id })} />)}</div>}
      {d.total > d.pageSize && <Pager {...d} onPage={(p) => set({ page: String(p) })} />}
    </div>{open && <PostView id={open} list={d} onClose={() => set({ page: String(d.page), paylasim: '' })} />}</article>
  );
}

function Tags({ eventId, users, teams, onChange, error }: { eventId: string; users: string[]; teams: string[]; onChange: (v: { users: string[]; teams: string[] }) => void; error?: string }) {
  const q = useQuery({ queryKey: ['tag-options', eventId], queryFn: () => get<TagOptions>(`/events/${eventId}/media-tags`) });
  if (!q.data) return null;
  const { people, teams: all } = q.data, value = [...teams.map((id) => ({ id, name: all.find((t) => t.id === id)?.name ?? '', team: true })), ...users.map((id) => ({ id, name: people.find((p) => p.id === id)?.name ?? '', team: false }))];
  return <div><Select label="Kişi veya takım etiketle" error={error} value="" onChange={(e) => { const [kind, id] = e.target.value.split(':'); if (id) onChange(kind === 't' ? { users, teams: [...teams, id] } : { users: [...users, id], teams }); }}><option value="">Seç</option><optgroup label="Takımlar">{all.filter((t) => !teams.includes(t.id)).map((t) => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}</optgroup><optgroup label="Kişiler">{people.filter((p) => !users.includes(p.id)).map((p) => <option key={p.id} value={`u:${p.id}`}>{p.name}</option>)}</optgroup></Select>
    {value.length > 0 && <p className="chips">{value.map((v) => <button type="button" key={v.id} className="btn" aria-label={`${v.name} etiketini çıkar`} onClick={() => onChange({ users: users.filter((x) => x !== v.id), teams: teams.filter((x) => x !== v.id) })}>{v.name} ×</button>)}</p>}</div>;
}
interface MediaValues { [k: string]: unknown; caption: string; albumId: string; isPublic: boolean; users: string[]; teams: string[] }
function MediaFields({ f, d, eventId }: { f: ReturnType<typeof useForm<MediaValues>>; d: Pick<MediaList, 'albums' | 'canPublish'>; eventId: string }) {
  return <><TextArea label="Açıklama" rows={2} maxLength={500} {...f.field('caption')} />{d.albums.length > 0 && <Select label="Albüm" {...f.field('albumId')}><option value="">Albümsüz</option>{d.albums.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}
    <Tags eventId={eventId} users={f.values.users} teams={f.values.teams} error={f.errors.users} onChange={(v) => f.setValues((s) => ({ ...s, ...v }))} />
    {(d.canPublish || f.values.isPublic) && <Check label="Herkese açık" hint="Kapalıysa yalnızca etkinliğin üyeleri görür. Fotoğraftaki kişilerin izni olmadan herkese açma." error={f.errors.isPublic} checked={f.values.isPublic} onChange={(e) => f.setValues((s) => ({ ...s, isPublic: e.target.checked }))} />}<FormError>{f.failure}</FormError></>;
}
function ShareForm({ d, onDone, onClose }: { d: MediaList; onDone: () => void; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const f = useForm<MediaValues>({ caption: '', albumId: '', isPublic: false, users: [], teams: [] }, mediaSchema, async (v) => {
    const bad = !file ? 'Bir fotoğraf veya video seç' : file.size > MEDIA_VIDEO_BYTES ? 'Dosya en fazla 50 MB olabilir' : '';
    if (bad) { f.setErrors({ file: bad }); throw new Error(bad); }
    const form = new FormData();
    form.append('data', JSON.stringify(v)); form.append('file', file!);
    setPercent(0);
    try { await upload(`/events/${d.eventId}/media`, form, setPercent); } finally { setPercent(null); }
    toast('Paylaşıldı'); onDone();
  });
  return <form className="panel panel-event" onSubmit={f.submit} noValidate><h2>Yeni paylaşım</h2><Field label="Fotoğraf veya video" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" hint="Fotoğraf en fazla 15 MB, MP4 video en fazla 50 MB. Konum bilgisi silinir." error={f.errors.file} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><MediaFields f={f} d={d} eventId={d.eventId} />
    {percent !== null && <div className="progress"><progress max={100} value={percent} aria-label="Yükleme ilerlemesi" /><span>{percent < 100 ? `%${percent}` : 'Hazırlanıyor'}</span></div>}<div className="row"><button className="btn btn-main" disabled={f.busy}>Paylaş</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}

function PostView({ id, list, onClose }: { id: string; list: MediaList; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['media-post', id], queryFn: () => get<MediaDetail>(`/public/media/${id}`) });
  const [mode, setMode] = useState<'view' | 'edit' | 'report' | 'delete'>('view');
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  useReturnFocus();
  const p = q.data, base = p && `/events/${p.eventId}/media/${p.id}`;
  const run = async (fn: () => Promise<unknown>, text?: string) => { try { await fn(); await refresh(); if (text) toast(text); } catch (e) { toast(errorText(e), true); } };
  return (
    <dialog ref={ref} className="post" onClose={onClose} aria-label="Paylaşım">
      <div className="row row-end"><button className="btn" onClick={onClose}>Kapat</button></div>
      {q.isPending ? <Loading /> : q.error || !p ? <Failure error={q.error} /> : <>
        {p.type === 'video' ? <video src={p.url} controls playsInline /> : <img src={p.url} alt={p.caption || 'Açıklamasız fotoğraf'} width={p.width ?? undefined} height={p.height ?? undefined} />}
        <p className="pre">{p.caption}</p><p><small>{p.author}, {formatDateTime(p.createdAt)}. {p.isPublic ? 'Herkese açık' : 'Yalnızca etkinlik üyeleri görür'}{p.album && `. Albüm: ${p.album}`}</small></p>
        {(p.teams.length > 0 || p.people.length > 0) && <p>Etiketler: {[...p.teams, ...p.people].map((x) => x.name).join(', ')}</p>}
        {mode === 'edit' ? <EditForm p={p} list={list} onDone={() => { setMode('view'); void refresh(); }} /> : mode === 'report' ? <ReportForm id={p.id} onDone={() => setMode('view')} /> : <div className="row">
          {p.isMember && !p.locked ? <button className="btn" aria-pressed={p.liked} onClick={() => run(() => api(p.liked ? 'DELETE' : 'PUT', `${base}/like`))}>{p.liked ? 'Beğendin' : 'Beğen'} ({p.likes})</button> : <span>{p.likes} beğeni</span>}
          {p.canEdit && !p.locked && <button className="btn" onClick={() => setMode('edit')}>Düzenle</button>}{p.canEdit && <button className="btn" onClick={() => setMode('delete')}>Sil</button>}{p.taggedMe && <button className="btn" onClick={() => run(() => api('DELETE', `${base}/my-tag`), 'Etiketin kaldırıldı')}>Etiketimi kaldır</button>}{me && !p.canEdit && <button className="btn" onClick={() => setMode('report')}>Bildir</button>}</div>}
        {p.isMember && <section><h2>Yorumlar ({p.commentList.length})</h2><ul className="lines">{p.commentList.map((c) => <li key={c.id}><div><b>{c.author}</b><span>{c.body}</span></div>{c.canDelete && <button className="btn" aria-label={`${c.author} yorumunu sil`} onClick={() => run(() => api('DELETE', `/events/${p.eventId}/media-comments/${c.id}`), 'Yorum silindi')}>Sil</button>}</li>)}</ul>{!p.locked && <CommentForm url={`${base}/comments`} />}</section>}
        {mode === 'delete' && <Confirm title="Paylaşımı sil" action="Sil" danger onClose={() => setMode('view')} onConfirm={async () => { await api('DELETE', base!); toast('Paylaşım silindi'); onClose(); await refresh(); }}><p>Dosya kalıcı olarak silinir, geri alınamaz.</p></Confirm>}
      </>}
    </dialog>
  );
}
function EditForm({ p, list, onDone }: { p: MediaDetail; list: MediaList; onDone: () => void }) {
  const f = useForm<MediaValues>({ caption: p.caption, albumId: p.albumId ?? '', isPublic: p.isPublic, users: p.people.map((x) => x.id), teams: p.teams.map((x) => x.id) }, mediaSchema, async (v) => { await api('PUT', `/events/${p.eventId}/media/${p.id}`, v); toast('Paylaşım güncellendi'); onDone(); });
  return <form onSubmit={f.submit} noValidate><MediaFields f={f} d={list} eventId={p.eventId} /><button className="btn btn-main" disabled={f.busy}>Değişikliği kaydet</button></form>;
}
function ReportForm({ id, onDone }: { id: string; onDone: () => void }) {
  const f = useForm({ reason: '' }, mediaReportSchema, async (v) => { await api('POST', `/media/${id}/report`, v); toast('Bildirimin organizatörlere iletildi'); onDone(); });
  return <form onSubmit={f.submit} noValidate><Field label="Sorun ne?" {...f.field('reason')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Bildir</button></form>;
}
function CommentForm({ url }: { url: string }) {
  const f = useForm({ body: '' }, commentSchema, async (v) => { await api('POST', url, v); f.setValues({ body: '' }); await refresh(); });
  return <form className="inline-form" onSubmit={f.submit} noValidate><Field label="Yorum yaz" maxLength={1000} {...f.field('body')} /><button className="btn" disabled={f.busy}>Gönder</button></form>;
}

/** Salondaki büyük ekran için: fotoğraflar sırayla döner, yeni paylaşım gelince öne alınır. */
export function Wall() {
  const { slug } = useParams();
  const event = useQuery({ queryKey: ['public-event', slug], queryFn: () => get<PublicEvent>(`/public/events/${encodeURIComponent(slug!)}`) });
  const q = useQuery({ queryKey: ['wall', slug], queryFn: () => get<MediaList>(`/public/events/${encodeURIComponent(slug!)}/media`), refetchInterval: 8000 });
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const first = useRef<string>(undefined);
  const items = q.data?.items ?? [];
  useEffect(() => { if (items[0] && first.current && items[0].id !== first.current) setAt(0); first.current = items[0]?.id; }, [items[0]?.id]);
  useEffect(() => { if (paused || items.length < 2) return; const t = setInterval(() => setAt((n) => n + 1), 7000); return () => clearInterval(t); }, [paused, items.length]);
  if (event.isPending || q.isPending) return <Loading />;
  if (event.error || (q.error && !q.data)) return <Failure error={event.error ?? q.error} retry={q.refetch} />;
  const p = items[at % Math.max(1, items.length)];
  return (
    <div className="wall" style={themeVars(event.data)}>
      <header><b>{event.data.name} {event.data.year}</b><div className="row"><button className="btn" onClick={() => setPaused(!paused)}>{paused ? 'Devam ettir' : 'Duraklat'}</button><button className="btn" onClick={() => document.documentElement.requestFullscreen?.().catch(() => toast('Tam ekran açılamadı', true))}>Tam ekran</button><Link className="btn" to={`/etkinlik/${slug}/galeri`}>Galeri</Link></div></header>
      {!p ? <Empty title="Henüz paylaşım yok"><p>Yeni fotoğraflar burada kendiliğinden görünür.</p></Empty> : <figure>{p.type === 'video' ? <video key={p.id} src={p.url} autoPlay={!paused} muted loop playsInline /> : <img key={p.id} src={p.url} alt={p.caption || 'Açıklamasız fotoğraf'} />}<figcaption><strong>{p.caption}</strong><span>{p.author}{p.teams.length > 0 && `, ${p.teams.map((t) => t.name).join(', ')}`}</span></figcaption></figure>}
    </div>
  );
}
