import { type ApplicationForm, type ApplicationInput, applicationSchema, checkAnswers, CATEGORIES, CLASS_YEARS, type FormField, type PublicEvent, TRANSCRIPT_MAX_BYTES } from '@gj/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, get, queryClient, reloadMe, useMe } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { Check, Field, FormError, Select, TextArea, useForm } from '../ui/form';
import { Empty, Failure, Loading, toast } from '../ui/parts';

export function Apply() {
  const { slug } = useParams();
  const event = useQuery({ queryKey: ['public-event', slug], queryFn: () => get<PublicEvent>(`/public/events/${encodeURIComponent(slug!)}`) });
  const form = useQuery({ queryKey: ['application-form', event.data?.id], queryFn: () => get<ApplicationForm>(`/events/${event.data!.id}/application-form`), enabled: !!event.data, gcTime: 0, refetchOnWindowFocus: false });
  const error = event.error ?? form.error;
  if (error) return <Failure error={error} retry={() => (event.error ? event.refetch() : form.refetch())} />;
  if (!event.data || !form.data) return <Loading />;
  const f = form.data;
  if (!f.isStudent) return <Empty title="Bu hesapla başvuru yapılamaz"><p>Yalnızca üniversite e-postasıyla açılmış öğrenci hesapları başvurabilir. Şu anki hesabın: {f.email}</p></Empty>;
  if (f.mine && !f.mine.canEdit) return <Empty title="Bu etkinliğe başvurdun"><p>Başvurunun durumunu <Link to="/panel">panelinden</Link> takip edebilirsin.</p></Empty>;
  if (!f.open) return <Empty title="Başvurular şu anda kapalı"><p>Tarihler için <Link to={`/etkinlik/${slug}`}>etkinlik sayfasına</Link> bak.</p></Empty>;
  return <Form f={f} endsAt={event.data.applicationEndsAt} />;
}

