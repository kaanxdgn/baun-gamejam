import { APPLICATION_STATUS, INVITATION_STATUS, type MyApplication } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, get, reloadMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Confirm, Failure, toast } from '../ui/parts';

type Ask = { app: MyApplication; kind: 'accept' | 'decline' | 'withdraw' };
const TEXT = {
  accept: ['Katılımını onayla', 'Etkinlikteki yerin ayrılır ve katılımcı ekranların açılır.', 'Katılıyorum', 'Katılımın onaylandı'],
  decline: ['Daveti reddet', 'Yerin yedek listedeki bir adaya geçer. Bu karar geri alınamaz.', 'Katılmayacağım', 'Davet reddedildi'],
  withdraw: ['Başvuruyu geri çek', 'Başvuru süresi bitmediyse daha sonra yeniden gönderebilirsin.', 'Geri çek', 'Başvurun geri çekildi'],
} as const;

export function MyApplications() {
  const q = useQuery({ queryKey: ['my-applications'], queryFn: () => get<MyApplication[]>('/my-applications') });
  const [ask, setAsk] = useState<Ask | null>(null);
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  if (!q.data?.length) return null;
  async function run({ app, kind }: Ask) {
    if (kind === 'withdraw') await api('DELETE', `/events/${app.eventId}/my-application`); else await api('POST', `/events/${app.eventId}/my-invitation`, { accept: kind === 'accept' });
    await Promise.all([q.refetch(), reloadMe()]); toast(TEXT[kind][3]);
  }
  return (
    <section><h2>Başvurularım</h2>
      {q.data.map((a) => {
        const waiting = a.invitation?.status === 'pending' && !a.archived;
        return <div key={a.id} className={waiting ? 'panel panel-strong' : 'panel'}>
          <div className="row row-between"><b><Link to={`/etkinlik/${a.eventSlug}`}>{a.eventName}</Link></b><span>{a.status === 'withdrawn' && a.invitation ? INVITATION_STATUS[a.invitation.status] : APPLICATION_STATUS[a.status]}</span></div>
          {waiting && <><p>Kabul edildin. Yerini korumak için {formatDateTime(a.invitation!.respondBy)} tarihine kadar yanıt ver.</p><div className="row"><button className="btn btn-main" onClick={() => setAsk({ app: a, kind: 'accept' })}>Katılımımı onayla</button><button className="btn" onClick={() => setAsk({ app: a, kind: 'decline' })}>Daveti reddet</button></div></>}
          {a.status === 'accepted' && a.invitation?.status === 'confirmed' && <p>Katılımını onayladın.</p>}
          <div className="row">{a.canEdit && <Link className="btn" to={`/etkinlik/${a.eventSlug}/basvuru`}>{a.status === 'withdrawn' ? 'Yeniden başvur' : 'Başvuruyu düzenle'}</Link>}<a className="btn" href={`/api/events/${a.eventId}/my-application/transcript`}>Transkriptimi indir</a>{!a.archived && (a.status === 'submitted' || a.status === 'waitlisted') && <button className="btn" onClick={() => setAsk({ app: a, kind: 'withdraw' })}>Geri çek</button>}</div>
        </div>;
      })}
      {ask && <Confirm title={TEXT[ask.kind][0]} action={TEXT[ask.kind][2]} danger={ask.kind !== 'accept'} onClose={() => setAsk(null)} onConfirm={() => run(ask)}><p>{TEXT[ask.kind][1]}</p></Confirm>}
    </section>
  );
}
