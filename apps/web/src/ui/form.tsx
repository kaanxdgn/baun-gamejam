import { type FormEvent, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, useId, useState } from 'react';
import { z } from 'zod';
import { ApiError, errorText } from '../lib/api';
import { fromInput, toInput } from '../lib/format';

/** Metin alanlarını save içinde sayıya çeviren formlar için; denetimi sunucu yapar. */
export const anyShape = z.looseObject({});

/** Tarayıcıda sunucuyla aynı şemayla doğrular; sunucunun alan hatalarını da ilgili alana yerleştirir. */
export function useForm<V extends Record<string, unknown>>(initial: V, schema: z.ZodType, save: (data: never) => Promise<unknown>) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const focusFirst = (form: HTMLFormElement) => requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    setFailure('');
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) { next[String(i.path[0] ?? '_')] ??= i.message; next[i.path.join('.')] ??= i.message; }
      setErrors(next);
      return focusFirst(form);
    }
    setErrors({});
    setBusy(true);
    try { await save(parsed.data as never); }
    catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) { setErrors(Object.fromEntries(Object.entries(err.fields).flatMap(([k, v]) => [[k.split('.')[0], v], [k, v]]))); focusFirst(form); }
      setFailure(errorText(err));
    } finally { setBusy(false); }
  }
  const field = (name: keyof V & string) => ({
    name, value: values[name] as string, error: errors[name],
    onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value })),
  });
  return { values, setValues, errors, failure, busy, submit, field, setErrors, setFailure };
}

interface FieldProps { label: string; hint?: string; error?: string }
export function Field({ label, hint, error, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={!!error} aria-describedby={`${id}-n`} {...input} />
      <Note id={`${id}-n`} hint={hint} error={error} />
    </div>
  );
}
/** ISO tarih alıp verir; Türkiye saatiyle gösterir. */
export const TimeField = ({ value, onChange, ...p }: FieldProps & { value: string | null; disabled?: boolean; onChange: (iso: string | null) => void }) => <Field type="datetime-local" value={toInput(value)} onChange={(e) => onChange(fromInput(e.target.value))} {...p} />;
export function TextArea({ label, hint, error, ...input }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={4} aria-invalid={!!error} aria-describedby={`${id}-n`} {...input} />
      <Note id={`${id}-n`} hint={hint} error={error} />
    </div>
  );
}
export function Select({ label, hint, error, children, ...input }: FieldProps & InputHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={!!error} aria-describedby={`${id}-n`} {...input}>{children}</select>
      <Note id={`${id}-n`} hint={hint} error={error} />
    </div>
  );
}
export function Check({ label, hint, error, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="field check"><input id={id} type="checkbox" aria-invalid={!!error} aria-describedby={`${id}-n`} {...input} /><label htmlFor={id}>{label}</label>{(hint || error) && <Note id={`${id}-n`} hint={hint} error={error} />}</div>;
}
const Note = ({ id, hint, error }: { id: string; hint?: string; error?: string }) => <p id={id} className={error ? 'note note-error' : 'note'}>{error ?? hint}</p>;
export const FormError = ({ children }: { children: string }) => (children ? <p role="alert" className="banner banner-error">{children}</p> : null);