function Form({ f, endsAt }: { f: ApplicationForm; endsAt: string | null }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const old = f.mine?.data;
  const [file, setFile] = useState<File | null>(null);
  const form = useForm({
    fullName: old?.fullName ?? me!.fullName, phone: old?.phone ?? me!.phone ?? '', studentNo: old?.studentNo ?? '', facultyId: old?.facultyId ?? '', departmentId: old?.departmentId ?? '',
    classYear: old ? String(old.classYear) : '', gpa: old ? String(old.gpa).replace('.', ',') : '', category: (old?.category ?? '') as string, answers: (old?.answers ?? {}) as Record<string, unknown>, transcript: '',
  }, applicationSchema, async (data: ApplicationInput) => {
    const { errors } = checkAnswers(f.fields, data.answers);
    if (!file && !f.mine) errors.transcript = 'Transkriptini PDF olarak ekle';
    if (file && file.size > TRANSCRIPT_MAX_BYTES) errors.transcript = 'Dosya en fazla 10 MB olabilir';
    if (Object.keys(errors).length) { form.setErrors(errors); throw new Error('Bazı alanları düzeltmen gerekiyor.'); }
    const body = new FormData();
    body.append('data', JSON.stringify(data));
    if (file) body.append('transcript', file);
    await api(f.mine ? 'PUT' : 'POST', `/events/${f.eventId}/my-application`, body);
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['my-applications'] }), reloadMe()]);
    toast(f.mine ? 'Başvurun güncellendi' : 'Başvurun alındı');
    navigate('/panel');
  });
  const departments = f.faculties.find((x) => x.id === form.values.facultyId)?.departments ?? [];
  const answer = (key: string, v: unknown) => form.setValues((s) => ({ ...s, answers: { ...s.answers, [key]: v } }));
  return (
    <section className="wrap medium"><h1>{f.eventName} başvurusu</h1>
      <p>{f.mine ? 'Başvurunu' : 'Başvuru yaptıktan sonra bilgilerini'} {formatDateTime(endsAt)} tarihine kadar değiştirebilirsin.</p>
      <form onSubmit={form.submit} noValidate>
        <h2>Kişisel bilgiler</h2>
        <div className="grid"><Field label="Ad soyad" autoComplete="name" {...form.field('fullName')} /><Field label="E-posta" value={f.email} disabled /><Field label="Telefon" type="tel" autoComplete="tel" {...form.field('phone')} /><Field label="Öğrenci numarası" inputMode="numeric" {...form.field('studentNo')} /></div>
        <h2>Öğrenim</h2>
        <div className="grid">
          <Select label="Fakülte veya yüksekokul" value={form.values.facultyId} error={form.errors.facultyId} onChange={(e) => form.setValues((v) => ({ ...v, facultyId: e.target.value, departmentId: '' }))}><option value="">Seç</option>{f.faculties.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select label="Bölüm" disabled={!departments.length} {...form.field('departmentId')}><option value="">{departments.length ? 'Seç' : 'Önce fakülteni seç'}</option>{departments.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select label="Sınıf" {...form.field('classYear')}><option value="">Seç</option>{Object.entries(CLASS_YEARS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          <Field label="Genel not ortalaması" inputMode="decimal" hint="4’lük sistemde, örnek: 3,12" {...form.field('gpa')} />
        </div>
        <div className="field"><label htmlFor="transkript">Transkript</label><input id="transkript" type="file" accept="application/pdf,.pdf" aria-invalid={!!form.errors.transcript} aria-describedby="transkript-n" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /><p id="transkript-n" className={form.errors.transcript ? 'note note-error' : 'note'}>{form.errors.transcript ?? (f.mine ? `Yüklü dosya: ${f.mine.transcriptName}. Değiştirmek istemiyorsan boş bırak.` : 'PDF, en fazla 10 MB. Yalnızca etkinliğin organizatörleri görebilir.')}</p></div>
        <h2>Katılım</h2>
        <Select label="Hangi alanda katılacaksın?" {...form.field('category')}><option value="">Seç</option>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        {f.fields.map((q) => <Question key={q.key} q={q} value={form.values.answers[q.key]} error={form.errors[`answers.${q.key}`]} onChange={(v) => answer(q.key, v)} />)}
        <FormError>{form.failure}</FormError>
        <button className="btn btn-main" disabled={form.busy}>{form.busy ? 'Gönderiliyor' : f.mine ? 'Başvuruyu güncelle' : 'Başvuruyu gönder'}</button>
      </form></section>
  );
}
function Question({ q, value, error, onChange }: { q: FormField; value: unknown; error?: string; onChange: (v: unknown) => void }) {
  const label = q.isRequired ? q.label : `${q.label} (isteğe bağlı)`;
  const text = (value ?? '') as string;
  if (q.fieldType === 'textarea') return <TextArea label={label} value={text} error={error} onChange={(e) => onChange(e.target.value)} />;
  if (q.fieldType === 'checkbox') return <Check label={label} checked={value === true} error={error} onChange={(e) => onChange(e.target.checked)} />;
  if (q.fieldType === 'select') return <Select label={label} value={text} error={error} onChange={(e) => onChange(e.target.value)}><option value="">Seç</option>{q.options.map((o) => <option key={o}>{o}</option>)}</Select>;
  if (q.fieldType === 'multiselect') { const list = (value ?? []) as string[]; return <fieldset className="field"><legend>{label}</legend>{q.options.map((o) => <Check key={o} label={o} checked={list.includes(o)} onChange={(e) => onChange(e.target.checked ? [...list, o] : list.filter((x) => x !== o))} />)}{error && <p className="note note-error">{error}</p>}</fieldset>; }
  return <Field label={label} type={q.fieldType === 'url' ? 'url' : 'text'} inputMode={q.fieldType === 'number' ? 'decimal' : undefined} placeholder={q.fieldType === 'url' ? 'https://' : undefined} value={text} error={error} onChange={(e) => onChange(e.target.value)} />;
}
