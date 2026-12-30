import { APPLICATION_STATUS, type ApplicationDetail, type ApplicationRow, CATEGORIES, CLASS_YEARS, type GithubSummary, INVITATION_STATUS, type ManagedEvent, type Page, type SelectionPreview } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, errorText, get, queryClient } from '../lib/api';
import { formatDate, formatDateTime } from '../lib/format';
import { anyShape, Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Confirm, Empty, Failure, Loading, Pager, toast } from '../ui/parts';
import { EMAIL_KIND, EMAIL_STATUS } from './emails';

const EMPTY = { search: '', status: '', category: '', classYear: '', review: '', repeat: '', sort: 'created_at' };
export function ApplicationsTab({ e }: { e: ManagedEvent }) {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const d = useDeferredValue(filter);
  const qs = new URLSearchParams(Object.entries(d).filter(([, v]) => v));
  const q = useQuery({ queryKey: ['applications', e.id, qs.toString(), page], queryFn: () => get<Page<ApplicationRow>>(`/events/${e.id}/applications?${qs}&page=${page}`), placeholderData: (p) => p });
  const open = params.get('basvuru');
  if (open) return <Detail e={e} id={open} onBack={() => setParams({ bolum: 'basvurular' })} />;
  const set = (p: Partial<typeof filter>) => { setFilter((f) => ({ ...f, ...p })); setPage(1); };
  return (
    <>
      <div className="grid"><Field label="Ad, numara veya e-posta ara" type="search" value={filter.search} onChange={(x) => set({ search: x.target.value })} />
        <Select label="Durum" value={filter.status} onChange={(x) => set({ status: x.target.value })}><option value="">Hepsi</option>{Object.entries(APPLICATION_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select label="Kategori" value={filter.category} onChange={(x) => set({ category: x.target.value })}><option value="">Hepsi</option>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select label="Sınıf" value={filter.classYear} onChange={(x) => set({ classYear: x.target.value })}><option value="">Hepsi</option>{Object.entries(CLASS_YEARS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select label="Puanım" value={filter.review} onChange={(x) => set({ review: x.target.value })}><option value="">Hepsi</option><option value="missing">Puan vermediklerim</option><option value="mine">Puan verdiklerim</option></Select>
        <Select label="Sıralama" value={filter.sort} onChange={(x) => set({ sort: x.target.value })}><option value="created_at">En yeni</option><option value="full_name">Ada göre</option><option value="gpa">Not ortalamasına göre</option></Select></div>
      <div className="row row-between"><Check label="Yalnızca daha önce reddedilenler" checked={!!filter.repeat} onChange={(x) => set({ repeat: x.target.checked ? 'yes' : '' })} /><a className="btn" href={`/api/events/${e.id}/applications-export?${qs}`}>Listeyi CSV indir</a></div>
      {q.isPending ? <Loading /> : q.error ? <Failure error={q.error} retry={q.refetch} /> : !q.data.items.length ? <Empty title="Bu ölçütlere uyan başvuru yok" /> : <>
        <div className="table-wrap"><table><thead><tr><th>Aday</th><th>Öğrenim</th><th>Ortalama</th><th>Kategori</th><th>Durum</th><th>Puanlama</th></tr></thead><tbody>{q.data.items.map((a) => <tr key={a.id}>
          <td><button className="link strong" onClick={() => setParams({ bolum: 'basvurular', basvuru: a.id })}>{a.fullName}</button><small>{a.studentNo}{a.previouslyRejected && ', yeniden başvuruyor'}</small></td><td>{a.department}<small>{CLASS_YEARS[a.classYear]}</small></td><td>{a.gpa.toFixed(2).replace('.', ',')}</td><td>{CATEGORIES[a.category]}</td>
          <td>{APPLICATION_STATUS[a.status]}<small>{a.invitation ? INVITATION_STATUS[a.invitation] : a.verified ? 'Öğrenci onaylı' : 'Öğrenci onayı bekliyor'}</small></td><td>{a.reviewCount} puan<small>{a.reviewedByMe ? 'Puan verdin' : 'Puan vermedin'}</small></td></tr>)}</tbody></table></div>
        <Pager {...q.data} onPage={setPage} /></>}
    </>
  );
}

function Detail({ e, id, onBack }: { e: ManagedEvent; id: string; onBack: () => void }) {
  const base = `/events/${e.id}/applications/${id}`;
  const q = useQuery({ queryKey: ['application', id], queryFn: () => get<ApplicationDetail>(base), refetchOnWindowFocus: false });
  const [target, setTarget] = useState<'accepted' | 'waitlisted' | 'rejected' | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const a = q.data;
  const refresh = () => Promise.all([q.refetch(), queryClient.invalidateQueries({ queryKey: ['applications', e.id] })]);
  const verify = async (verified: boolean) => { try { await api('PUT', `${base}/verification`, { verified, version: a.version }); await refresh(); toast(verified ? 'Öğrenci durumu onaylandı' : 'Onay kaldırıldı'); } catch (err) { toast(errorText(err), true); } };
  const text = { accepted: ['Adayı kabul et', 'Adaya kabul e-postası gider ve katılımını onaylaması istenir.', 'Kabul et'], waitlisted: ['Yedek listeye al', 'Adaya yedek listede olduğu bildirilir.', 'Yedeğe al'], rejected: ['Başvuruyu reddet', a.status === 'accepted' ? 'Adayın daveti ve katılımcı yetkisi iptal edilir, sonuç e-postası gider. Ayar açıksa boşalan yere sıradaki yedek davet edilir.' : 'Adaya sonuç e-postası gider.', 'Reddet'] } as const;
  const can = e.status === 'published' && a.status !== 'withdrawn';
  return (
    <>
      <button className="btn" onClick={onBack}>Listeye dön</button>
      <div className="split app-detail"><div>
        <h2>{a.fullName}</h2><p>{APPLICATION_STATUS[a.status]}{a.invitation && `. ${INVITATION_STATUS[a.invitation]}${a.invitation === 'pending' ? `, son tarih ${formatDateTime(a.respondBy)}` : ''}`}</p>
        {a.previouslyRejected && <p className="banner">Bu aday önceki bir etkinlikte reddedildi. Öncelik puanına eklendi.</p>}
        <dl className="facts"><dt>Öğrenci no</dt><dd>{a.studentNo}</dd><dt>E-posta</dt><dd>{a.email}</dd><dt>Telefon</dt><dd>{a.phone}</dd><dt>Bölüm</dt><dd>{a.department}, {a.faculty}</dd><dt>Sınıf</dt><dd>{CLASS_YEARS[a.classYear]}</dd><dt>Not ortalaması</dt><dd>{a.gpa.toFixed(2).replace('.', ',')}</dd><dt>Kategori</dt><dd>{CATEGORIES[a.category]}</dd><dt>Başvuru zamanı</dt><dd>{formatDateTime(a.createdAt)}</dd></dl>
        <h2>Transkript ve öğrenci durumu</h2><p>{a.verified ? 'Öğrenci durumu onaylandı.' : 'Kabul edebilmek için transkripti incele ve öğrenci durumunu onayla.'}</p><div className="row"><a className="btn" href={`/api${base}/transcript`}>Transkripti indir</a>{e.status !== 'archived' && a.status !== 'accepted' && <button className="btn" onClick={() => verify(!a.verified)}>{a.verified ? 'Onayı kaldır' : 'BAÜN öğrencisi olduğunu onayla'}</button>}</div>
        <h2>Yanıtlar</h2>{a.answers.length ? a.answers.map((x) => <div key={x.label} className="answer"><b>{x.label}</b><p>{/^https?:\/\//.test(x.value) ? <a href={x.value} target="_blank" rel="noopener noreferrer nofollow">{x.value}</a> : x.value}</p></div>) : <p>İsteğe bağlı sorular yanıtlanmamış.</p>}
        {a.githubUrl && <Github base={base} />}
      </div><div>
        <ReviewForm key={JSON.stringify(a.reviews.find((r) => r.mine)?.scores)} a={a} base={base} editable={e.status !== 'archived' && (a.status === 'submitted' || a.status === 'waitlisted')} onSaved={refresh} />
        <h2>Diğer puanlar</h2>{a.hiddenReviews > 0 && <p>{a.hiddenReviews} organizatör puan verdi. Kendi puanını kaydedince görebilirsin.</p>}
        <ul className="lines">{a.reviews.filter((r) => !r.mine).map((r) => <li key={r.reviewer}><b>{r.reviewer}</b><span>{r.total} / 100</span></li>)}</ul>{!a.hiddenReviews && !a.reviews.some((r) => !r.mine) && <p>Başka organizatör henüz puan vermedi.</p>}<p>Öncelik puanı: {a.bonus}</p>
        <h2>Manuel karar</h2><p>Puan sıralamasından bağımsız karar için gerekçe yazman gerekir.</p><div className="row">{(['accepted', 'waitlisted', 'rejected'] as const).filter((s) => s !== a.status).map((s) => <button key={s} className="btn" disabled={!can} onClick={() => setTarget(s)}>{text[s][2]}</button>)}</div>
        {a.decisions.length > 0 && <><h2>Karar geçmişi</h2><ul className="lines">{a.decisions.map((x, i) => <li key={i}><div><b>{APPLICATION_STATUS[x.to]}</b><span>{x.reason}</span></div><span>{x.by ?? 'Sistem'}, {formatDateTime(x.at)}</span></li>)}</ul></>}
        {a.emails.length > 0 && <><h2>E-postalar</h2><ul className="lines">{a.emails.map((m) => <li key={m.id}><span>{EMAIL_KIND[m.templateKey] ?? m.templateKey}</span><span>{EMAIL_STATUS[m.status as keyof typeof EMAIL_STATUS]}</span></li>)}</ul></>}
      </div></div>
      {target && <Confirm title={text[target][0]} action={text[target][2]} danger={target === 'rejected'} needsReason onClose={() => setTarget(null)} onConfirm={async (reason) => { await api('POST', `${base}/decision`, { status: target, reason }); await refresh(); toast('Karar kaydedildi'); }}><p>{text[target][1]}</p></Confirm>}
    </>
  );
}
function ReviewForm({ a, base, editable, onSaved }: { a: ApplicationDetail; base: string; editable: boolean; onSaved: () => Promise<unknown> }) {
  const mine = a.reviews.find((r) => r.mine);
  const f = useForm({ scores: Object.fromEntries(a.criteria.map((c) => [c.id, String(mine?.scores[c.id] ?? '')])) as Record<string, string>, privateNote: mine?.privateNote ?? '' }, anyShape, async () => {
    const scores = Object.fromEntries(Object.entries(f.values.scores).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, Number(v.replace(',', '.'))]));
    await api('PUT', `${base}/review`, { scores, privateNote: f.values.privateNote }); await onSaved(); toast('Puanın kaydedildi');
  });
  if (!a.criteria.length) return <><h2>Puanın</h2><p>Önce “Puanlama ayarları” bölümünden kriter ekle.</p></>;
  return <form onSubmit={(ev) => { if (Object.values(f.values.scores).some((v) => v.trim() !== '' && Number.isNaN(Number(v.replace(',', '.'))))) { ev.preventDefault(); f.setFailure('Puanlara yalnızca sayı yaz.'); return; } void f.submit(ev); }} noValidate><fieldset disabled={!editable}><h2>{mine ? `Puanın: ${mine.total} / 100` : 'Puanın'}</h2>
    {a.criteria.map((c) => <Field key={c.id} label={`${c.name} (%${c.weight})`} hint={`${c.minScore} ile ${c.maxScore} arası`} inputMode="decimal" value={f.values.scores[c.id]} error={f.errors[`scores.${c.id}`]} onChange={(x) => f.setValues((v) => ({ ...v, scores: { ...v.scores, [c.id]: x.target.value } }))} />)}
    <TextArea label="Özel notun" hint="Yalnızca sen görürsün." {...f.field('privateNote')} /><FormError>{f.failure}</FormError>{editable && <button className="btn btn-main" disabled={f.busy}>Puanı kaydet</button>}</fieldset></form>;
}
function Github({ base }: { base: string }) {
  const q = useQuery({ queryKey: ['github', base], queryFn: () => get<GithubSummary>(`${base}/github`), staleTime: 600_000 });
  const g = q.data;
  return <><h2>GitHub özeti</h2>{q.isPending ? <p>GitHub’dan alınıyor</p> : q.error || g?.state === 'unavailable' ? <p>GitHub şu anda yanıt vermiyor. Değerlendirmeye profil bağlantısıyla devam edebilirsin. <button className="btn" onClick={() => q.refetch()}>Tekrar dene</button></p> : g?.state === 'not_found' ? <p>Bu adla bir GitHub hesabı yok.</p> : g?.state === 'invalid' ? <p>Adres bir GitHub profiline ait değil.</p> : <><p>{g!.publicRepos} açık depo, {formatDate(g!.since!, { year: 'numeric' })} yılından beri üye.{g!.languages!.length > 0 && ` En çok: ${g!.languages!.join(', ')}.`}</p><ul className="lines">{g!.recent!.map((r) => <li key={r.name}><div><a href={r.url} target="_blank" rel="noopener noreferrer nofollow">{r.name}</a><span>{r.description}</span></div><span>{r.language}</span></li>)}</ul></>}</>;
}

const PROPOSED = { accepted: 'Asil', waitlisted: 'Yedek', rejected: 'Kabul edilmeyecek' };
export function SelectionTab({ e }: { e: ManagedEvent }) {
  const [, setParams] = useSearchParams();
  const [asking, setAsking] = useState(false);
  const q = useQuery({ queryKey: ['selection', e.id], queryFn: () => get<SelectionPreview>(`/events/${e.id}/selection`), staleTime: 0 });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const all = q.data.categories.flatMap((c) => c.ranked);
  const count = (p: string) => all.filter((r) => r.proposed === p).length;
  const closed = !!e.applicationEndsAt && Date.parse(e.applicationEndsAt) <= Date.now();
  const show = (id: string) => setParams({ bolum: 'basvurular', basvuru: id });
  return (
    <>
      <p>Bu bir ön izleme. Sen uygulayana kadar kimseye e-posta gitmez. Eşit puanda sırayla değerlendirme ortalaması, not ortalaması ve başvuru zamanı belirleyicidir.</p>
      {q.data.blocked.length > 0 && <div className="panel"><b>{q.data.blocked.length} başvuru sıralamaya girmedi</b><ul className="lines">{q.data.blocked.map((b) => <li key={b.id}><button className="link strong" onClick={() => show(b.id)}>{b.fullName}</button><span>{b.reason}</span></li>)}</ul></div>}
      {q.data.categories.map((c) => <section key={c.category}><h2>{CATEGORIES[c.category]}: {c.taken} / {c.quota} yer dolu</h2>{!c.ranked.length ? <p>Sıralanacak başvuru yok.</p> : <div className="table-wrap"><table><thead><tr><th>Sıra</th><th>Aday</th><th>Ortalama</th><th>Öncelik</th><th>Toplam</th><th>Öneri</th></tr></thead><tbody>{c.ranked.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td><button className="link strong" onClick={() => show(r.id)}>{r.fullName}</button><small>{CLASS_YEARS[r.classYear]}{r.previouslyRejected && ', yeniden başvuruyor'}, {r.reviewCount} puan</small></td><td>{String(r.average).replace('.', ',')}</td><td>{String(r.bonus).replace('.', ',')}</td><td><b>{String(r.final).replace('.', ',')}</b></td><td><span className={r.proposed === 'accepted' ? 'tag tag-published' : 'tag'}>{PROPOSED[r.proposed]}</span></td></tr>)}</tbody></table></div>}</section>)}
      {all.length > 0 && e.status === 'published' && <><button className="btn btn-main" disabled={!closed} onClick={() => setAsking(true)}>Seçimi uygula</button>{!closed && <p className="note">Başvuru süresi {formatDateTime(e.applicationEndsAt)} tarihinde bitince uygulanabilir.</p>}</>}
      {asking && <Confirm title="Seçimi uygula" action="Uygula ve e-postaları gönder" onClose={() => { setAsking(false); void q.refetch(); }} onConfirm={async () => { await api('POST', `/events/${e.id}/selection`, { token: q.data.token }); await queryClient.invalidateQueries({ queryKey: ['applications', e.id] }); toast('Seçim uygulandı, e-postalar sıraya alındı'); }}><p>{count('accepted')} kişi kabul edilecek, {count('waitlisted')} kişi yedek listeye alınacak, {count('rejected')} kişiye olumsuz sonuç bildirilecek.</p></Confirm>}
    </>
  );
}
