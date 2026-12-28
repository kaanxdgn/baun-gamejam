import { albumSchema, type Announcement, announcementSchema, EMAIL_FIELDS, type EventRole, type MailTemplate, mailTemplateSchema, type ManagedEvent, mediaSettingsSchema, type MediaList, type MediaReport, REMINDERS, remindersSchema, ROLE_LABELS, ROLES } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, errorText, get } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, TimeField, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, toast } from '../ui/parts';
import { Emails } from './emails';
import { Locked, saveSettings } from './event-jam';

type E = { e: ManagedEvent };
const roles = ROLES.filter((r) => r !== 'system_admin') as EventRole[];

export function AnnouncementsTab({ e }: E) {
  const q = useQuery({ queryKey: ['announcements', e.id], queryFn: () => get<Announcement[]>(`/events/${e.id}/announcements`), refetchInterval: 15_000 });
  const [editing, setEditing] = useState<Announcement | 'new' | null>(null);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const locked = e.status === 'archived';
  return <>{!locked && !editing && <button className="btn btn-main" onClick={() => setEditing('new')}>Duyuru yaz</button>}
    {editing && <AnnouncementForm key={editing === 'new' ? 'yeni' : editing.id} e={e} a={editing === 'new' ? null : editing} onDone={async () => { await q.refetch(); setEditing(null); }} />}
    {e.status === 'draft' && <p>Duyurular, etkinlik yayınlanınca dağıtılır.</p>}
    {!q.data.length ? <Empty title="Henüz duyuru yok" /> : q.data.map((a) => <article key={a.id} className="answer"><div className="row row-between"><h2>{a.title}</h2><span className={a.published ? 'tag tag-published' : 'tag'}>{a.published ? 'Yayında' : 'Planlandı'}</span></div><p className="pre">{a.body}</p><small>{formatDateTime(a.publishAt)}. {a.audience.length ? a.audience.map((r) => ROLE_LABELS[r]).join(', ') : 'Bildirim gönderilmez'}{a.isPublic && '. Etkinlik sayfasında görünür'}{a.sendEmail && '. E-posta da gider'}</small>{!locked && <div className="row">{!a.published && <button className="btn" onClick={() => setEditing(a)}>Düzenle</button>}<button className="btn" onClick={() => setRemoving(a)}>Sil</button></div>}</article>)}
    <Locked e={e}><Reminders e={e} /></Locked>
    {removing && <Confirm title="Duyuruyu sil" action="Sil" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', `/events/${e.id}/announcements/${removing.id}`); await q.refetch(); toast('Duyuru silindi'); }}><p>“{removing.title}” herkesin bildirimlerinden de kalkar. Gönderilmiş e-postalar geri alınamaz.</p></Confirm>}</>;
}
function AnnouncementForm({ e, a, onDone }: E & { a: Announcement | null; onDone: () => Promise<void> }) {
  const f = useForm({ title: a?.title ?? '', body: a?.body ?? '', audience: a?.audience ?? (['participant'] as EventRole[]), isPublic: a?.isPublic ?? false, sendEmail: a?.sendEmail ?? false, publishAt: a?.publishAt ?? (null as string | null) }, announcementSchema, async (d) => { await api(a ? 'PUT' : 'POST', `/events/${e.id}/announcements${a ? `/${a.id}` : ''}`, d); await onDone(); toast('Duyuru kaydedildi'); });
  const v = f.values;
  return <form className="panel" onSubmit={f.submit} noValidate><Field label="Başlık" {...f.field('title')} /><TextArea label="Metin" {...f.field('body')} />
    <fieldset><legend>Kimlere bildirim gitsin?</legend><div className="checks">{roles.map((r) => <Check key={r} label={ROLE_LABELS[r]} checked={v.audience.includes(r)} onChange={(x) => f.setValues((s) => ({ ...s, audience: x.target.checked ? [...s.audience, r] : s.audience.filter((k) => k !== r) }))} />)}</div>{f.errors.audience && <p className="note note-error">{f.errors.audience}</p>}</fieldset>
    <Check label="E-posta da gönder" checked={v.sendEmail} onChange={(x) => f.setValues((s) => ({ ...s, sendEmail: x.target.checked }))} /><Check label="Etkinlik sayfasında herkese göster" checked={v.isPublic} onChange={(x) => f.setValues((s) => ({ ...s, isPublic: x.target.checked }))} />
    <TimeField label="Yayın zamanı" hint="Boş bırakırsan hemen yayınlanır." value={v.publishAt} error={f.errors.publishAt} onChange={(publishAt) => f.setValues((s) => ({ ...s, publishAt }))} /><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Duyuruyu kaydet</button><button type="button" className="btn" onClick={onDone}>Vazgeç</button></div></form>;
}
function Reminders({ e }: E) {
  const keys = Object.keys(REMINDERS) as (keyof typeof REMINDERS)[];
  const f = useForm(Object.fromEntries(keys.map((k) => [k, String(e.settings.reminders[k])])) as Record<keyof typeof REMINDERS, string>, remindersSchema, (reminders: ManagedEvent['settings']['reminders']) => saveSettings(e, { reminders }, 'Hatırlatmalar kaydedildi'));
  return <form onSubmit={f.submit} noValidate><h2>Otomatik hatırlatmalar</h2><p>Kaç saat önce gönderileceğini yaz. 0 yazarsan o hatırlatma gönderilmez.</p><div className="grid">{keys.map((k) => <Field key={k} label={REMINDERS[k]} inputMode="numeric" {...f.field(k)} />)}</div><FormError>{f.failure}</FormError><button className="btn" disabled={f.busy}>Hatırlatmaları kaydet</button></form>;
}

export function EmailsTab({ e }: E) { return <><Emails base={`/events/${e.id}`} /><Locked e={e}><Templates base={`/events/${e.id}`} note="Değişiklik yalnızca bu etkinliğin e-postalarını etkiler." /></Locked></>; }
export function Templates({ base, note }: { base: string; note: string }) {
  const q = useQuery({ queryKey: ['templates', base], queryFn: () => get<MailTemplate[]>(`${base}/email-templates`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <section><h2>E-posta metinleri</h2><p>{note} Süslü parantezli alanlar gönderirken doldurulur.</p>{q.data.map((t) => <details key={t.key + t.subject + t.body} className="unit"><summary>{t.label}{t.isCustom && ' (değiştirildi)'}</summary><TemplateForm base={base} t={t} onDone={q.refetch} /></details>)}</section>;
}
function TemplateForm({ base, t, onDone }: { base: string; t: MailTemplate; onDone: () => Promise<unknown> }) {
  const f = useForm({ subject: t.subject, body: t.body }, mailTemplateSchema, async (d) => { await api('PUT', `${base}/email-templates/${t.key}`, d); await onDone(); toast('E-posta metni kaydedildi'); });
  return <form onSubmit={f.submit} noValidate><Field label="Konu" {...f.field('subject')} /><TextArea label="Metin" rows={8} {...f.field('body')} /><p>Kullanılabilen alanlar: {t.placeholders.map((p) => `{{${p}}} ${EMAIL_FIELDS[p] ?? ''}`.trim()).join(', ')}</p><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Metni kaydet</button>{t.isCustom && <button type="button" className="btn" onClick={async () => { try { await api('DELETE', `${base}/email-templates/${t.key}`); await onDone(); toast('Varsayılan metne dönüldü'); } catch (x) { toast(errorText(x), true); } }}>Varsayılana dön</button>}</div></form>;
}

export function MediaTab({ e }: E) {
  const q = useQuery({ queryKey: ['media-reports', e.id], queryFn: () => get<MediaReport[]>(`/events/${e.id}/media-reports`) });
  const list = useQuery({ queryKey: ['media', e.slug, 'yonetim'], queryFn: () => get<MediaList>(`/public/events/${e.slug}/media`) });
  const [hiding, setHiding] = useState<MediaReport | null>(null);
  const s = useForm({ uploads: e.settings.media.uploads, publicPosts: e.settings.media.publicPosts as string }, mediaSettingsSchema, (media: ManagedEvent['settings']['media']) => saveSettings(e, { media }, 'Paylaşım ayarları kaydedildi'));
  const a = useForm({ name: '' }, albumSchema, async (d) => { await api('POST', `/events/${e.id}/albums`, d); a.setValues({ name: '' }); await list.refetch(); toast('Albüm eklendi'); });
  if (q.isPending || list.isPending) return <Loading />;
  if (q.error || list.error) return <Failure error={q.error ?? list.error} retry={q.refetch} />;
  const act = async (r: MediaReport, action: string, reason = '') => { await api('POST', `/events/${e.id}/media/${r.postId}/moderate`, { action, reason }); await q.refetch(); await list.refetch(); };
  const quick = (r: MediaReport, action: string, text: string) => act(r, action).then(() => toast(text), (x) => toast(errorText(x), true));
  const drop = async (id: string) => { try { await api('DELETE', `/events/${e.id}/albums/${id}`); await list.refetch(); toast('Albüm silindi, fotoğrafları duruyor'); } catch (x) { toast(errorText(x), true); } };
  return <><p>{list.data.total} paylaşım var. <Link to={`/etkinlik/${e.slug}/galeri`}>Galeriyi aç</Link> <Link to={`/etkinlik/${e.slug}/duvar`}>Canlı duvarı aç</Link></p>
    <h2>Bildirilen ve gizlenen paylaşımlar</h2>{!q.data.length ? <p>İncelenecek paylaşım yok.</p> : <ul className="moderation">{q.data.map((r) => <li key={r.postId}>{r.post.thumbUrl ? <img src={r.post.thumbUrl} alt={r.post.caption} width={r.post.width ?? 320} height={r.post.height ?? 240} /> : <video src={r.post.url} controls />}<div><b>{r.post.caption || 'Açıklamasız'}</b><p>{r.post.author}, {formatDateTime(r.post.createdAt)}</p>{r.reports.map((x, i) => <p key={i}>“{x.reason}” ({x.reporter})</p>)}{r.post.hidden && <p>Gizli. Gerekçe: {r.moderationReason}</p>}
      <div className="row">{r.post.hidden ? <button className="btn" onClick={() => quick(r, 'restore', 'Paylaşım yeniden görünüyor')}>Yeniden göster</button> : <><button className="btn btn-danger" onClick={() => setHiding(r)}>Gizle</button><button className="btn" onClick={() => quick(r, 'dismiss', 'Bildirim kapatıldı')}>Sorun yok</button></>}</div></div></li>)}</ul>}
    <Locked e={e}><h2>Albümler</h2>{list.data.albums.length > 0 && <ul className="lines">{list.data.albums.map((x) => <li key={x.id}><div><b>{x.name}</b><span>{x.count} paylaşım</span></div><button className="btn" aria-label={`${x.name} albümünü sil`} onClick={() => drop(x.id)}>Sil</button></li>)}</ul>}<form className="inline-form" onSubmit={a.submit} noValidate><Field label="Yeni albüm" {...a.field('name')} /><button className="btn" disabled={a.busy}>Ekle</button></form>
      <form onSubmit={s.submit} noValidate><h2>Paylaşım ayarları</h2><Check label="Üyeler fotoğraf ve video paylaşabilsin" checked={s.values.uploads} onChange={(x) => s.setValues((v) => ({ ...v, uploads: x.target.checked }))} /><Select label="Herkese açık paylaşımı kim yapabilir?" {...s.field('publicPosts')}><option value="members">Etkinliğin bütün üyeleri</option><option value="organizers">Yalnızca organizatörler</option></Select><FormError>{s.failure}</FormError><button className="btn" disabled={s.busy}>Paylaşım ayarlarını kaydet</button></form></Locked>
    {hiding && <Confirm title="Paylaşımı gizle" action="Gizle" danger needsReason onClose={() => setHiding(null)} onConfirm={async (reason) => { await act(hiding, 'hide', reason); toast('Paylaşım gizlendi'); }}><p>Paylaşım galeriden ve canlı duvardan hemen kalkar. Sahibi gerekçeni bildirim olarak görür.</p></Confirm>}</>;
}
