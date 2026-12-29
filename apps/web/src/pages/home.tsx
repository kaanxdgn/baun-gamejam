import { eventPhase, type EventSummary, FONTS, PHASE_LABELS } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { get } from '../lib/api';
import { formatRange, readableOn } from '../lib/format';
import { Konsol } from '../ui/blok';
import { Empty, Failure, Loading } from '../ui/parts';
import { EventTrack } from '../ui/track';

export const themeVars = (e: EventSummary) => ({
  '--e-primary': e.theme.colorPrimary, '--e-on-primary': readableOn(e.theme.colorPrimary), '--e-accent': e.theme.colorAccent, '--e-on-accent': readableOn(e.theme.colorAccent),
  '--e-head': `'${FONTS[e.theme.fontHeading as keyof typeof FONTS]} Variable'`, '--e-body': `'${FONTS[e.theme.fontBody as keyof typeof FONTS]} Variable'`,
  '--e-cover': e.theme.coverUrl ? `linear-gradient(color-mix(in srgb, ${e.theme.colorPrimary} 82%, transparent), color-mix(in srgb, ${e.theme.colorPrimary} 82%, transparent)), url(${e.theme.coverUrl})` : 'none', '--e-bg': e.theme.backgroundUrl ? `url(${e.theme.backgroundUrl})` : 'none',
  '--e-surface': e.theme.colorSurface, '--e-text': e.theme.colorText,
}) as CSSProperties;

const ORDER = ['application', 'jam', 'training', 'upcoming', 'selection', 'judging', 'finished'];
export function Home() {
  const { data, error, isPending, refetch } = useQuery({ queryKey: ['public-events'], queryFn: () => get<EventSummary[]>('/public/events') });
  const list = data ?? [];
  const active = list.filter((e) => e.status === 'published').sort((a, b) => ORDER.indexOf(eventPhase(a)) - ORDER.indexOf(eventPhase(b)));
  const [lead, ...rest] = active;
  const others = [...rest, ...list.filter((e) => e.status === 'archived')];
  return (
    <>
      <Konsol lead={lead} />
      <section className="shelf" id="etkinlikler" aria-label="Etkinlikler">
        <div className="shelf-in">
          {isPending ? <Loading /> : error ? <Failure error={error} retry={refetch} /> : !list.length ? <Empty title="Henüz yayınlanmış etkinlik yok"><p>Yeni bir etkinlik açıldığında burada görünecek.</p></Empty> : null}
          {lead && (
            <article className="boxed" style={themeVars(lead)}>
              <span className="boxed-spine" aria-hidden="true">Game Jam</span>
              <div className="boxed-face">
              {lead.theme.logoUrl && <img className="lead-logo" src={lead.theme.logoUrl} alt="" />}
              <h2>{lead.name} {lead.year}</h2>
              <p className="lead-text">{lead.tagline}</p>
              <EventTrack event={lead} />
              <Link className="btn btn-event" to={`/etkinlik/${lead.slug}`}>Etkinliği incele</Link>
              </div>
            </article>
          )}
          {others.length > 0 && <>
            <div className="row row-between"><h2>Diğer etkinlikler</h2><Link to="/arsiv">Arşivde ara</Link></div>
            <ul className="carts">
              {others.map((e) => (
                <li key={e.id} style={themeVars(e)}>
                  <Link to={`/etkinlik/${e.slug}`} className="cart">
                    <span className="cart-label"><strong>{e.name}</strong><b>{e.year}</b><span className="cart-art" aria-hidden="true" /><small><span>{formatRange(e.trainingStartsAt, e.jamEndsAt)}</span><span>{e.status === 'archived' ? 'Arşivlendi' : PHASE_LABELS[eventPhase(e)]}</span></small></span>
                  </Link>
                </li>
              ))}
            </ul>
          </>}
        </div>
      </section>
    </>
  );
}
