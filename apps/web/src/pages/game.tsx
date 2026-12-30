import { CATEGORIES, type PublicEvent, type PublicGame, type PublicGameDetail, type PublicResults, type VoteState } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, errorText, get, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Failure, Loading, toast } from '../ui/parts';
import { BlokSahne, BlokZemin } from '../ui/sahne';
import { Player } from '../ui/player';
import { Block } from './event-public';
import { themeVars } from './home';

export function Results({ slug }: { slug: string }) {
  const q = useQuery({ queryKey: ['results', slug], queryFn: () => get<PublicResults>(`/public/events/${slug}/results`) });
  if (!q.data) return q.error ? <Failure error={q.error} retry={q.refetch} /> : <Loading />;
  const game = (s: string, name: string) => <Link to={`/etkinlik/${slug}/oyun/${s}`}>{name}</Link>;
  return <><Block title="Ödüller"><ul className="people">{q.data.awards.filter((a) => a.winner).map((a) => <li key={a.name}><span>{a.name}</span><b>{a.winnerSlug ? game(a.winnerSlug, a.winner!) : a.winner}</b></li>)}</ul></Block>
    <Block title="Sıralama"><ol className="ranking">{q.data.results.map((r) => <li key={r.gameId}><span className="rank">{r.rank}</span><div><b>{game(r.slug, r.name)}</b><span>{r.team}{r.note && `. ${r.note}`}</span></div><span>{String(r.score).replace('.', ',')}</span></li>)}</ol></Block></>;
}

export function Games({ event: e }: { event: PublicEvent }) {
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['games', e.slug], queryFn: () => get<PublicGame[]>(`/public/events/${e.slug}/games`) });
  const v = useQuery({ queryKey: ['vote', e.slug, me?.id], queryFn: () => get<VoteState>(`/public/events/${e.slug}/vote`) });
  const [busy, setBusy] = useState(false);
  if (!q.data) return q.error ? <Failure error={q.error} retry={q.refetch} /> : <Loading />;
  const vote = async (gameId: string) => { setBusy(true); try { await api('POST', `/events/${e.id}/vote`, { gameId }); await v.refetch(); toast('Oyun kaydedildi'); } catch (x) { toast(errorText(x), true); } finally { setBusy(false); } };
  return <section className="games"><h2>Oyunlar</h2>{v.data?.open && <p>Halkın favorisi oylaması {formatDateTime(v.data.endsAt)} tarihine kadar açık. {me ? v.data.canVote ? 'Bir oyuna oy verebilir, bitene kadar seçimini değiştirebilirsin.' : 'Bu oylamaya yalnızca etkinliğin üyeleri katılabilir.' : <Link to="/giris" state={{ from: `/etkinlik/${e.slug}` }}>Oy vermek için giriş yap.</Link>}</p>}
    <div className="gallery">{q.data.map((g) => <article key={g.id} className="game-card"><Link to={`/etkinlik/${e.slug}/oyun/${g.slug}`}>{g.coverUrl ? <img src={g.coverUrl} alt="" loading="lazy" width="480" height="270" /> : <div className="no-cover" />}<b>{g.name}</b></Link><span>{g.team}{g.genre && `, ${g.genre}`}</span>{v.data?.open && v.data.canVote && <button className="btn" disabled={busy || v.data.myVote === g.id} onClick={() => vote(g.id)} aria-label={`${g.name}: ${v.data.myVote === g.id ? 'oy verdin' : 'oy ver'}`}>{v.data.myVote === g.id ? 'Oy verdin' : 'Oy ver'}</button>}</article>)}</div></section>;
}

export function GamePage() {
  const { slug, gameSlug } = useParams();
  const event = useQuery({ queryKey: ['public-event', slug], queryFn: () => get<PublicEvent>(`/public/events/${encodeURIComponent(slug!)}`) });
  const q = useQuery({ queryKey: ['game', slug, gameSlug], queryFn: () => get<PublicGameDetail>(`/public/events/${encodeURIComponent(slug!)}/games/${encodeURIComponent(gameSlug!)}`) });
  if (q.error || event.error) return <Failure error={q.error ?? event.error} retry={q.refetch} />;
  if (!q.data || !event.data) return <Loading />;
  const g = q.data, d = g.download;
  const facts = [['Tür', g.genre], ['Motor', g.engine], ['Teknolojiler', g.technologies.join(', ')], ['Sürüm', d && String(d.version)]].filter(([, v]) => v);
  return (
    <article className="event" style={themeVars(event.data)}><BlokZemin /><BlokSahne bolum="oyun" /><div className="event-body"><p><Link to={`/etkinlik/${slug}`}>{g.eventName}</Link></p><h1>{g.name}</h1><p>{g.team}</p>{g.awards.length > 0 && <p className="awards">{g.awards.map((a) => <span key={a} className="tag">{a}</span>)}</p>}
      {g.playable ? <Player path={`/public/games/${g.id}/play`} name={g.name} /> : g.coverUrl && <img className="cover" src={g.coverUrl} alt="" />}
      <Block title="Oyun hakkında"><p className="pre">{g.description}</p>{g.instructions && <><h2>Nasıl oynanır?</h2><p className="pre">{g.instructions}</p></>}<dl className="facts">{facts.map(([k, v]) => <div key={k as string}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Block>
      {d && (d.fileUrl || d.link || d.sourceUrl || g.videoUrl) && <Block title="İndir ve izle"><div className="row">{d.fileUrl && <a className="btn" href={d.fileUrl}>Oyunu indir (ZIP)</a>}{d.link && <a className="btn" href={d.link} target="_blank" rel="noopener noreferrer nofollow">İndirme bağlantısı</a>}{d.sourceUrl && <a className="btn" href={d.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Kaynak kodu</a>}{g.videoUrl && <a className="btn" href={g.videoUrl} target="_blank" rel="noopener noreferrer nofollow">Tanıtım videosu</a>}</div>{d.fileUrl && <p>Dosyayı öğrenciler hazırladı. İndirdiğin programı çalıştırmadan önce virüs taramasından geçir.</p>}</Block>}
      {g.screenshots.length > 0 && <Block title="Ekran görüntüleri"><div className="shots">{g.screenshots.map((s, i) => <figure key={s.id}><img src={s.url} alt={`${g.name}, ${i + 1}. ekran görüntüsü`} loading="lazy" /></figure>)}</div></Block>}
      <Block title="Ekip"><ul className="people">{g.members.map((m) => <li key={m.fullName}><b>{m.fullName}</b><span>{m.duty ?? CATEGORIES[m.category]}</span></li>)}</ul></Block></div></article>
  );
}
