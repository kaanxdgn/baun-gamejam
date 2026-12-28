import type { Notice, Page } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, get, queryClient } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Empty, Failure, Loading, Pager } from '../ui/parts';

export function Notices() {
  const [page, setPage] = useState(1);
  const [unread, setUnread] = useState(false);
  const q = useQuery({ queryKey: ['notices', page, unread], queryFn: () => get<Page<Notice> & { unread: number }>(`/notifications?page=${page}&unread=${unread ? 1 : 0}`), placeholderData: (p) => p });
  const read = async (ids?: string[]) => { await api('POST', '/notifications/read', { ids }); await queryClient.invalidateQueries({ queryKey: ['notices'] }); await queryClient.invalidateQueries({ queryKey: ['unread'] }); };
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return (
    <div className="wrap wrap-text"><div className="row row-between"><h1>Bildirimler</h1>{q.data.unread > 0 && <button className="btn" onClick={() => read()}>Hepsini okundu say</button>}</div>
      <nav className="tabs" aria-label="Bildirim süzgeci">{([[false, 'Hepsi'], [true, `Okunmamış (${q.data.unread})`]] as const).map(([v, l]) => <button key={l} aria-current={unread === v ? 'page' : undefined} onClick={() => { setUnread(v); setPage(1); }}>{l}</button>)}</nav>
      {!q.data.items.length ? <Empty title={unread ? 'Okunmamış bildirimin yok' : 'Henüz bildirimin yok'} /> : <ul className="notices">{q.data.items.map((n) => <li key={n.id} className={n.read ? undefined : 'unread'}>
        <div>{n.link ? <Link to={n.link} onClick={() => { if (!n.read) void read([n.id]); }}><b>{n.title}</b></Link> : <b>{n.title}</b>}{!n.read && <span className="sr"> (okunmadı)</span>}{n.body && <p className="pre">{n.body}</p>}<small>{n.event && `${n.event}, `}{formatDateTime(n.createdAt)}</small></div>
        {!n.read && <button className="btn" aria-label={`${n.title}: okundu say`} onClick={() => read([n.id])}>Okundu say</button>}</li>)}</ul>}
      {q.data.total > q.data.pageSize && <Pager {...q.data} onPage={setPage} />}</div>
  );
}
