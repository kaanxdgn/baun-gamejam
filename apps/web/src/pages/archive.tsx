import type { ArchiveList, ArchiveRow } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useDeferredValue } from 'react';
import { Link, useSearchParams } from 'react-router';
import { get } from '../lib/api';
import { readableOn } from '../lib/format';
import { Field, Select } from '../ui/form';
import { Empty, Failure, Loading } from '../ui/parts';

export function Archive() {
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '', year = params.get('yil') ?? '';
  const d = useDeferredValue(search);
  const q = useQuery({ queryKey: ['archive', d, year], queryFn: () => get<ArchiveList>(`/public/archive?${new URLSearchParams({ q: d, ...(year && { year }) })}`), placeholderData: (p) => p });
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  return <div className="wrap"><h1>Arşiv</h1><div className="filters filters-two"><Field label="Etkinlik, oyun, takım veya tema ara" type="search" value={search} onChange={(e) => set('q', e.target.value)} /><Select label="Yıl" value={year} onChange={(e) => set('yil', e.target.value)}><option value="">Bütün yıllar</option>{q.data?.years.map((y) => <option key={y} value={y}>{y}</option>)}</Select></div>
    {q.isPending ? <Loading /> : q.error ? <Failure error={q.error} retry={q.refetch} /> : !q.data.items.length ? <Empty title={search || year ? 'Aramana uyan etkinlik yok' : 'Henüz arşivlenmiş etkinlik yok'} /> : <ul className="archive">{q.data.items.map((e) => <Row key={e.slug} e={e} />)}</ul>}</div>;
}
const Row = ({ e }: { e: ArchiveRow }) => <li style={{ '--e-primary': e.colorPrimary, '--e-on-primary': readableOn(e.colorPrimary), '--e-accent': e.colorAccent } as CSSProperties}><Link to={`/etkinlik/${e.slug}`}><span className="archive-year">{e.year}</span><span><strong>{e.name}</strong>{e.tagline}</span><span>{e.theme && <>Tema: {e.theme}<br /></>}{e.winner && <>Birinci: {e.winner}<br /></>}{e.participants} katılımcı, {e.games} oyun{e.matches.length > 0 && <><br />Eşleşen: {e.matches.join(', ')}</>}</span></Link></li>;
