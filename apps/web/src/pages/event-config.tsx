import { type Criterion, criteriaSchema, DEFAULT_FIELDS, type EventSettings, eventSettingsSchema, faqsSchema, FIELD_TYPES, type FieldType, fieldsSchema, FONTS, type FormField, IMAGE_SLOTS, type ImageSlot, LAYOUT_BLOCKS, type LayoutBlock, type ManagedEvent, themeSchema } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { api, errorText, get, queryClient } from '../lib/api';
import { anyShape, Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Failure, Loading, toast } from '../ui/parts';
import { EventTrack } from '../ui/track';
import { themeVars } from './home';

const move = <T,>(list: T[], i: number, by: number) => { const next = [...list]; const [x] = next.splice(i, 1); next.splice(i + by, 0, x); return next; };
const refresh = () => queryClient.invalidateQueries({ predicate: (q) => ['event', 'public-event', 'public-events', 'events'].includes(String(q.queryKey[0])) });
const Order = ({ i, n, name, onMove }: { i: number; n: number; name: string; onMove: (by: number) => void }) => <><button type="button" className="btn" disabled={i === 0} aria-label={`${name}: yukarı taşı`} onClick={() => onMove(-1)}>↑</button><button type="button" className="btn" disabled={i === n - 1} aria-label={`${name}: aşağı taşı`} onClick={() => onMove(1)}>↓</button></>;
const Locked = ({ e, children }: { e: ManagedEvent; children: ReactNode }) => <fieldset disabled={e.status === 'archived'}>{e.status === 'archived' && <p className="banner">Bu etkinlik arşivlendi, değiştirilemez.</p>}{children}</fieldset>;

const COLORS = [['colorPrimary', 'Ana renk', 'Üst alanın zemini'], ['colorAccent', 'Vurgu rengi', 'Düğmeler ve takvim'], ['colorSurface', 'Sayfa zemini', ''], ['colorText', 'Yazı rengi', 'Sayfa zemininde okunmalı']] as const;
const SLOT_LABELS: Record<ImageSlot, [string, string]> = { logo: ['Logo', 'En fazla 512 piksel genişliğe küçültülür'], cover: ['Kapak', 'Üst alanda ana rengin altında görünür'], background: ['Arka plan', 'Sayfa zemininde döşenir'] };

