import { CATEGORIES, devlogSchema, GAME_MAX_BYTES, type GameInfo, gameSchema, submissionSchema, type Submission, SUPPORT_STATUS, supportSchema, type Task, TASK_STATUS, taskSchema, type TaskStatus, teamSchema, type TeamSpace } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, errorText, get, queryClient, upload } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';
import { Player } from '../ui/player';
import { Clock, useServerClock } from './jam';

type P = { t: TeamSpace; base: string; reload: () => Promise<unknown> };
const TABS = [['takim', 'Takım'], ['gorevler', 'Görevler'], ['gunluk', 'Devlog'], ['oyun', 'Oyun ve teslim'], ['destek', 'Destek']] as const;
const size = (b: number) => (b < 1_048_576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1_048_576).toFixed(1).replace('.', ',')} MB`);

export function Team() {
  const { eventId, teamId } = useParams();
  const base = `/events/${eventId}/teams/${teamId}`;
  const [params, setParams] = useSearchParams();
  const q = useQuery({ queryKey: ['team', teamId], queryFn: () => get<TeamSpace>(base), refetchInterval: (x) => (x.state.data?.submissions.some((s) => s.html5 === 'pending') ? 3000 : 30_000) });
  const now = useServerClock(q.data?.serverNow, q.dataUpdatedAt);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const t = q.data, tab = params.get('bolum') ?? 'takim';
  const p: P = { t, base, reload: q.refetch };
  return (
    <div className="wrap"><p><Link to={`/kamp/${eventId}?bolum=yarisma`}>Yarışmaya dön</Link></p>
      <div className="row row-between"><div className="row">{t.logoUrl && <img className="team-logo" src={t.logoUrl} alt="" />}<h1>{t.name}</h1></div>{t.open && t.deadline && <Clock label="Teslime kalan" until={t.deadline} now={now} />}</div>
      <nav className="tabs" aria-label="Takım bölümleri">{TABS.map(([k, l]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ bolum: k })}>{l}</button>)}</nav>
      {tab === 'gorevler' ? <Tasks {...p} /> : tab === 'gunluk' ? <Devlogs {...p} /> : tab === 'oyun' ? <Game {...p} /> : tab === 'destek' ? <SupportList {...p} /> : <Overview {...p} />}</div>
  );
}

function Overview({ t, base, reload }: P) {
  const [editing, setEditing] = useState(false);
  return <>
    {t.profile && <p className="pre">{t.profile}</p>}{t.repoUrl && <p><a href={t.repoUrl} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu deposu</a></p>}
    {(t.workspace || t.equipment.length > 0) && <p>{t.workspace && `Çalışma alanınız: ${t.workspace}. `}{t.equipment.length > 0 && `Size verilen ekipman: ${t.equipment.join(', ')}.`}</p>}
    <h2>Üyeler</h2><ul className="lines">{t.members.map((m) => <li key={m.id}><div><b>{m.fullName}</b><span>{CATEGORIES[m.category]}</span></div>{t.isMember ? <Duty key={m.duty} url={`${base}/members/${m.id}`} name={m.fullName} duty={m.duty} reload={reload} /> : <span>{m.duty}</span>}</li>)}</ul>
    {t.isMember && (editing ? <TeamForm t={t} base={base} onDone={async () => { await reload(); setEditing(false); }} /> : <button className="btn" onClick={() => setEditing(true)}>Takım bilgilerini düzenle</button>)}
    {t.creative.length > 0 && <section><h2>Yaratıcı girdileriniz</h2><p>Yalnızca bu takımın üyeleri görür.</p><div className="grid">{t.creative.map((c) => <div key={c.fullName} className="panel"><b>{c.fullName}</b>{c.inputs.map((i) => <div key={i.label} className="inputs">{i.type === 'color' ? i.values.map((v, k) => <span key={k} className="swatch"><i style={{ background: v }} />{v}</span>) : i.values.map((v, k) => <p key={k}>{v}</p>)}</div>)}</div>)}</div></section>}
    {t.feedback.length > 0 && <section><h2>Jüri geri bildirimleri</h2>{t.feedback.map((f, i) => <div key={i} className="panel"><b>{f.score} / 100</b><p className="pre">{f.text}</p></div>)}</section>}
  </>;
}
function Duty({ url, name, duty, reload }: { url: string; name: string; duty: string | null; reload: P['reload'] }) {
  const [v, setV] = useState(duty ?? '');
  const save = async () => { if (v.trim() === (duty ?? '')) return; try { await api('PUT', url, { duty: v }); await reload(); toast('Görev tanımı kaydedildi'); } catch (e) { toast(errorText(e), true); } };
  return <Field label={`${name} takımda ne yapıyor?`} value={v} maxLength={120} placeholder="Örnek: ses tasarımı" onChange={(e) => setV(e.target.value)} onBlur={save} />;
}
function TeamForm({ t, base, onDone }: { t: TeamSpace; base: string; onDone: () => Promise<void> }) {
  const f = useForm({ name: t.name, profile: t.profile, repoUrl: t.repoUrl ?? '' }, teamSchema, async (d) => { await api('PATCH', base, d); toast('Takım kaydedildi'); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><Field label="Takım adı" {...f.field('name')} /><TextArea label="Takım tanıtımı" rows={3} {...f.field('profile')} /><Field label="GitHub deposu" type="url" placeholder="https://github.com/…" disabled={!!t.deadline && Date.parse(t.deadline) <= Date.parse(t.serverNow)} {...f.field('repoUrl')} /><ImageInput label="Logo" url={`${base}/logo`} onDone={() => queryClient.invalidateQueries({ queryKey: ['team', t.id] })} /><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Takımı kaydet</button><button type="button" className="btn" onClick={onDone}>Kapat</button></div></form>;
}
function ImageInput({ label, url, onDone }: { label: string; url: string; onDone: () => unknown }) {
  const [state, setState] = useState({ busy: false, error: '' });
  async function run(file?: File) { if (!file) return; setState({ busy: true, error: '' }); try { const form = new FormData(); form.append('image', file); await api('POST', url, form); await onDone(); toast(`${label} kaydedildi`); setState({ busy: false, error: '' }); } catch (e) { setState({ busy: false, error: errorText(e) }); } }
  return <Field label={label} type="file" accept="image/jpeg,image/png,image/webp" hint={state.busy ? 'Yükleniyor' : 'JPEG, PNG veya WebP, en fazla 8 MB. Seçince hemen kaydedilir.'} error={state.error} disabled={state.busy} onChange={(e) => { void run(e.target.files?.[0]); e.target.value = ''; }} />;
}

function Tasks({ t, base, reload }: P) {
  const f = useForm({ title: '', description: '', assigneeId: '', status: 'todo' }, taskSchema, async (d) => { await api('POST', `${base}/tasks`, d); f.setValues((v) => ({ ...v, title: '' })); await reload(); });
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); await reload(); } catch (e) { toast(errorText(e), true); } };
  const patch = (k: Task, p: Partial<Task>) => run(() => api('PUT', `${base}/tasks/${k.id}`, { title: k.title, description: k.description, assigneeId: k.assigneeId, status: k.status, ...p }));
  return <>{t.isMember && <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Yeni görev" {...f.field('title')} /><Select label="Sorumlu" {...f.field('assigneeId')}><option value="">Belirsiz</option>{t.members.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</Select></div><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Görev ekle</button></form>}
    <div className="board">{(Object.keys(TASK_STATUS) as TaskStatus[]).map((s) => { const list = t.tasks.filter((k) => k.status === s); return <section key={s}><h2>{TASK_STATUS[s]} ({list.length})</h2>{list.map((k) => <article key={k.id} className="task"><b>{k.title}</b><span>{k.assignee ?? 'Sorumlusu yok'}</span>{t.isMember && <><Select label={`${k.title} durumu`} value={k.status} onChange={(e) => patch(k, { status: e.target.value as TaskStatus })}>{Object.entries(TASK_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><Select label={`${k.title} sorumlusu`} value={k.assigneeId ?? ''} onChange={(e) => patch(k, { assigneeId: e.target.value || null })}><option value="">Sorumlusu yok</option>{t.members.map((m) => <option key={m.userId} value={m.userId}>{m.fullName}</option>)}</Select><button className="btn" onClick={() => run(() => api('DELETE', `${base}/tasks/${k.id}`))}>Sil</button></>}</article>)}</section>; })}</div></>;
}
function Devlogs({ t, base, reload }: P) {
  const f = useForm({ title: '', body: '' }, devlogSchema, async (d) => { await api('POST', `${base}/devlogs`, d); f.setValues({ title: '', body: '' }); await reload(); toast('Devlog eklendi'); });
  return <>{t.isMember && <form className="panel" onSubmit={f.submit} noValidate><Field label="Başlık" {...f.field('title')} /><TextArea label="Bugün ne yaptınız?" {...f.field('body')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Devlog ekle</button></form>}{!t.devlogs.length && <p>Henüz devlog yazılmadı.</p>}{t.devlogs.map((d) => <article key={d.id} className="answer"><h2>{d.title}</h2><small>{d.author}, {formatDateTime(d.createdAt)}</small><p className="pre">{d.body}</p>{d.mine && <button className="btn" onClick={async () => { try { await api('DELETE', `${base}/devlogs/${d.id}`); await reload(); } catch (e) { toast(errorText(e), true); } }}>Sil</button>}</article>)}</>;
}
function SupportList({ t, base, reload }: P) {
  const f = useForm({ subject: '', body: '' }, supportSchema, async (d) => { await api('POST', `${base}/support`, d); f.setValues({ subject: '', body: '' }); await reload(); toast('Talebin eğitmenlere iletildi'); });
  return <>{t.isMember && <form className="panel" onSubmit={f.submit} noValidate><Field label="Konu" {...f.field('subject')} /><TextArea label="Neye takıldınız?" {...f.field('body')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Destek iste</button></form>}{!t.support.length && <p>Henüz destek talebi yok.</p>}{t.support.map((s) => <article key={s.id} className="panel"><div className="row row-between"><b>{s.subject}</b><span>{SUPPORT_STATUS[s.status]}{s.assignee && `, ${s.assignee}`}</span></div><p className="pre">{s.body}</p>{s.resolution && <div className="reply"><p className="pre">{s.resolution}</p></div>}</article>)}</>;
}

function Game(p: P) {
  const { t, base, reload } = p;
  const can = t.isMember && t.open;
  return <>
    {!t.open && <p className="banner">{t.deadline && Date.parse(t.deadline) <= Date.parse(t.serverNow) ? `Teslim süresi ${formatDateTime(t.deadline)} tarihinde doldu. Bilgiler ve sürümler değiştirilemez.` : 'Oyun bilgileri ve teslim, yarışma başlayınca açılır.'}</p>}
    {can ? <GameForm key={t.game?.id ?? 'yeni'} game={t.game} base={base} reload={reload} /> : t.game && <><h2>{t.game.name}</h2><p className="pre">{t.game.description}</p></>}
    {t.game && <section><h2>Görseller</h2><div className="shots">{t.game.coverUrl && <figure><img src={t.game.coverUrl} alt="Kapak görseli" /><figcaption>Kapak</figcaption></figure>}{t.game.screenshots.map((s, i) => <figure key={s.id}><img src={s.url} alt={`${i + 1}. ekran görüntüsü`} />{can && <button className="btn" onClick={async () => { try { await api('DELETE', `${base}/game/screenshots/${s.id}`); await reload(); } catch (e) { toast(errorText(e), true); } }}>Sil</button>}</figure>)}</div>{can && <div className="grid"><ImageInput label="Kapak görseli" url={`${base}/game/cover`} onDone={reload} /><ImageInput label="Ekran görüntüsü ekle" url={`${base}/game/screenshots`} onDone={reload} /></div>}</section>}
    {can && t.game && <SubmitForm base={base} reload={reload} />}
    {t.game && <Versions {...p} can={can} />}
  </>;
}
function GameForm({ game: g, base, reload }: { game: GameInfo | null; base: string; reload: P['reload'] }) {
  const [tech, setTech] = useState(g?.technologies.join(', ') ?? '');
  const f = useForm({ name: g?.name ?? '', description: g?.description ?? '', genre: g?.genre ?? '', engine: g?.engine ?? '', technologies: g?.technologies ?? [] as string[], instructions: g?.instructions ?? '', videoUrl: g?.videoUrl ?? '' }, gameSchema, async (d) => { await api('PUT', `${base}/game`, d); await reload(); toast('Oyun bilgileri kaydedildi'); });
  return <form onSubmit={f.submit} noValidate><h2>Oyun bilgileri</h2><div className="grid"><Field label="Oyunun adı" {...f.field('name')} /><Field label="Tür" placeholder="Örnek: bulmaca" {...f.field('genre')} /><Field label="Oyun motoru" placeholder="Örnek: Unity" {...f.field('engine')} /><Field label="Teknolojiler" hint="Virgülle ayır." value={tech} error={f.errors.technologies} onChange={(e) => { setTech(e.target.value); f.setValues((v) => ({ ...v, technologies: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })); }} /></div><TextArea label="Açıklama" {...f.field('description')} /><TextArea label="Nasıl oynanır?" rows={2} {...f.field('instructions')} /><Field label="Tanıtım videosu" type="url" placeholder="https://" {...f.field('videoUrl')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Oyun bilgilerini kaydet</button></form>;
}
function SubmitForm({ base, reload }: { base: string; reload: P['reload'] }) {
  const [file, setFile] = useState<File | null>(null);
  const [round, setRound] = useState(0);
  const [percent, setPercent] = useState<number | null>(null);
  const f = useForm({ notes: '', sourceUrl: '', downloadUrl: '', html5: false }, submissionSchema, async (d) => {
    if (file && file.size > GAME_MAX_BYTES) { f.setErrors({ file: 'Dosya en fazla 50 MB olabilir. Daha büyükse indirme bağlantısı yaz' }); throw new Error('Bazı alanları düzeltmen gerekiyor.'); }
    const form = new FormData();
    form.append('data', JSON.stringify(d)); if (file) form.append('file', file);
    setPercent(0);
    try { await upload(`${base}/submissions`, form, setPercent); } finally { setPercent(null); }
    f.setValues({ notes: '', sourceUrl: f.values.sourceUrl, downloadUrl: '', html5: false }); setFile(null); setRound((n) => n + 1); await reload(); toast('Yeni sürüm teslim edildi');
  });
  return <form className="panel" onSubmit={f.submit} noValidate><h2>Yeni sürüm teslim et</h2><p>Eski sürümler silinmez. Yükleme son tarihten önce tamamlanmış olmalı, son dakikaya bırakma.</p>
    <Field key={round} label="Oyun dosyası" type="file" accept=".zip" hint="ZIP, en fazla 50 MB" error={f.errors.file} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><Check label="Tarayıcıda oynanabilir (ZIP içinde index.html var)" checked={f.values.html5} onChange={(e) => f.setValues((v) => ({ ...v, html5: e.target.checked }))} />
    <div className="grid"><Field label="İndirme bağlantısı" type="url" placeholder="https://" {...f.field('downloadUrl')} /><Field label="Kaynak kodu" type="url" placeholder="https://github.com/…" {...f.field('sourceUrl')} /></div><TextArea label="Bu sürümde ne değişti?" rows={2} {...f.field('notes')} />
    {percent !== null && <div className="progress"><progress max={100} value={percent} aria-label="Yükleme ilerlemesi" /><span>{percent < 100 ? `%${percent}` : 'Denetleniyor'}</span></div>}<FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Sürümü teslim et</button></form>;
}
const HTML5 = { none: '', pending: 'Tarayıcı sürümü hazırlanıyor', ready: 'Tarayıcıda oynanabilir', failed: 'Tarayıcı sürümü açılamadı' };
function Versions({ t, base, reload, can }: P & { can: boolean }) {
  const [final, setFinal] = useState<Submission | null>(null);
  const chosen = t.submissions.find((s) => s.isFinal) ?? t.submissions[0];
  const event = `/events/${t.eventId}`;
  if (!t.submissions.length) return <p>Henüz sürüm teslim edilmedi.</p>;
  return <section><h2>Sürümler</h2><p>Jüri {chosen.versionNo}. sürümü değerlendirecek{chosen.isFinal ? '.' : ', çünkü son teslim bu. İstersen başka bir sürüm seçebilirsin.'}</p><ul className="lines">{t.submissions.map((s) => <li key={s.id}><div><b>{s.versionNo}. sürüm{s.id === chosen.id && ' (jüriye gidecek)'}</b><span>{s.author}, {formatDateTime(s.submittedAt)}</span>{s.notes && <span>{s.notes}</span>}{s.html5 !== 'none' && <span className={s.html5 === 'failed' ? 'note-error' : undefined}>{HTML5[s.html5]}{s.html5Error && `: ${s.html5Error}`}</span>}</div><div className="row">{(t.isMember || t.manages) && s.fileName && <a className="btn" href={`/api${event}/submissions/${s.id}/file`}>İndir ({size(s.sizeBytes!)})</a>}{s.downloadUrl && <a className="btn" href={s.downloadUrl} target="_blank" rel="noopener noreferrer nofollow">İndirme bağlantısı</a>}{s.sourceUrl && <a className="btn" href={s.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu</a>}{can && !s.isFinal && <button className="btn" onClick={() => setFinal(s)}>Jüriye bunu gönder</button>}</div></li>)}</ul>
    {(t.isMember || t.manages) && chosen.html5 === 'ready' && <Player key={chosen.id} path={`${event}/submissions/${chosen.id}/play`} name={t.game!.name} />}
    {final && <Confirm title={`${final.versionNo}. sürümü seç`} action="Bu sürümü seç" onClose={() => setFinal(null)} onConfirm={async () => { await api('POST', `${base}/submissions/${final.id}/final`); await reload(); toast('Jüri sürümü seçildi'); }}><p>Jüri bu sürümü değerlendirir. Süre dolana kadar seçimi değiştirebilirsin.</p></Confirm>}</section>;
}
