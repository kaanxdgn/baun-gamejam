import { allocateSchema, type Budget, budgetCategorySchema, type BudgetEntry, budgetEntrySchema, type Catering, cateringSchema, type Equipment, equipmentSchema, type ManagedEvent, type OrganizerTask, organizerTaskSchema, type Resources, type Sponsor, sponsorSchema, TASK_STATUS, type TaskStatus, type Workspace, workspaceSchema } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { api, errorText, get, queryClient } from '../lib/api';
import { formatDate, formatDateTime, formatMoney } from '../lib/format';
import { Field, FormError, Select, TextArea, TimeField, useForm } from '../ui/form';
import { Confirm, Failure, Loading, toast } from '../ui/parts';
import { Locked } from './event-jam';

type E = { e: ManagedEvent };
const tl = (n: number) => String(n).replace('.', ',');
const Actions = ({ f, text, onClose }: { f: { busy: boolean; failure: string }; text: string; onClose: () => void }) => <><FormError>{f.failure}</FormError><div className="row"><button className="btn btn-main" disabled={f.busy}>{text}</button><button type="button" className="btn" onClick={onClose}>Vazgeç</button></div></>;
/** Silme onayı ve kaydet/düzenle durumunu ortak yönetir. */
function useEditor<T extends { id: string }>(refetch: () => Promise<unknown>) {
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [removing, setRemoving] = useState<{ url: string; name: string } | null>(null);
  const dialog = removing && <Confirm title="Sil" action="Sil" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', removing.url); await refetch(); toast('Silindi'); }}><p>“{removing.name}” silinecek. Bu işlem geri alınamaz.</p></Confirm>;
  return { editing: editing === 'new' ? null : editing, open: editing !== null, key: editing === 'new' ? 'yeni' : editing?.id, add: () => setEditing('new'), edit: setEditing, close: () => setEditing(null), done: async () => { await refetch(); setEditing(null); toast('Kaydedildi'); }, remove: (url: string, name: string) => setRemoving({ url, name }), dialog };
}
const save = (editing: { id: string } | null, url: string, d: unknown) => api(editing ? 'PUT' : 'POST', editing ? `${url}/${editing.id}` : url, d);
type FormProps<T> = { url: string; row: T | null; onDone: () => Promise<void>; onClose: () => void };
const Head = ({ title, open, onAdd, action }: { title: string; open: boolean; onAdd: () => void; action: string }) => <div className="row row-between section-head"><h2>{title}</h2>{!open && <button className="btn" onClick={onAdd}>{action}</button>}</div>;
const Buttons = ({ name, onEdit, onRemove, children }: { name: string; onEdit: () => void; onRemove: () => void; children?: ReactNode }) => <div className="row">{children}<button className="btn" aria-label={`${name}: düzenle`} onClick={onEdit}>Düzenle</button><button className="btn" aria-label={`${name}: sil`} onClick={onRemove}>Sil</button></div>;

