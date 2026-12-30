import type { Criterion } from '@gj/shared';

interface Entry { id: string; name: string; evaluations: { total: number; parts: Record<string, number> }[] }
export interface Ranked { id: string; score: number; rank: number; note: string | null }

const average = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
/** Kayan nokta gürültüsü iki eşit puanı farklı göstermesin diye yuvarlanır. Sekiz basamak, küsuratlı ağırlıklardan doğan gerçek farkı silmez. */
export const round = (n: number) => Math.round(n * 1e8) / 1e8;

/** Nihai puan, onaylı değerlendirmelerin ortalamasıdır. Eşitlikte ağırlığı en yüksek kriterden başlanarak kriter ortalamaları karşılaştırılır; hepsi eşitse sıra paylaşılır. */
export function rankGames(entries: Entry[], criteria: Criterion[], tieBreak: 'criteria' | 'shared'): Ranked[] {
  const order = [...criteria].sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name, 'tr'));
  const rows = entries.map((e) => ({ id: e.id, name: e.name, score: round(average(e.evaluations.map((v) => v.total))), keys: order.map((c) => round(average(e.evaluations.map((v) => v.parts[c.id] ?? 0)))) }));
  type Row = (typeof rows)[number];
  /** Eşitliği bozan kriterin sırası; bozan yoksa -1. */
  const decidedBy = (a: Row, b: Row) => (tieBreak === 'shared' ? -1 : a.keys.findIndex((k, i) => k !== b.keys[i]));
  rows.sort((a, b) => { if (a.score !== b.score) return b.score - a.score; const i = decidedBy(a, b); return i < 0 ? a.name.localeCompare(b.name, 'tr') : b.keys[i] - a.keys[i]; });
  const out: Ranked[] = [];
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.score !== r.score) return void out.push({ id: r.id, score: r.score, rank: i + 1, note: null });
    const by = decidedBy(prev, r);
    const note = by < 0 ? 'Sırayı paylaşıyor' : `Eşitlik “${order[by].name}” puanıyla bozuldu`;
    out[i - 1].note ??= note;
    out.push({ id: r.id, score: r.score, rank: by < 0 ? out[i - 1].rank : i + 1, note });
  });
  return out;
}