export function ThemeTab({ e }: { e: ManagedEvent }) {
  const { colorPrimary, colorAccent, colorSurface, colorText, fontHeading, fontBody, layout } = e.theme;
  const f = useForm({ colorPrimary, colorAccent, colorSurface, colorText, fontHeading, fontBody, layout: layout as string[] }, themeSchema, async (d) => { await api('PUT', `/events/${e.id}/theme`, d); await refresh(); toast('Tema kaydedildi'); });
  const v = f.values;
  const valid = COLORS.every(([k]) => /^#[0-9a-f]{6}$/i.test(v[k]));
  const preview = { ...e, theme: { ...e.theme, ...(valid ? v : {}), fontHeading: v.fontHeading, fontBody: v.fontBody } };
  const hidden = (Object.keys(LAYOUT_BLOCKS) as LayoutBlock[]).filter((k) => !v.layout.includes(k));
  const setLayout = (next: string[]) => f.setValues((s) => ({ ...s, layout: next }));
  return (
    <Locked e={e}>
      <div className="theme-preview" style={themeVars(preview)} aria-label="Tema ön izlemesi"><div className="lead"><div className="lead-in">{e.theme.logoUrl && <img className="lead-logo" src={e.theme.logoUrl} alt="" />}<p className="preview-title">{e.name} {e.year}</p><EventTrack event={preview} /><span className="btn btn-event">Başvur</span></div></div><div className="event"><div className="event-body"><p>Sayfa metni bu renk ve yazı tipiyle görünür. <u>Bağlantılar</u> altı çizilidir.</p></div></div></div>
      <form onSubmit={f.submit} noValidate>
        <h2>Renkler</h2><div className="grid">{COLORS.map(([k, label, hint]) => <div key={k} className="color-field"><Field label={label} hint={hint} {...f.field(k)} /><input type="color" aria-label={`${label} seçici`} value={/^#[0-9a-f]{6}$/i.test(v[k]) ? v[k] : '#000000'} onChange={(ev) => f.setValues((s) => ({ ...s, [k]: ev.target.value }))} /></div>)}</div>
        <h2>Yazı tipleri</h2><div className="grid"><Select label="Başlıklar" {...f.field('fontHeading')}>{Object.entries(FONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Select label="Metinler" {...f.field('fontBody')}>{Object.entries(FONTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        <h2>Sayfa düzeni</h2>
        <ul className="lines">{v.layout.map((k, i) => { const name = LAYOUT_BLOCKS[k as LayoutBlock]; return <li key={k}><b>{name}</b><div className="row row-end"><Order i={i} n={v.layout.length} name={name} onMove={(by) => setLayout(move(v.layout, i, by))} /><button type="button" className="btn" onClick={() => setLayout(v.layout.filter((x) => x !== k))}>Gizle</button></div></li>; })}</ul>
        {hidden.length > 0 && <div className="row add-row">{hidden.map((k) => <button type="button" key={k} className="btn" onClick={() => setLayout([...v.layout, k])}>{LAYOUT_BLOCKS[k]} bölümünü ekle</button>)}</div>}
        {f.errors.layout && <p className="note note-error">{f.errors.layout}</p>}
        <FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Temayı kaydet</button>
      </form>
      <h2>Görseller</h2><p>JPEG, PNG veya WebP, en fazla 8 MB. Seçtiğin görsel hemen kaydedilir.</p><div className="grid">{IMAGE_SLOTS.map((s) => <ImageField key={s} e={e} slot={s} />)}</div>
      <Visibility e={e} /><Faqs e={e} />
      <p><Link to={`/etkinlik/${e.slug}`}>Etkinlik sayfasına bak</Link></p>
    </Locked>
  );
}
function ImageField({ e, slot }: { e: ManagedEvent; slot: ImageSlot }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const url = e.theme[`${slot}Url`];
  const [label, hint] = SLOT_LABELS[slot];
  async function run(file: File | null) {
    setBusy(true); setError('');
    try { const body = new FormData(); if (file) body.append('image', file); await api(file ? 'POST' : 'DELETE', `/events/${e.id}/images/${slot}`, file ? body : undefined); await refresh(); toast(file ? `${label} kaydedildi` : `${label} kaldırıldı`); }
    catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  }
  return <div className="image-field">{url && <img src={url} alt={`Şu anki ${label.toLocaleLowerCase('tr')}`} />}<Field label={label} type="file" accept="image/jpeg,image/png,image/webp" hint={busy ? 'Yükleniyor' : hint} error={error} disabled={busy} onChange={(ev) => { const file = ev.target.files?.[0]; if (file) void run(file); ev.target.value = ''; }} />{url && <button type="button" className="btn" disabled={busy} onClick={() => run(null)}>{label} görselini kaldır</button>}</div>;
}
function Visibility({ e }: { e: ManagedEvent }) {
  const [v, setV] = useState(e.settings.visibility);
  const save = async (next: EventSettings['visibility']) => { const old = v; setV(next); try { await api('PUT', `/events/${e.id}/settings`, { ...e.settings, visibility: next }); await refresh(); toast('Görünürlük kaydedildi'); } catch (err) { setV(old); toast(errorText(err), true); } };
  return <><h2>Ziyaretçiler neyi görsün?</h2><Check label="Görevlilerin adları" checked={v.people} onChange={(x) => save({ ...v, people: x.target.checked })} /><Check label="Kontenjanlar" checked={v.quota} onChange={(x) => save({ ...v, quota: x.target.checked })} /><Check label="Ayrıntılı takvim bölümü" checked={v.schedule} onChange={(x) => save({ ...v, schedule: x.target.checked })} /></>;
}
function Faqs({ e }: { e: ManagedEvent }) {
  const f = useForm({ faqs: e.faqs }, faqsSchema, async (d) => { await api('PUT', `/events/${e.id}/faqs`, d); await refresh(); toast('Sorular kaydedildi'); });
  const list = f.values.faqs;
  const set = (faqs: typeof list) => f.setValues({ faqs });
  return <form onSubmit={f.submit} noValidate><h2>Sık sorulan sorular</h2>{list.map((q, i) => <div key={i} className="panel"><Field label={`Soru ${i + 1}`} value={q.question} error={f.errors[`faqs.${i}.question`]} onChange={(x) => set(list.map((y, k) => (k === i ? { ...y, question: x.target.value } : y)))} /><TextArea label="Yanıt" rows={2} value={q.answer} error={f.errors[`faqs.${i}.answer`]} onChange={(x) => set(list.map((y, k) => (k === i ? { ...y, answer: x.target.value } : y)))} /><div className="row"><Order i={i} n={list.length} name={`Soru ${i + 1}`} onMove={(by) => set(move(list, i, by))} /><button type="button" className="btn" onClick={() => set(list.filter((_, k) => k !== i))}>Sil</button></div></div>)}<FormError>{f.failure}</FormError><div className="row"><button type="button" className="btn" onClick={() => set([...list, { question: '', answer: '' }])}>Soru ekle</button><button className="btn btn-main" disabled={f.busy}>Soruları kaydet</button></div></form>;
}

export function FormTab({ e }: { e: ManagedEvent }) {
  const q = useQuery({ queryKey: ['fields', e.id], queryFn: () => get<FormField[]>(`/events/${e.id}/application-fields`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <FieldEditor e={e} initial={q.data} />;
}
function FieldEditor({ e, initial }: { e: ManagedEvent; initial: FormField[] }) {
  const f = useForm({ fields: initial }, fieldsSchema, async (d) => { await api('PUT', `/events/${e.id}/application-fields`, d); toast('Başvuru formu kaydedildi'); });
  const list = f.values.fields;
  const set = (fields: FormField[]) => f.setValues({ fields });
  const patch = (i: number, p: Partial<FormField>) => set(list.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const builtIn = (key: string) => DEFAULT_FIELDS.some((d) => d.key === key);
  return (
    <Locked e={e}><p>Ad soyad, öğrenci numarası, telefon, e-posta, fakülte, bölüm, sınıf, not ortalaması, kategori ve transkript her zaman istenir. Aşağıdaki sorular bu etkinliğe özeldir.</p>
      <form onSubmit={f.submit} noValidate>{list.map((x, i) => <div key={x.key} className="panel">
        <div className="grid"><Field label={`Soru ${i + 1}`} value={x.label} error={f.errors[`fields.${i}.label`]} onChange={(v) => patch(i, { label: v.target.value })} /><Select label="Yanıt türü" disabled={builtIn(x.key)} value={x.fieldType} onChange={(v) => patch(i, { fieldType: v.target.value as FieldType })}>{Object.entries(FIELD_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div>
        {(x.fieldType === 'select' || x.fieldType === 'multiselect') && <OptionLines value={x.options} error={f.errors[`fields.${i}.options`]} onChange={(options) => patch(i, { options })} />}
        <div className="row"><Check label="Formda göster" checked={x.isEnabled} onChange={(v) => patch(i, { isEnabled: v.target.checked })} /><Check label="Zorunlu" checked={x.isRequired} onChange={(v) => patch(i, { isRequired: v.target.checked })} /><Order i={i} n={list.length} name={x.label} onMove={(by) => set(move(list, i, by))} />{!builtIn(x.key) && <button type="button" className="btn" onClick={() => set(list.filter((_, k) => k !== i))}>Sil</button>}</div>
      </div>)}<FormError>{f.failure}</FormError><div className="row"><button type="button" className="btn" onClick={() => set([...list, { key: `soru_${Date.now().toString(36)}`, label: '', fieldType: 'text', options: [], isRequired: false, isEnabled: true }])}>Soru ekle</button><button className="btn btn-main" disabled={f.busy}>Formu kaydet</button></div></form></Locked>
  );
}
function OptionLines({ value, error, onChange }: { value: string[]; error?: string; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join('\n'));
  return <TextArea label="Seçenekler" hint="Her satıra bir seçenek yaz." rows={3} value={text} error={error} onChange={(e) => { setText(e.target.value); onChange(e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)); }} />;
}

type Row = { name: string; description: string; minScore: string; maxScore: string; weight: string };
export function ScoringTab({ e }: { e: ManagedEvent }) { return <><CriteriaEditor e={e} scope="application" /><Locked e={e}><SelectionSettings e={e} /></Locked></>; }
export function CriteriaEditor({ e, scope }: { e: ManagedEvent; scope: 'application' | 'jury' }) {
  const q = useQuery({ queryKey: ['criteria', scope, e.id], queryFn: () => get<Criterion[]>(`/events/${e.id}/criteria/${scope}`), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });
  if (q.isPending) return <Loading />;
  if (q.error) return <Failure error={q.error} retry={q.refetch} />;
  return <Locked e={e}><CriteriaForm e={e} scope={scope} initial={q.data.map((c) => ({ name: c.name, description: c.description, minScore: String(c.minScore), maxScore: String(c.maxScore), weight: String(c.weight) }))} /></Locked>;
}
function CriteriaForm({ e, scope, initial }: { e: ManagedEvent; scope: 'application' | 'jury'; initial: Row[] }) {
  const f = useForm({ criteria: initial }, criteriaSchema, async (d) => { await api('PUT', `/events/${e.id}/criteria/${scope}`, d); await queryClient.invalidateQueries({ queryKey: ['criteria', scope, e.id] }); toast('Kriterler kaydedildi'); });
  const list = f.values.criteria;
  const set = (criteria: Row[]) => f.setValues({ criteria });
  const patch = (i: number, p: Partial<Row>) => set(list.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const total = Math.round(list.reduce((s, c) => s + (Number(c.weight.replace(',', '.')) || 0), 0) * 100) / 100;
  return <form onSubmit={f.submit} noValidate><h2>{scope === 'jury' ? 'Jüri kriterleri' : 'Değerlendirme kriterleri'}</h2><p>{scope === 'jury' ? 'Her jüri üyesi' : 'Her organizatör'} bu kriterlere ayrı ayrı puan verir. İlk puandan sonra kriterler kilitlenir.</p>
    {list.map((c, i) => <div key={i} className="panel criterion"><Field label="Kriter" value={c.name} error={f.errors[`criteria.${i}.name`]} onChange={(v) => patch(i, { name: v.target.value })} /><Field label="En düşük" inputMode="decimal" value={c.minScore} error={f.errors[`criteria.${i}.minScore`]} onChange={(v) => patch(i, { minScore: v.target.value })} /><Field label="En yüksek" inputMode="decimal" value={c.maxScore} error={f.errors[`criteria.${i}.maxScore`]} onChange={(v) => patch(i, { maxScore: v.target.value })} /><Field label="Ağırlık (%)" inputMode="decimal" value={c.weight} error={f.errors[`criteria.${i}.weight`]} onChange={(v) => patch(i, { weight: v.target.value })} /><button type="button" className="btn" onClick={() => set(list.filter((_, k) => k !== i))}>Sil</button></div>)}
    <p className={total === 100 ? undefined : 'note note-error'}>Ağırlık toplamı: {String(total).replace('.', ',')}. Toplam 100 olmalı.</p><FormError>{f.failure}</FormError>
    <div className="row"><button type="button" className="btn" onClick={() => set([...list, { name: '', description: '', minScore: '0', maxScore: '10', weight: '' }])}>Kriter ekle</button><button className="btn btn-main" disabled={f.busy}>Kriterleri kaydet</button></div></form>;
}
function SelectionSettings({ e }: { e: ManagedEvent }) {
  const s = e.settings.selection;
  const f = useForm({ y1: String(s.classYearBonus[1] ?? 0), y2: String(s.classYearBonus[2] ?? 0), y3: String(s.classYearBonus[3] ?? 0), y4: String(s.classYearBonus[4] ?? 0), repeat: String(s.previousRejectionBonus), wp: String(s.waitlist.programmer), wd: String(s.waitlist.designer), hours: String(s.responseHours), auto: s.autoInviteWaitlist }, anyShape, async (v: Record<string, string> & { auto: never }) => {
    const settings = { ...e.settings, selection: { ...s, classYearBonus: { ...s.classYearBonus, 1: v.y1, 2: v.y2, 3: v.y3, 4: v.y4 }, previousRejectionBonus: v.repeat, waitlist: { programmer: v.wp, designer: v.wd }, responseHours: v.hours, autoInviteWaitlist: v.auto } };
    const parsed = eventSettingsSchema.safeParse(settings);
    if (!parsed.success) {
      const names: Record<string, string> = { previousRejectionBonus: 'repeat', programmer: 'wp', designer: 'wd', responseHours: 'hours', 1: 'y1', 2: 'y2', 3: 'y3', 4: 'y4' };
      f.setErrors(Object.fromEntries(parsed.error.issues.map((i) => { const k = names[String(i.path.at(-1))] ?? '_'; return [k, k === 'hours' ? '6 ile 336 arasında bir sayı yaz' : k.startsWith('w') ? '0 ile 500 arasında tam sayı yaz' : '0 ile 50 arasında bir sayı yaz']; })));
      throw new Error('Bazı alanları düzeltmen gerekiyor.');
    }
    await api('PUT', `/events/${e.id}/settings`, parsed.data); await refresh(); toast('Seçim ayarları kaydedildi');
  });
  return <form onSubmit={f.submit} noValidate><h2>Öncelik puanları</h2><p>100 üzerinden hesaplanan ortalamaya eklenir.</p><div className="grid"><Field label="1. sınıf" inputMode="decimal" {...f.field('y1')} /><Field label="2. sınıf" inputMode="decimal" {...f.field('y2')} /><Field label="3. sınıf" inputMode="decimal" {...f.field('y3')} /><Field label="4. sınıf" inputMode="decimal" {...f.field('y4')} /><Field label="Önceki etkinlikte reddedilen" inputMode="decimal" {...f.field('repeat')} /></div>
    <h2>Yedek liste ve davet</h2><div className="grid"><Field label="Yedek programcı sayısı" inputMode="numeric" {...f.field('wp')} /><Field label="Yedek tasarımcı sayısı" inputMode="numeric" {...f.field('wd')} /><Field label="En az yanıt süresi (saat)" inputMode="numeric" hint="Etkinliğin onay son tarihi daha ilerideyse o geçerlidir." {...f.field('hours')} /></div>
    <Check label="Yer boşalınca sıradaki yedeği kendiliğinden davet et" checked={f.values.auto} onChange={(v) => f.setValues((x) => ({ ...x, auto: v.target.checked }))} /><FormError>{f.failure}</FormError><button className="btn btn-main" disabled={f.busy}>Seçim ayarlarını kaydet</button></form>;
}
