import { AWARD_KINDS, type AwardKind, awardsSchema, CATEGORIES, type CreativeProgress, type CreativeSettings, creativeSettingsSchema, type Criterion, extensionSchema, type Generation, INPUT_TYPES, type InputType, type JamInfo, jamThemeSchema, type JuryProgress, jurySettingsSchema, type ManagedEvent, moveMemberSchema, newTeamSchema, type ResultsAdmin, type TeamAdmin, type TeamProgress, teamSettingsSchema, votingSettingsSchema } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { api, errorText, get, queryClient } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, TimeField, useForm } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';
import { CriteriaEditor } from './event-config';

type E = { e: ManagedEvent };
const locked = (e: ManagedEvent) => e.status === 'archived';
/** Ayarların yalnızca bir bölümünü değiştirir; kalanı olduğu gibi gönderilir. */
export async function saveSettings(e: ManagedEvent, part: Partial<ManagedEvent['settings']>, text: string) { await api('PUT', `/events/${e.id}/settings`, { ...e.settings, ...part }); await queryClient.invalidateQueries({ queryKey: ['event', e.id] }); toast(text); }
export const Locked = ({ e, children }: E & { children: ReactNode }) => <fieldset disabled={locked(e)}>{children}</fieldset>;

export function TeamsTab({ e }: E) {
  const q = useQuery({ queryKey: ['teams-admin', e.id], queryFn: () => get<TeamAdmin>(`/events/${e.id}/teams-admin`) });
  const [draft, setDraft] = useState<Generation | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [moving, setMoving] = useState<{ userId: string; fullName: string; teamId: string } | null>(null);
  const [leaving, setLeaving] = useState<{ userId: string; fullName: string } | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const a = q.data, base = `/events/${e.id}`;
  const enough = a.available.programmers >= a.needed.programmers && a.available.designers >= a.needed.designers;
  const generate = async () => { setError(''); try { setDraft(await api<Generation>('POST', `${base}/teams-generate`)); await q.refetch(); } catch (x) { setError(errorText(x)); } };
  return (
    <Locked e={e}>
      <TeamRules e={e} reload={q.refetch} />
      <p>Katılımcılar: {a.available.programmers} programcı, {a.available.designers} tasarımcı. Kural için gereken: {a.needed.programmers} programcı, {a.needed.designers} tasarımcı. {enough ? '' : 'Sayı yetersiz olduğu için takım kurulamaz.'}</p>
      {!locked(e) && <button className="btn btn-main" onClick={generate}>{draft ? 'Yeniden karıştır' : 'Rastgele takım önerisi oluştur'}</button>}{error && <p role="alert" className="banner banner-error">{error}</p>}
      {draft && <section className="panel"><h2>Öneri</h2><p>Henüz uygulanmadı.{draft.extras > 0 && ` Kurala göre fazla olan ${draft.extras} kişi takımlara sırayla dağıtıldı.`}</p><div className="grid">{draft.teams.map((t) => <div key={t.name}><b>{t.name}</b><ul>{t.members.map((m) => <li key={m.userId}>{m.fullName}, {CATEGORIES[m.category].toLocaleLowerCase('tr')}</li>)}</ul></div>)}</div><div className="row"><button className="btn btn-main" onClick={() => setAsking(true)}>Bu takımları kur</button><button className="btn" onClick={() => setDraft(null)}>Vazgeç</button></div></section>}
      {a.unassigned.length > 0 && <section><h2>Takımı olmayanlar</h2><ul className="lines">{a.unassigned.map((u) => <li key={u.userId}><div><b>{u.fullName}</b><span>{u.category ? CATEGORIES[u.category] : 'Kategorisi yok'}</span></div><div className="row">{a.teams.length > 0 && <button className="btn" onClick={() => setMoving({ ...u, teamId: '' })}>Takıma ekle</button>}<button className="btn" onClick={() => setLeaving(u)}>Etkinlikten çıkar</button></div></li>)}</ul></section>}
      {a.teams.length > 0 && <section><h2>Takımlar</h2><div className="grid">{a.teams.map((t) => <div key={t.id} className="panel"><b><Link to={`/kamp/${e.id}/takim/${t.id}`}>{t.name}</Link></b>{t.members.map((m) => <div key={m.id} className="member"><span>{m.fullName}<small>{CATEGORIES[m.category]}</small></span><button className="btn" aria-label={`${m.fullName}: takımını değiştir`} onClick={() => setMoving({ userId: m.userId, fullName: m.fullName, teamId: t.id })}>Taşı</button><button className="btn" aria-label={`${m.fullName}: etkinlikten çıkar`} onClick={() => setLeaving(m)}>Çıkar</button></div>)}{!t.members.length && <p>Üyesi yok.</p>}</div>)}</div></section>}
      {!locked(e) && <NewTeam base={base} reload={q.refetch} />}
      <Creative e={e} />
      {a.generations.some((g) => g.appliedAt) && <section><h2>Oluşturma geçmişi</h2><ul className="lines">{a.generations.map((g) => <li key={g.id}><div><b>{g.rules.count} takım, {g.rules.programmers} programcı ve {g.rules.designers} tasarımcı</b><span>{g.createdBy}, {formatDateTime(g.createdAt)}{g.reason && `. ${g.reason}`}</span></div><span>{g.appliedAt ? 'Uygulandı' : 'Öneri'}</span></li>)}</ul></section>}
      {a.changes.length > 0 && <section><h2>Üyelik değişiklikleri</h2><ul className="lines">{a.changes.map((c, i) => <li key={i}><div><b>{c.fullName}, {c.team} takımından ayrıldı</b><span>{c.reason}</span></div><span>{formatDateTime(c.at)}</span></li>)}</ul></section>}
      {asking && draft && <Confirm title="Takımları kur" action="Takımları kur" needsReason={a.teams.length > 0} onClose={() => setAsking(false)} onConfirm={async (reason) => { await api('POST', `${base}/teams-apply`, { generationId: draft.id, reason }); setDraft(null); await q.refetch(); toast('Takımlar kuruldu, katılımcılara e-posta gidecek'); }}><p>{a.teams.length ? 'Şu anki takımların hepsi silinir ve yerine bu öneri geçer.' : 'Katılımcılar takımlarını ve birbirlerinin yaratıcı girdilerini görmeye başlar.'}</p></Confirm>}
      {leaving && <Confirm title="Etkinlikten çıkar" action="Etkinlikten çıkar" danger needsReason onClose={() => setLeaving(null)} onConfirm={async (reason) => { await api('POST', `${base}/participants/${leaving.userId}/remove`, { reason }); await q.refetch(); toast('Katılımcı çıkarıldı'); }}><p>{leaving.fullName} takım alanına ve etkinlik sayfalarına erişimini hemen kaybeder.</p></Confirm>}
      {moving && <MoveForm key={moving.userId} m={moving} a={a} base={base} onClose={() => setMoving(null)} reload={q.refetch} />}
    </Locked>
  );
}
function MoveForm({ m, a, base, onClose, reload }: { m: { userId: string; fullName: string; teamId: string }; a: TeamAdmin; base: string; onClose: () => void; reload: () => Promise<unknown> }) {
  const f = useForm({ userId: m.userId, teamId: '', reason: '' }, moveMemberSchema, async (d) => { await api('POST', `${base}/teams-move`, d); await reload(); toast('Takım değişikliği kaydedildi'); onClose(); });
  return <form className="panel panel-strong sticky" onSubmit={f.submit} noValidate><h2>{m.fullName}</h2><Select label="Yeni takımı" {...f.field('teamId')}><option value="">{m.teamId ? 'Takımsız bırak' : 'Seç'}</option>{a.teams.filter((t) => t.id !== m.teamId).map((t) => <option key={t.id} value={t.id}>{t.name} ({t.members.length} kişi)</option>)}</Select><Field label="Gerekçe" {...f.field('reason')} /><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>Değişikliği kaydet</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></form>;
}
function NewTeam({ base, reload }: { base: string; reload: () => Promise<unknown> }) {
  const f = useForm({ name: '' }, newTeamSchema, async (d) => { await api('POST', `${base}/teams`, d); f.setValues({ name: '' }); await reload(); toast('Takım eklendi'); });
  return <form className="inline-form" onSubmit={f.submit} noValidate><Field label="Elle boş takım ekle" {...f.field('name')} /><button className="btn" disabled={f.busy}>Ekle</button></form>;
}
function TeamRules({ e, reload }: E & { reload: () => Promise<unknown> }) {
  const t = e.settings.teams;
  const f = useForm({ count: String(t.count), programmers: String(t.programmers), designers: String(t.designers) }, teamSettingsSchema, async (teams) => { await saveSettings(e, { teams }, 'Takım kuralları kaydedildi'); await reload(); });
  return <form onSubmit={f.submit} noValidate><h2>Takım kuralları</h2><div className="grid"><Field label="Takım sayısı" inputMode="numeric" {...f.field('count')} /><Field label="Takım başına programcı" inputMode="numeric" {...f.field('programmers')} /><Field label="Takım başına tasarımcı" inputMode="numeric" {...f.field('designers')} /></div><FormError>{f.failure}</FormError><button className="btn" disabled={f.busy}>Kuralları kaydet</button></form>;
}
function Creative({ e }: E) {
  const q = useQuery({ queryKey: ['creative-progress', e.id], queryFn: () => get<CreativeProgress>(`/events/${e.id}/creative-progress`) });
  const f = useForm({ deadline: e.settings.creative.deadline, inputs: e.settings.creative.inputs.map((i) => ({ ...i, count: String(i.count) })) }, creativeSettingsSchema, async (creative: CreativeSettings) => { await saveSettings(e, { creative }, 'Yaratıcı girdi ayarları kaydedildi'); await q.refetch(); });
  const list = f.values.inputs;
  const set = (inputs: typeof list) => f.setValues((v) => ({ ...v, inputs }));
  const patch = (i: number, p: Partial<(typeof list)[number]>) => set(list.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const missing = q.data?.people.filter((p) => p.filled < q.data.required) ?? [];
  return <section><h2>Yaratıcı girdiler</h2>{q.data && <p>{missing.length ? `${missing.length} katılımcının girdisi eksik: ${missing.map((p) => `${p.fullName} (${p.filled}/${q.data.required})`).join(', ')}.` : 'Bütün katılımcılar girdilerini tamamladı.'} İçerikleri yalnızca kendi takımları görür.</p>}
    <form onSubmit={f.submit} noValidate><TimeField label="Son tarih (boşsa takım kurulana kadar açık)" value={f.values.deadline} error={f.errors.deadline} onChange={(deadline) => f.setValues((v) => ({ ...v, deadline }))} />{list.map((x, i) => <div key={x.key} className="panel criterion"><Field label="Ad" value={x.label} error={f.errors[`inputs.${i}.label`]} onChange={(v) => patch(i, { label: v.target.value })} /><Select label="Tür" value={x.type} onChange={(v) => patch(i, { type: v.target.value as InputType })}>{Object.entries(INPUT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Field label="Adet" inputMode="numeric" value={x.count} error={f.errors[`inputs.${i}.count`]} onChange={(v) => patch(i, { count: v.target.value })} /><button type="button" className="btn" onClick={() => set(list.filter((_, k) => k !== i))}>Sil</button></div>)}<FormError>{f.failure}</FormError><div className="row"><button type="button" className="btn" onClick={() => set([...list, { key: `girdi_${Date.now().toString(36)}`, label: '', type: 'word', count: '1' }])}>Girdi ekle</button><button className="btn" disabled={f.busy}>Girdi ayarlarını kaydet</button></div></form></section>;
}

export function JamAdminTab({ e }: E) {
  const q = useQuery({ queryKey: ['jam-progress', e.id], queryFn: () => get<TeamProgress[]>(`/events/${e.id}/jam-progress`), refetchInterval: 30_000 });
  const info = useQuery({ queryKey: ['jam', e.id], queryFn: () => get<JamInfo>(`/events/${e.id}/jam`) });
  if (q.isPending || info.isPending) return <Loading />;
  if (q.error || info.error) return <Failure error={q.error ?? info.error} retry={q.refetch} />;
  const publish = async (t: TeamProgress) => { try { await api('PUT', `/events/${e.id}/games/${t.gameId}/published`, { published: !t.published }); await q.refetch(); toast(t.published ? 'Oyun yayından kaldırıldı' : 'Oyun yayınlandı'); } catch (x) { toast(errorText(x), true); } };
  return (
    <Locked e={e}>
      <ThemeForm key={info.data.theme?.title} e={e} j={info.data} reload={info.refetch} />
      <h2>Takımların durumu</h2>{!q.data.length ? <p>Henüz takım kurulmadı.</p> : <div className="table-wrap" tabIndex={0} role="group" aria-label="Takım durumu tablosu"><table><thead><tr><th>Takım</th><th>Görevler</th><th>Devlog</th><th>Açık destek</th><th>Teslim</th><th>Oyun</th></tr></thead><tbody>{q.data.map((t) => <tr key={t.id}><td><Link to={`/kamp/${e.id}/takim/${t.id}`}><b>{t.name}</b></Link><small>{t.members} üye</small></td><td>{t.tasksDone} / {t.tasksTotal}</td><td>{t.devlogs}{t.lastDevlogAt && <small>{formatDateTime(t.lastDevlogAt)}</small>}</td><td>{t.openSupport}</td><td>{t.versions ? `${t.versions} sürüm` : 'Teslim yok'}{t.finalVersion && <small>Jüri sürümü: {t.finalVersion}</small>}{t.deadline && t.deadline !== info.data.endsAt && <small>Özel süre: {formatDateTime(t.deadline)}</small>}</td><td>{t.gameName ?? 'Bilgi girilmedi'}{t.gameId && t.versions > 0 && t.deadline && Date.parse(t.deadline) <= Date.now() && <div><button className="btn" aria-label={`${t.gameName}: ${t.published ? 'yayından kaldır' : 'yayınla'}`} onClick={() => publish(t)}>{t.published ? 'Yayından kaldır' : 'Yayınla'}</button></div>}</td></tr>)}</tbody></table></div>}
      {!locked(e) && <Extend e={e} teams={q.data} j={info.data} reload={() => Promise.all([q.refetch(), info.refetch(), queryClient.invalidateQueries({ queryKey: ['event', e.id] })])} />}
    </Locked>
  );
}
function ThemeForm({ e, j, reload }: E & { j: JamInfo; reload: () => Promise<unknown> }) {
  const f = useForm({ title: j.theme?.title ?? '', description: j.theme?.description ?? '', revealAt: j.theme?.revealAt ?? j.startsAt }, jamThemeSchema, async (d) => { await api('PUT', `/events/${e.id}/jam-theme`, d); await reload(); toast('Yarışma teması kaydedildi'); });
  const shown = !!j.theme?.revealed;
  return <form onSubmit={f.submit} noValidate><h2>Yarışma teması</h2><p>{shown ? `Tema ${formatDateTime(j.theme!.revealAt)} tarihinde açıklandı.` : 'Belirlediğin ana kadar yalnızca organizatörler görür, sonra kendiliğinden herkese açılır.'}</p><div className="grid"><Field label="Tema" disabled={shown} {...f.field('title')} /><TimeField label="Açıklanma zamanı" disabled={shown} value={f.values.revealAt} error={f.errors.revealAt} onChange={(revealAt) => f.setValues((v) => ({ ...v, revealAt }))} /></div><TextArea label="Açıklama" rows={2} {...f.field('description')} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Temayı kaydet</button></form>;
}
function Extend({ e, teams, j, reload }: E & { teams: TeamProgress[]; j: JamInfo; reload: () => Promise<unknown> }) {
  const f = useForm({ teamId: '', newDeadline: j.endsAt, reason: '' }, extensionSchema, async (d) => { await api('POST', `/events/${e.id}/extensions`, d); f.setValues((v) => ({ ...v, reason: '' })); await reload(); toast('Süre uzatıldı, takımlara e-posta gidecek'); });
  return <section><h2>Süre uzatma</h2>{j.extensions.length > 0 && <ul className="lines">{j.extensions.map((x, i) => <li key={i}><div><b>{x.team ?? 'Bütün takımlar'}</b><span>{x.reason}</span></div><span>{formatDateTime(x.newDeadline)}</span></li>)}</ul>}<form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Select label="Kimin için?" {...f.field('teamId')}><option value="">Bütün takımlar</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select><TimeField label="Yeni son tarih" value={f.values.newDeadline} error={f.errors.newDeadline} onChange={(newDeadline) => f.setValues((v) => ({ ...v, newDeadline }))} /><Field label="Gerekçe" {...f.field('reason')} /></div><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Süreyi uzat</button></form></section>;
}

export function JuryAdminTab({ e }: E) {
  const p = useQuery({ queryKey: ['jury-progress', e.id], queryFn: () => get<JuryProgress>(`/events/${e.id}/jury-progress`) });
  const r = useQuery({ queryKey: ['results-admin', e.id], queryFn: () => get<ResultsAdmin>(`/events/${e.id}/results`) });
  const [asking, setAsking] = useState<'missing' | 'finalize' | null>(null);
  if (p.isPending || r.isPending) return <Loading />;
  if (p.error || r.error) return <Failure error={p.error ?? r.error} retry={() => { void p.refetch(); void r.refetch(); }} />;
  const reload = () => Promise.all([p.refetch(), r.refetch()]);
  const calculate = async (allowMissing: boolean) => { await api('POST', `/events/${e.id}/results`, { allowMissing }); await reload(); toast('Sonuçlar hesaplandı'); };
  const run = async () => { if (p.data.missing) return setAsking('missing'); try { await calculate(false); } catch (x) { toast(errorText(x), true); } };
  const d = r.data, total = p.data.games.length;
  return (
    <>
      <h2>Değerlendirme durumu</h2>{!p.data.jurors.length ? <p>“Görevliler” bölümünden jüri üyesi ekle.</p> : !total ? <p>Henüz teslim edilmiş oyun yok.</p> : <><p>{p.data.missing ? `${p.data.missing} değerlendirme eksik.` : 'Bütün değerlendirmeler tamam.'}</p><ul className="lines">{p.data.jurors.map((j) => <li key={j.userId}><b>{j.fullName}</b><span>{j.submitted} / {j.total} onaylı{j.draft > 0 && `, ${j.draft} taslak`}</span></li>)}</ul></>}
      <CriteriaEditor e={e} scope="jury" />
      <Awards key={d.awards.length} e={e} r={d} reload={r.refetch} />
      <Locked e={e}><Voting e={e} /></Locked>
      {d.votes.some((v) => v.votes > 0) && <section><h2>Halk oylaması{d.votingOpen && ' (sürüyor)'}</h2><p>Ara sonuçları yalnızca organizatörler görür.</p><ul className="lines">{d.votes.map((v) => <li key={v.gameId}><b>{v.name}</b><span>{v.votes} oy</span></li>)}</ul></section>}
      <h2>Sonuçlar</h2>
      {d.results.length > 0 && <div className="table-wrap" tabIndex={0} role="group" aria-label="Sonuç tablosu"><table><thead><tr><th>Sıra</th><th>Oyun</th><th>Takım</th><th>Puan</th></tr></thead><tbody>{d.results.map((x) => <tr key={x.gameId}><td>{x.rank}</td><td><b>{x.name}</b>{x.note && <small>{x.note}</small>}</td><td>{x.team}</td><td>{String(x.score).replace('.', ',')}</td></tr>)}</tbody></table></div>}
      {d.finalizedAt ? <p>Sonuçlar {formatDateTime(d.finalizedAt)} tarihinde kesinleşti. {d.resultsAt && Date.parse(d.resultsAt) > Date.now() ? `${formatDateTime(d.resultsAt)} tarihinde kendiliğinden herkese açılacak.` : 'Etkinlik sayfasında yayında.'}</p> : !locked(e) && <div className="row"><button className="btn" disabled={!p.data.open || !total} onClick={run}>{d.calculatedAt ? 'Yeniden hesapla' : 'Sonuçları hesapla'}</button>{d.calculatedAt && <button className="btn btn-main" onClick={() => setAsking('finalize')}>Sonuçları kesinleştir</button>}{!p.data.open && <p>Hesaplama, teslim süresi bitince açılır.</p>}</div>}
      {asking === 'missing' && <Confirm title="Eksik değerlendirme var" action="Eksiklerle hesapla" danger onClose={() => setAsking(null)} onConfirm={() => calculate(true)}><p>{p.data.missing} jüri değerlendirmesi eksik. Oyunların ortalaması yalnızca gelen puanlardan hesaplanır.</p></Confirm>}
      {asking === 'finalize' && <Confirm title="Sonuçları kesinleştir" action="Kesinleştir" onClose={() => setAsking(null)} onConfirm={async () => { await api('POST', `/events/${e.id}/results/finalize`); await reload(); toast('Sonuçlar kesinleşti'); }}><p>Jüri değerlendirmesi kapanır, puanlar ve ödüller artık değiştirilemez. Sonuçlar {formatDateTime(d.resultsAt)} tarihinde herkese açılır.</p></Confirm>}
    </>
  );
}
type AwardRow = { name: string; description: string; kind: AwardKind; place: string; criterionId: string; winnerGameId: string };
function Awards({ e, r, reload }: E & { r: ResultsAdmin; reload: () => Promise<unknown> }) {
  const criteria = useQuery({ queryKey: ['criteria', 'jury', e.id], queryFn: () => get<Criterion[]>(`/events/${e.id}/criteria/jury`) });
  const f = useForm({ awards: r.awards.map((a): AwardRow => ({ name: a.name, description: a.description, kind: a.kind, place: String(a.place ?? ''), criterionId: a.criterionId ?? '', winnerGameId: a.winnerGameId ?? '' })) }, awardsSchema, async (d) => { await api('PUT', `/events/${e.id}/awards`, d); await reload(); toast('Ödüller kaydedildi'); });
  const list = f.values.awards;
  const set = (awards: AwardRow[]) => f.setValues({ awards });
  const patch = (i: number, p: Partial<AwardRow>) => set(list.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return <form onSubmit={f.submit} noValidate><fieldset disabled={locked(e) || !!r.finalizedAt}><h2>Ödüller</h2>{list.map((a, i) => { const winner = r.awards.find((x) => x.name === a.name)?.winner; return <div key={i} className="panel"><div className="grid"><Field label="Ödül adı" value={a.name} error={f.errors[`awards.${i}.name`]} onChange={(v) => patch(i, { name: v.target.value })} /><Select label="Nasıl belirlenir?" value={a.kind} onChange={(v) => patch(i, { kind: v.target.value as AwardKind })}>{Object.entries(AWARD_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
    {a.kind === 'overall' && <Field label="Kaçıncı?" inputMode="numeric" value={a.place} error={f.errors[`awards.${i}.place`]} onChange={(v) => patch(i, { place: v.target.value })} />}{a.kind === 'criterion' && <Select label="Kriter" value={a.criterionId} error={f.errors[`awards.${i}.criterionId`]} onChange={(v) => patch(i, { criterionId: v.target.value })}><option value="">Seç</option>{criteria.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}{a.kind === 'special' && <Select label="Kazanan" value={a.winnerGameId} error={f.errors[`awards.${i}.winnerGameId`]} onChange={(v) => patch(i, { winnerGameId: v.target.value })}><option value="">Henüz belli değil</option>{r.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>}</div>
    {winner && a.kind !== 'special' && <p>Şu anki kazanan: {winner}</p>}<button type="button" className="btn" onClick={() => set(list.filter((_, k) => k !== i))}>Sil</button></div>; })}
    <FormError>{f.failure}</FormError><div className="row"><button type="button" className="btn" onClick={() => set([...list, { name: '', description: '', kind: 'overall', place: String(list.filter((a) => a.kind === 'overall').length + 1), criterionId: '', winnerGameId: '' }])}>Ödül ekle</button><button className="btn" disabled={f.busy}>Ödülleri kaydet</button></div></fieldset></form>;
}
function Voting({ e }: E) {
  const v = e.settings.voting;
  const f = useForm({ enabled: v.enabled, startsAt: v.startsAt, endsAt: v.endsAt, audience: v.audience as string }, votingSettingsSchema, async (voting: typeof v) => saveSettings(e, { voting }, 'Oylama ayarları kaydedildi'));
  const tie = useForm({ tieBreak: e.settings.jury.tieBreak as string }, jurySettingsSchema, async (jury: ManagedEvent['settings']['jury']) => saveSettings(e, { jury }, 'Eşitlik kuralı kaydedildi'));
  return <><form onSubmit={tie.submit} noValidate><h2>Eşitlik kuralı</h2><Select label="Puanlar eşitse" {...tie.field('tieBreak')}><option value="criteria">Ağırlığı en yüksek kriterden başlayarak karşılaştır</option><option value="shared">Sırayı paylaştır</option></Select><FormError>{tie.failure}</FormError><button className="btn" disabled={tie.busy}>Eşitlik kuralını kaydet</button></form>
    <form onSubmit={f.submit} noValidate><h2>Halkın favorisi</h2><Check label="Oylama yapılsın" checked={f.values.enabled} onChange={(x) => f.setValues((s) => ({ ...s, enabled: x.target.checked }))} />{f.values.enabled && <div className="grid"><TimeField label="Başlangıç" value={f.values.startsAt} error={f.errors.startsAt} onChange={(startsAt) => f.setValues((s) => ({ ...s, startsAt }))} /><TimeField label="Bitiş" value={f.values.endsAt} error={f.errors.endsAt} onChange={(endsAt) => f.setValues((s) => ({ ...s, endsAt }))} /><Select label="Kimler oy verebilir?" {...f.field('audience')}><option value="all">E-postası doğrulanmış bütün hesaplar</option><option value="members">Yalnızca etkinliğin üyeleri</option></Select></div>}<p>Yalnızca yayınlanmış oyunlara oy verilir. Kişi başına bir oy sayılır, takım üyeleri kendi oyununa oy veremez.</p><FormError>{f.failure}</FormError><button className="btn" disabled={f.busy}>Oylama ayarlarını kaydet</button></form></>;
}
