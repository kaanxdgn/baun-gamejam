import { type JuryGame, type JuryGameDetail } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, ApiError, errorText, get } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Field, FormError, TextArea } from '../ui/form';
import { Confirm, Empty, Failure, Loading, toast } from '../ui/parts';
import { Player } from '../ui/player';

const STATUS = { none: 'Başlanmadı', draft: 'Taslak', submitted: 'Onaylandı' };
export function JuryTab({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['jury', id], queryFn: () => get<{ started: boolean; games: JuryGame[] }>(`/events/${id}/jury/games`) });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (!q.data.started) return <Empty title="Değerlendirme henüz açılmadı"><p>Bütün takımların teslim süresi dolunca oyunlar burada görünür.</p></Empty>;
  if (!q.data.games.length) return <Empty title="Teslim edilmiş oyun yok" />;
  const left = q.data.games.filter((g) => !g.conflict && g.status !== 'submitted').length;
  return <><p>{left ? `${left} oyun değerlendirmeni bekliyor.` : 'Bütün oyunları değerlendirdin, teşekkürler.'}</p><div className="gallery">{q.data.games.map((g) => <Link key={g.id} to={`/kamp/${id}/juri/${g.id}`} className="game-card">{g.coverUrl ? <img src={g.coverUrl} alt="" loading="lazy" /> : <div className="no-cover" />}<b>{g.name}</b><span>{g.team}</span><span>{g.conflict ? 'Kendi takımın, değerlendiremezsin' : STATUS[g.status]}</span></Link>)}</div></>;
}

export function JuryGamePage() {
  const { eventId, gameId } = useParams();
  const url = `/events/${eventId}/jury/games/${gameId}`;
  const q = useQuery({ queryKey: ['jury-game', gameId], queryFn: () => get<JuryGameDetail>(url), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const g = q.data, s = g.submission;
  return (
    <div className="wrap"><p><Link to={`/kamp/${eventId}?bolum=juri`}>Oyun listesine dön</Link></p><h1>{g.name}</h1><p>{g.team}{g.genre && `, ${g.genre}`}{g.engine && `, ${g.engine}`}</p>
      {s && g.playable && <Player path={`/events/${eventId}/submissions/${s.id}/play`} name={g.name} />}
      <div className="split app-detail"><div>
        <p className="pre">{g.description}</p>{g.instructions && <><h2>Nasıl oynanır?</h2><p className="pre">{g.instructions}</p></>}
        {s && <><h2>{s.versionNo}. sürüm</h2><p>{formatDateTime(s.submittedAt)} tarihinde teslim edildi. {s.notes}</p><div className="row">{s.fileName && <a className="btn" href={`/api/events/${eventId}/submissions/${s.id}/file`}>Oyunu indir</a>}{s.downloadUrl && <a className="btn" href={s.downloadUrl} target="_blank" rel="noopener noreferrer nofollow">İndirme bağlantısı</a>}{(s.sourceUrl ?? g.repoUrl) && <a className="btn" href={(s.sourceUrl ?? g.repoUrl)!} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu</a>}{g.videoUrl && <a className="btn" href={g.videoUrl} target="_blank" rel="noopener noreferrer nofollow">Tanıtım videosu</a>}</div></>}
        <div className="shots">{g.screenshots.map((x, i) => <figure key={x.id}><img src={x.url} alt={`${i + 1}. ekran görüntüsü`} loading="lazy" /></figure>)}</div>
      </div><Evaluation key={g.status} g={g} url={url} reload={q.refetch} /></div></div>
  );
}
function Evaluation({ g, url, reload }: { g: JuryGameDetail; url: string; reload: () => Promise<unknown> }) {
  const [scores, setScores] = useState(() => Object.fromEntries(g.criteria.map((c) => [c.id, String(g.scores[c.id] ?? '').replace('.', ',')])) as Record<string, string>);
  const [feedback, setFeedback] = useState(g.feedback);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const num = (v: string) => Number(v.replace(',', '.'));
  const total = g.criteria.reduce((t, c) => { const v = scores[c.id]; return t + (v.trim() && !Number.isNaN(num(v)) ? ((num(v) - c.minScore) / (c.maxScore - c.minScore)) * c.weight : 0); }, 0);
  async function save(submit: boolean) {
    setErrors({}); setFailure('');
    const bad = Object.fromEntries(g.criteria.filter((c) => scores[c.id].trim() && Number.isNaN(num(scores[c.id]))).map((c) => [`scores.${c.id}`, 'Bir sayı yaz']));
    if (Object.keys(bad).length) { setErrors(bad); throw new Error('Bazı alanları düzeltmen gerekiyor.'); }
    try { await api('PUT', url, { scores: Object.fromEntries(Object.entries(scores).filter(([, v]) => v.trim()).map(([k, v]) => [k, num(v)])), feedback, submit }); }
    catch (e) { if (e instanceof ApiError) setErrors(e.fields); setFailure(errorText(e)); throw e; }
    await reload(); toast(submit ? 'Değerlendirmen onaylandı' : 'Taslak kaydedildi');
  }
  if (!g.criteria.length) return <p>Organizatör henüz jüri kriterlerini eklemedi.</p>;
  return <form onSubmit={(e) => { e.preventDefault(); setBusy(true); save(false).catch((x) => setFailure(errorText(x))).finally(() => setBusy(false)); }} noValidate><fieldset disabled={!g.canEdit}><h2>Değerlendirmen: {String(Math.round(total * 10) / 10).replace('.', ',')} / 100</h2>{g.status === 'submitted' ? <p className="banner">Onayladığın değerlendirme değiştirilemez.</p> : g.conflict ? <p className="banner">Bu takımda yer aldığın için oyununu değerlendiremezsin.</p> : !g.canEdit && <p className="banner">Değerlendirme kapandı.</p>}
    {g.criteria.map((c) => <Field key={c.id} label={`${c.name} (%${c.weight})`} hint={`${c.minScore} ile ${c.maxScore} arası${c.description && `. ${c.description}`}`} inputMode="decimal" value={scores[c.id]} error={errors[`scores.${c.id}`]} onChange={(e) => setScores((s) => ({ ...s, [c.id]: e.target.value }))} />)}
    <TextArea label="Takıma geri bildirim" hint="Sonuçlar açıklanınca takım adın olmadan görür." rows={5} value={feedback} error={errors.feedback} onChange={(e) => setFeedback(e.target.value)} /><FormError>{failure}</FormError>
    {g.canEdit && <div className="row"><button className="btn" disabled={busy}>Taslağı kaydet</button><button type="button" className="btn btn-main" onClick={() => setAsking(true)}>Değerlendirmeyi onayla</button></div>}</fieldset>
    {asking && <Confirm title="Değerlendirmeyi onayla" action="Onayla" onClose={() => setAsking(false)} onConfirm={() => save(true)}><p>Onayladıktan sonra puanlarını ve geri bildirimini değiştiremezsin.</p></Confirm>}</form>;
}
