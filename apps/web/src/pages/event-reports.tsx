import { type ManagedEvent, REPORT_GROUPS, type ReportGroup, type ReportTable } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { get } from '../lib/api';
import { formatMoney } from '../lib/format';
import { Select } from '../ui/form';
import { Empty, Failure, Loading } from '../ui/parts';

const num = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const show = (v: string | number | null, type: string) => (v === null ? '' : typeof v === 'string' ? v : type === 'money' ? formatMoney(v) : type === 'percent' ? `%${num.format(v)}` : num.format(v));
/** Çubuklar tablodaki sayıların görsel tekrarıdır; ekran okuyucu tabloyu okur. */
function Bars({ t }: { t: ReportTable }) {
  const { label, value } = t.chart!, rows = t.rows.filter((r) => typeof r[value] === 'number'), type = t.columns[value].type;
  const max = type === 'percent' ? 100 : Math.max(...rows.map((r) => r[value] as number), 0);
  if (rows.length < 2 || !max) return null;
  return <figure className="bars" aria-hidden><figcaption>{t.columns[value].label}</figcaption>{rows.slice(0, 20).map((r, i) => <div key={i}><span>{r[label]}</span><i><b style={{ width: `${(Math.max(0, r[value] as number) / max) * 100}%` }} /></i><span>{show(r[value], type)}</span></div>)}</figure>;
}
export const Tables = ({ tables }: { tables: ReportTable[] }) => <>{tables.map((t) => <section key={t.title} className="report"><h2>{t.title}</h2>{t.note && <p>{t.note}</p>}{!t.rows.length ? <p>Kayıt yok.</p> : <>{t.chart && <Bars t={t} />}<div className="table-wrap" tabIndex={0} role="group" aria-label={`${t.title} tablosu`}><table><thead><tr>{t.columns.map((c) => <th key={c.label} className={c.type === 'text' ? undefined : 'num'}>{c.label}</th>)}</tr></thead><tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={t.columns[k].type === 'text' ? undefined : 'num'}>{show(v, t.columns[k].type)}</td>)}</tr>)}</tbody></table></div></>}</section>)}</>;
const Downloads = ({ url, qs = '' }: { url: string; qs?: string }) => <div className="row">{[['xlsx', 'Excel indir'], ['csv', 'CSV indir'], ['pdf', 'PDF indir']].map(([f, l]) => <a key={f} className="btn" href={`/api${url}/${f}${qs}`}>{l}</a>)}</div>;

export function ReportsTab({ e }: { e: ManagedEvent }) {
  const [params, setParams] = useSearchParams();
  const group = (params.get('rapor') ?? 'applications') as ReportGroup;
  const filters = ['category', 'facultyId', 'classYear'] as const;
  const qs = new URLSearchParams(group === 'applications' ? filters.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])) : []).toString();
  const url = `/events/${e.id}/reports/${group}`, suffix = qs && `?${qs}`;
  const q = useQuery({ queryKey: ['report', e.id, group, qs], queryFn: () => get<ReportTable[]>(url + suffix), placeholderData: (p) => p });
  const faculties = useQuery({ queryKey: ['report-faculties', e.id], queryFn: () => get<{ id: string; name: string }[]>(`/events/${e.id}/report-faculties`), enabled: group === 'applications' });
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  return <><div className="filters filters-media"><Select label="Rapor" value={group} onChange={(x) => set('rapor', x.target.value)}>{Object.entries(REPORT_GROUPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
    {group === 'applications' && <><Select label="Kategori" value={params.get('category') ?? ''} onChange={(x) => set('category', x.target.value)}><option value="">Hepsi</option><option value="programmer">Programcı</option><option value="designer">Tasarımcı</option></Select><Select label="Fakülte" value={params.get('facultyId') ?? ''} onChange={(x) => set('facultyId', x.target.value)}><option value="">Hepsi</option>{faculties.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select><Select label="Sınıf" value={params.get('classYear') ?? ''} onChange={(x) => set('classYear', x.target.value)}><option value="">Hepsi</option><option value="0">Hazırlık</option>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}. sınıf</option>)}</Select></>}</div>
    <Downloads url={url} qs={suffix} />{q.isPending ? <Loading /> : q.error ? <Failure error={q.error} retry={q.refetch} /> : <Tables tables={q.data} />}</>;
}
export function YearsPage() {
  const q = useQuery({ queryKey: ['years'], queryFn: () => get<ReportTable[]>('/reports/years') });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <div className="wrap"><h1>Yılları karşılaştır</h1>{!q.data.length ? <Empty title="Karşılaştırılacak etkinlik yok"><p>Bu sayfa, organizatörü olduğun etkinlikleri karşılaştırır.</p></Empty> : <><Downloads url="/reports/years" /><Tables tables={q.data} /></>}</div>;
}
