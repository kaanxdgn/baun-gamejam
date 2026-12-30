import { eventPhase, type MediaList, type PublicEvent, ROLE_LABELS, type Role } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { get, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Failure, Loading } from '../ui/parts';
import { BlokSahne, BlokZemin } from '../ui/sahne';
import { EventTrack } from '../ui/track';
import { Tile } from './gallery';
import { Games, Results } from './game';
import { themeVars } from './home';

export function EventPublic() {
  const { slug } = useParams();
  const { data: e, error, isPending, refetch } = useQuery({ queryKey: ['public-event', slug], queryFn: () => get<PublicEvent>(`/public/events/${encodeURIComponent(slug!)}`) });
  if (isPending) return <Loading />;
  if (error) return <Failure error={error} retry={refetch} />;
  const people = (roles: Role[]) => e.people.filter((p) => roles.includes(p.role));
  const blocks: Record<string, () => ReactNode> = {
    countdown: () => <Countdown key="countdown" event={e} />,
    about: () => <Block key="about" title="Etkinlik hakkında"><Paragraphs text={e.description} /></Block>,
    schedule: () => (
      <Block key="schedule" title="Takvim"><dl className="facts">
        <dt>Başvuru</dt><dd>{formatDateTime(e.applicationStartsAt)} ile {formatDateTime(e.applicationEndsAt)} arası</dd>
        <dt>Eğitim kampı</dt><dd>{formatDateTime(e.trainingStartsAt)} ile {formatDateTime(e.trainingEndsAt)} arası</dd>
        <dt>Game Jam</dt><dd>{formatDateTime(e.jamStartsAt)} ile {formatDateTime(e.jamEndsAt)} arası</dd>
        {e.programmerQuota !== null && <><dt>Kontenjan</dt><dd>{e.programmerQuota} programcı, {e.designerQuota} tasarımcı</dd></>}
        <dt>Yer</dt><dd>{e.location}</dd>
      </dl></Block>
    ),
    rules: () => <Block key="rules" title="Kurallar"><Paragraphs text={e.rules} /></Block>,
    instructors: () => <People key="instructors" title="Eğitmenler ve jüri" list={people(['instructor', 'assistant_instructor', 'jury'])} />,
    organizers: () => <People key="organizers" title="Organizatörler" list={people(['organizer'])} />,
    sponsors: () => e.sponsors.length > 0 && <Block key="sponsors" title="Sponsorlar"><ul className="sponsors">{e.sponsors.map((s) => { const inner = <>{s.logoUrl ? <img src={s.logoUrl} alt={s.name} loading="lazy" /> : <b>{s.name}</b>}<span>{s.tier}</span></>; return <li key={s.name}>{s.website ? <a href={s.website} target="_blank" rel="noopener noreferrer">{inner}</a> : inner}</li>; })}</ul></Block>,
    faq: () => e.faqs.length > 0 && <Block key="faq" title="Sık sorulan sorular">{e.faqs.map((f) => <details key={f.question}><summary>{f.question}</summary><p>{f.answer}</p></details>)}</Block>,
  };
  return (
    <article className="event" style={themeVars(e)}><BlokZemin />
      {e.status === 'draft' && <p className="preview">Bu bir ön izleme. Etkinlik yayınlanana kadar yalnızca organizatörler görür.</p>}
      <header className="lead"><div className="lead-in">{e.theme.logoUrl && <img className="lead-logo" src={e.theme.logoUrl} alt="" />}<h1>{e.name} {e.year}</h1><p className="lead-text">{e.tagline}</p><EventTrack event={e} />{e.status === 'published' && eventPhase(e) === 'application' && <Link className="btn btn-event" to={`/etkinlik/${e.slug}/basvuru`}>Başvur</Link>}</div><BlokSahne bolum={e.status === 'archived' ? 'sertifika' : eventPhase(e) === 'jam' ? 'sayac' : eventPhase(e) === 'judging' ? 'juri' : 'etkinlik'} /></header>
      <div className="event-body">
        {e.record.announcements.length > 0 && <Block title="Duyurular">{e.record.announcements.map((a) => <article key={a.id} className="news"><h3>{a.title}</h3><small>{formatDateTime(a.publishedAt)}</small><Paragraphs text={a.body} /></article>)}</Block>}
        {e.record.stats.length > 0 && <Block title="Sayılarla"><dl className="stats">{e.record.stats.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl></Block>}
        {e.jamTheme && <Block title="Yarışma teması"><p className="jam-theme">{e.jamTheme.title}</p><Paragraphs text={e.jamTheme.description} /></Block>}
        {e.resultsPublished && <Results slug={e.slug} />}
        {e.gameCount > 0 && <Games event={e} />}
        <MediaStrip e={e} />
        {e.theme.layout.map((k) => blocks[k]?.())}
        {e.record.trainings.length > 0 && <Block title="Eğitim programı"><ul className="programme">{e.record.trainings.map((t) => <li key={t.title + t.startsAt}><b>{t.title}</b><span>{formatDateTime(t.startsAt)}{t.staff.length > 0 && `, ${t.staff.join(', ')}`}</span><p>{t.description}</p></li>)}</ul></Block>}
        {e.record.teams.length > 0 && <Block title="Takımlar"><ul className="people">{e.record.teams.map((t) => <li key={t.name}><b>{t.name}</b><span>{t.members.join(', ')}</span>{t.game && <Link to={`/etkinlik/${e.slug}/oyun/${t.game.slug}`}>{t.game.name}</Link>}</li>)}</ul></Block>}
        {(e.contactEmail || e.contactPhone) && <Block title="İletişim"><p>{e.contactEmail && <a href={`mailto:${e.contactEmail}`}>{e.contactEmail}</a>} {e.contactPhone}</p></Block>}
      </div>
    </article>
  );
}
function MediaStrip({ e }: { e: PublicEvent }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const q = useQuery({ queryKey: ['media', e.slug, 'serit'], queryFn: () => get<MediaList>(`/public/events/${e.slug}/media`), enabled: e.record.mediaCount > 0 || !!me });
  if (!q.data || (!q.data.total && !q.data.canUpload)) return null;
  return <section className="games"><div className="row row-between"><h2>Galeri</h2><Link className="btn" to={`/etkinlik/${e.slug}/galeri`}>{q.data.total ? `${q.data.total} paylaşımı gör` : 'İlk fotoğrafı paylaş'}</Link></div><div className="tiles">{q.data.items.slice(0, 4).map((p) => <Tile key={p.id} post={p} onOpen={() => navigate(`/etkinlik/${e.slug}/galeri?paylasim=${p.id}`)} />)}</div></section>;
}
export const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="block"><h2>{title}</h2><div>{children}</div></section>;
const Paragraphs = ({ text }: { text: string }) => <>{text.split('\n').filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</>;
const People = ({ title, list }: { title: string; list: PublicEvent['people'] }) => (list.length ? <Block title={title}><ul className="people">{list.map((p) => <li key={p.fullName + p.role}><b>{p.fullName}</b><span>{ROLE_LABELS[p.role]}</span></li>)}</ul></Block> : null);

function Countdown({ event: e }: { event: PublicEvent }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const next = ([['Başvuruların açılmasına', e.applicationStartsAt], ['Başvuruların bitmesine', e.applicationEndsAt], ['Eğitimin başlamasına', e.trainingStartsAt], ['Game Jam’in başlamasına', e.jamStartsAt], ['Teslim için son süreye', e.jamEndsAt], ['Sonuçların açıklanmasına', e.resultsAt]] as const).find(([, d]) => d && Date.parse(d) > now);
  if (!next || eventPhase(e, now) === 'finished') return null;
  const s = Math.floor((Date.parse(next[1]!) - now) / 1000);
  const parts = [[Math.floor(s / 86400), 'gün'], [Math.floor(s / 3600) % 24, 'saat'], [Math.floor(s / 60) % 60, 'dakika'], [s % 60, 'saniye']] as const;
  return <section className="countdown"><h2>{next[0]}</h2><p role="timer">{parts.map(([n, unit]) => <span key={unit}><b>{String(n).padStart(2, '0')}</b> {unit}</span>)}</p></section>;
}