export function BudgetTab({ e }: E) {
  const base = `/events/${e.id}`;
  const b = useQuery({ queryKey: ['budget', e.id], queryFn: () => get<Budget>(`${base}/budget`) });
  const s = useQuery({ queryKey: ['sponsors', e.id], queryFn: () => get<Sponsor[]>(`${base}/sponsors`) });
  const reload = () => Promise.all([b.refetch(), s.refetch(), queryClient.invalidateQueries({ queryKey: ['public-event'] })]);
  const se = useEditor<Sponsor>(reload), ce = useEditor<Budget['categories'][number]>(reload), ee = useEditor<BudgetEntry>(reload);
  if (b.isPending || s.isPending) return <Loading />;
  if (b.error || s.error) return <Failure error={b.error ?? s.error} retry={reload} />;
  const d = b.data;
  return <Locked e={e}>
    <dl className="sums"><div><dt>Gelir</dt><dd>{formatMoney(d.income)}</dd></div><div><dt>Gider</dt><dd>{formatMoney(d.expense)}</dd></div><div><dt>Kalan</dt><dd className={d.balance < 0 ? 'note-error' : undefined}>{formatMoney(d.balance)}</dd></div></dl>
    <p>Gidere onaylanan eğitmen hakedişleri dahildir: {formatMoney(d.instructors.approved)} ({formatMoney(d.instructors.paid)} ödendi).{d.instructors.estimated > 0 && ` Onay bekleyen eğitimler için yaklaşık ${formatMoney(d.instructors.estimated)} daha gerekecek.`} <Link to={`/panel/etkinlik/${e.id}?bolum=ucretler`}>Ücretleri aç</Link></p>
    <Head title="Sponsorlar" open={se.open} onAdd={se.add} action="Sponsor ekle" />{se.open && <SponsorForm key={se.key} url={`${base}/sponsors`} row={se.editing} onDone={se.done} onClose={se.close} />}
    {!s.data.length ? <p>Henüz sponsor yok. Eklediğin sponsorlar etkinlik sayfasında görünür.</p> : <ul className="lines">{s.data.map((x) => <li key={x.id}>{x.logoUrl && <img className="team-logo" src={x.logoUrl} alt="" />}<div><b>{x.name}</b><span>{x.tier}{x.inKind && `. Ayni destek: ${x.inKind}`}</span></div><span>{x.cash > 0 && `${formatMoney(x.received)} / ${formatMoney(x.cash)} alındı`}</span><Buttons name={x.name} onEdit={() => se.edit(x)} onRemove={() => se.remove(`${base}/sponsors/${x.id}`, x.name)} /></li>)}</ul>}
    <Head title="Harcama kategorileri" open={ce.open} onAdd={ce.add} action="Kategori ekle" />{ce.open && <CategoryForm key={ce.key} url={`${base}/budget-categories`} row={ce.editing} onDone={ce.done} onClose={ce.close} />}
    <ul className="lines">{d.categories.map((c) => <li key={c.id}><div><b>{c.name}</b><span className={c.planned > 0 && c.spent > c.planned ? 'note-error' : undefined}>{formatMoney(c.spent)} harcandı, {formatMoney(c.planned)} planlandı</span>{c.planned > 0 && <progress max={c.planned} value={Math.min(c.spent, c.planned)} aria-label={`${c.name} harcama oranı`} />}</div><Buttons name={c.name} onEdit={() => ce.edit(c)} onRemove={() => ce.remove(`${base}/budget-categories/${c.id}`, c.name)} /></li>)}</ul>
    <Head title="Gelir ve giderler" open={ee.open} onAdd={ee.add} action="Kayıt ekle" />{ee.open && <EntryForm key={ee.key} url={`${base}/budget-entries`} row={ee.editing} b={d} sponsors={s.data} onDone={ee.done} onClose={ee.close} />}
    {!d.entries.length ? <p>Henüz kayıt yok.</p> : <div className="table-wrap"><table><thead><tr><th>Tarih</th><th>Açıklama</th><th>Tutar</th><th><span className="sr">İşlemler</span></th></tr></thead><tbody>{d.entries.map((x) => <tr key={x.id}><td>{formatDate(`${x.occurredOn}T12:00:00+03:00`)}</td><td><b>{x.description}</b><small>{x.sponsor ?? x.category ?? 'Kategorisiz'}, {x.createdBy}</small></td><td className="num">{x.direction === 'income' ? '+' : '−'}{formatMoney(x.amount)}</td><td><Buttons name={x.description} onEdit={() => ee.edit(x)} onRemove={() => ee.remove(`${base}/budget-entries/${x.id}`, x.description)} /></td></tr>)}</tbody></table></div>}
    {se.dialog}{ce.dialog}{ee.dialog}</Locked>;
}
function SponsorForm({ url, row, onDone, onClose }: FormProps<Sponsor>) {
  const [logo, setLogo] = useState<File | null>(null);
  const f = useForm({ name: row?.name ?? '', website: row?.website ?? '', tier: row?.tier ?? '', cash: tl(row?.cash ?? 0), inKind: row?.inKind ?? '' }, sponsorSchema, async (d) => {
    const { id } = await api<{ id: string }>(row ? 'PUT' : 'POST', row ? `${url}/${row.id}` : url, d);
    if (logo) { const form = new FormData(); form.append('image', logo); try { await api('POST', `${url}/${id}/logo`, form); } catch (x) { toast(`Sponsor kaydedildi, logo yüklenemedi: ${errorText(x)}`, true); } }
    await onDone();
  });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Sponsor adı" {...f.field('name')} /><Field label="Kategori" placeholder="Örnek: Ana sponsor" {...f.field('tier')} /><Field label="Web sitesi" type="url" placeholder="https://" {...f.field('website')} /><Field label="Nakdi destek (TL)" inputMode="decimal" hint="Söz verilen tutar. Alınan parayı gelir olarak ayrıca kaydet." {...f.field('cash')} /><Field label="Ayni destek" placeholder="Örnek: beş dizüstü bilgisayar" {...f.field('inKind')} /><Field label="Logo" type="file" accept="image/jpeg,image/png,image/webp" onChange={(x) => setLogo(x.target.files?.[0] ?? null)} /></div><Actions f={f} text="Sponsoru kaydet" onClose={onClose} /></form>;
}
function CategoryForm({ url, row, onDone, onClose }: FormProps<Budget['categories'][number]>) {
  const f = useForm({ name: row?.name ?? '', planned: tl(row?.planned ?? 0) }, budgetCategorySchema, async (d) => { await save(row, url, d); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Kategori adı" {...f.field('name')} /><Field label="Planlanan tutar (TL)" inputMode="decimal" {...f.field('planned')} /></div><Actions f={f} text="Kategoriyi kaydet" onClose={onClose} /></form>;
}
function EntryForm({ url, row, b, sponsors, onDone, onClose }: FormProps<BudgetEntry> & { b: Budget; sponsors: Sponsor[] }) {
  const f = useForm({ direction: row?.direction ?? ('expense' as string), categoryId: row?.categoryId ?? '', sponsorId: row?.sponsorId ?? '', amount: row ? tl(row.amount) : '', description: row?.description ?? '', occurredOn: row?.occurredOn ?? new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10) }, budgetEntrySchema, async (d) => { await save(row, url, d); await onDone(); });
  const income = f.values.direction === 'income';
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Select label="Tür" value={f.values.direction} onChange={(x) => f.setValues((v) => ({ ...v, direction: x.target.value, sponsorId: '', categoryId: '' }))}><option value="expense">Gider</option><option value="income">Gelir</option></Select><Field label="Tutar (TL)" inputMode="decimal" {...f.field('amount')} /><Field label="Açıklama" {...f.field('description')} /><Field label="Tarih" type="date" {...f.field('occurredOn')} />
    {income ? <Select label="Sponsor" {...f.field('sponsorId')}><option value="">Sponsordan değil</option>{sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select> : <Select label="Kategori" {...f.field('categoryId')}><option value="">Kategorisiz</option>{b.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</div><Actions f={f} text="Kaydı kaydet" onClose={onClose} /></form>;
}

export function ResourcesTab({ e }: E) {
  const base = `/events/${e.id}/resources`;
  const q = useQuery({ queryKey: ['resources', e.id], queryFn: () => get<Resources>(base) });
  const te = useEditor<OrganizerTask>(q.refetch), we = useEditor<Workspace>(q.refetch), qe = useEditor<Equipment>(q.refetch), fe = useEditor<Catering>(q.refetch);
  const [giving, setGiving] = useState<Equipment | null>(null);
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  const r = q.data;
  const run = async (fn: () => Promise<unknown>, text: string) => { try { await fn(); await q.refetch(); toast(text); } catch (x) { toast(errorText(x), true); } };
  return <Locked e={e}>
    <Head title="Organizatör görevleri" open={te.open} onAdd={te.add} action="Görev ekle" />{te.open && <TaskForm key={te.key} url={`${base}/organizer-tasks`} row={te.editing} r={r} onDone={te.done} onClose={te.close} />}
    {!r.tasks.length ? <p>Henüz görev yok.</p> : <ul className="lines">{r.tasks.map((t) => <li key={t.id}><div><b>{t.title}</b><span>{t.assignee ?? 'Sorumlusu yok'}{t.dueAt && `, ${formatDateTime(t.dueAt)}`}</span>{t.overdue && <span className="note-error">Gecikti</span>}</div><Buttons name={t.title} onEdit={() => te.edit(t)} onRemove={() => te.remove(`${base}/organizer-tasks/${t.id}`, t.title)}><select aria-label={`${t.title} durumu`} value={t.status} onChange={(x) => run(() => api('PUT', `${base}/organizer-tasks/${t.id}`, { ...t, status: x.target.value as TaskStatus }), 'Görev durumu değişti')}>{Object.entries(TASK_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Buttons></li>)}</ul>}
    <Head title="Çalışma alanları" open={we.open} onAdd={we.add} action="Alan ekle" />{we.open && <WorkspaceForm key={we.key} url={`${base}/workspaces`} row={we.editing} r={r} onDone={we.done} onClose={we.close} />}
    {!r.workspaces.length ? <p>Henüz çalışma alanı yok.</p> : <ul className="lines">{r.workspaces.map((w) => <li key={w.id}><div><b>{w.name}</b><span>{w.capacity && `${w.capacity} kişilik. `}{w.team ? `${w.team} takımının` : 'Boş'}</span></div><Buttons name={w.name} onEdit={() => we.edit(w)} onRemove={() => we.remove(`${base}/workspaces/${w.id}`, w.name)} /></li>)}</ul>}
    <Head title="Bilgisayar ve ekipman" open={qe.open} onAdd={qe.add} action="Ekipman ekle" />{qe.open && <EquipmentForm key={qe.key} url={`${base}/equipment`} row={qe.editing} onDone={qe.done} onClose={qe.close} />}
    {!r.equipment.length ? <p>Henüz ekipman yok.</p> : <ul className="lines">{r.equipment.map((x) => <li key={x.id}><div><b>{x.name}{x.serialNo && ` (${x.serialNo})`}</b><span>{x.holder ? `${x.holder}, ${formatDateTime(x.since)} tarihinden beri` : 'Boşta'}{x.notes && `. ${x.notes}`}</span>{x.history.length > 0 && <details><summary>Geçmiş</summary>{x.history.map((h, i) => <p key={i}>{h.holder}: {formatDateTime(h.from)} ile {formatDateTime(h.to)} arası</p>)}</details>}</div><Buttons name={`${x.name} ${x.serialNo ?? ''}`} onEdit={() => qe.edit(x)} onRemove={() => qe.remove(`${base}/equipment/${x.id}`, x.name)}>{x.holder ? <button className="btn" onClick={() => run(() => api('POST', `${base}/equipment/${x.id}/return`), 'Ekipman geri alındı')}>Geri alındı</button> : <button className="btn" onClick={() => setGiving(x)}>Teslim et</button>}</Buttons></li>)}</ul>}
    {giving && <GiveForm key={giving.id} url={`${base}/equipment/${giving.id}/allocate`} item={giving} r={r} onDone={async () => { await q.refetch(); setGiving(null); toast('Ekipman teslim edildi'); }} onClose={() => setGiving(null)} />}
    <Head title="Yemek ve ikram" open={fe.open} onAdd={fe.add} action="Öğün ekle" />{fe.open && <CateringForm key={fe.key} url={`${base}/catering`} row={fe.editing} onDone={fe.done} onClose={fe.close} />}
    {!r.catering.length ? <p>Henüz plan yok. Eklediğin öğünleri katılımcılar yarışma sayfasında görür.</p> : <ul className="lines">{r.catering.map((c) => <li key={c.id}><div><b>{c.title}</b><span>{formatDateTime(c.servedAt)}, {c.headcount} kişilik{c.notes && `. ${c.notes}`}</span></div><Buttons name={c.title} onEdit={() => fe.edit(c)} onRemove={() => fe.remove(`${base}/catering/${c.id}`, c.title)} /></li>)}</ul>}
    {te.dialog}{we.dialog}{qe.dialog}{fe.dialog}</Locked>;
}
const TeamOptions = ({ r }: { r: Resources }) => <>{r.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</>;
function TaskForm({ url, row, r, onDone, onClose }: FormProps<OrganizerTask> & { r: Resources }) {
  const f = useForm({ title: row?.title ?? '', description: row?.description ?? '', assigneeId: row?.assigneeId ?? '', dueAt: row?.dueAt ?? (null as string | null), status: row?.status ?? 'todo' }, organizerTaskSchema, async (d) => { await save(row, url, d); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Görev" {...f.field('title')} /><Select label="Sorumlu" {...f.field('assigneeId')}><option value="">Belirsiz</option>{r.organizers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select><TimeField label="Son tarih" value={f.values.dueAt} error={f.errors.dueAt} onChange={(dueAt) => f.setValues((v) => ({ ...v, dueAt }))} /></div><TextArea label="Açıklama" rows={2} {...f.field('description')} /><Actions f={f} text="Görevi kaydet" onClose={onClose} /></form>;
}
function WorkspaceForm({ url, row, r, onDone, onClose }: FormProps<Workspace> & { r: Resources }) {
  const f = useForm({ name: row?.name ?? '', capacity: String(row?.capacity ?? ''), teamId: row?.teamId ?? '' }, workspaceSchema, async (d) => { await save(row, url, d); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Alan adı" {...f.field('name')} /><Field label="Kapasite" inputMode="numeric" {...f.field('capacity')} /><Select label="Takım" {...f.field('teamId')}><option value="">Boş</option><TeamOptions r={r} /></Select></div><Actions f={f} text="Alanı kaydet" onClose={onClose} /></form>;
}
function EquipmentForm({ url, row, onDone, onClose }: FormProps<Equipment>) {
  const f = useForm({ name: row?.name ?? '', serialNo: row?.serialNo ?? '', notes: row?.notes ?? '' }, equipmentSchema, async (d) => { await save(row, url, d); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Ekipman" placeholder="Örnek: dizüstü bilgisayar" {...f.field('name')} /><Field label="Demirbaş numarası" {...f.field('serialNo')} /><Field label="Not" {...f.field('notes')} /></div><Actions f={f} text="Ekipmanı kaydet" onClose={onClose} /></form>;
}
function GiveForm({ url, item, r, onDone, onClose }: { url: string; item: Equipment; r: Resources; onDone: () => Promise<void>; onClose: () => void }) {
  const f = useForm({ teamId: '', workspaceId: '' }, allocateSchema, async (d) => { await api('POST', url, d); await onDone(); });
  return <form className="panel panel-strong sticky" onSubmit={f.submit} noValidate><h2>{item.name}{item.serialNo && ` (${item.serialNo})`}</h2><Select label="Kime veya nereye?" error={f.errors.teamId} value={f.values.teamId ? `t:${f.values.teamId}` : f.values.workspaceId ? `w:${f.values.workspaceId}` : ''} onChange={(x) => { const [k, id = ''] = x.target.value.split(':'); f.setValues({ teamId: k === 't' ? id : '', workspaceId: k === 'w' ? id : '' }); }}><option value="">Seç</option><optgroup label="Takımlar">{r.teams.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}</optgroup><optgroup label="Çalışma alanları">{r.workspaces.map((w) => <option key={w.id} value={`w:${w.id}`}>{w.name}</option>)}</optgroup></Select><Actions f={f} text="Teslim et" onClose={onClose} /></form>;
}
function CateringForm({ url, row, onDone, onClose }: FormProps<Catering>) {
  const f = useForm({ servedAt: row?.servedAt ?? (null as string | null), title: row?.title ?? '', headcount: String(row?.headcount ?? ''), notes: row?.notes ?? '' }, cateringSchema, async (d) => { await save(row, url, d); await onDone(); });
  return <form className="panel" onSubmit={f.submit} noValidate><div className="grid"><Field label="Öğün" placeholder="Örnek: öğle yemeği" {...f.field('title')} /><TimeField label="Saat" value={f.values.servedAt} error={f.errors.servedAt} onChange={(servedAt) => f.setValues((v) => ({ ...v, servedAt }))} /><Field label="Kişi sayısı" inputMode="numeric" {...f.field('headcount')} /><Field label="Not" {...f.field('notes')} /></div><Actions f={f} text="Öğünü kaydet" onClose={onClose} /></form>;
}
