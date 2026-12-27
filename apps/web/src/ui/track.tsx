import { eventPhase, type EventSummary, PHASE_LABELS } from '@gj/shared';
import { formatRange } from '../lib/format';

/** Etkinliğin yolu: her bölüm gerçek süresiyle orantılı genişlikte, işaret bugünü gösterir. */
export function EventTrack({ event, now = Date.now() }: { event: EventSummary; now?: number }) {
  const spans = [
    ['Başvuru', event.applicationStartsAt, event.applicationEndsAt], ['Eğitim', event.trainingStartsAt, event.trainingEndsAt], ['Game Jam', event.jamStartsAt, event.jamEndsAt],
  ] as const;
  if (spans.some(([, a, b]) => !a || !b) || !event.resultsAt) return <p className="track-empty">Takvim henüz açıklanmadı.</p>;
  const start = Date.parse(spans[0][1]!), end = Date.parse(event.resultsAt);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - start) / (end - start)) * 100));
  const current = eventPhase(event, now);
  return (
    <div className="track">
      <div className="track-line" aria-hidden>
        {spans.map(([name, a, b]) => <span key={name} className="track-span" style={{ left: `${pct(Date.parse(a!))}%`, width: `${Math.max(2.5, pct(Date.parse(b!)) - pct(Date.parse(a!)))}%` }} />)}
        <span className="track-end" />
        {now >= start && now <= end && <span className="track-now" style={{ left: `${pct(now)}%` }} />}
      </div>
      <ul className="track-list">
        {spans.map(([name, a, b], i) => <li key={name} aria-current={current === (['application', 'training', 'jam'] as const)[i] ? 'step' : undefined}><b>{name}</b><span>{formatRange(a, b)}</span></li>)}
        <li><b>Sonuçlar</b><span>{formatRange(event.resultsAt, event.resultsAt)}</span></li>
      </ul>
      <p className="track-phase">{PHASE_LABELS[current]}</p>
    </div>
  );
}
