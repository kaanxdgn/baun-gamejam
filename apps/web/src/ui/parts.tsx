import { COUNT_LIMIT } from '@gj/shared';
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { errorText } from '../lib/api';
import { TextArea } from './form';

export const Loading = () => <div className="state" role="status"><span className="spinner" aria-hidden />Yükleniyor</div>;
export const Failure = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="state" role="alert"><p>{errorText(error)}</p>{retry && <button className="btn" onClick={retry}>Tekrar dene</button>}</div>
);
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="state"><h2>{title}</h2>{children}</div>;

let toasts: { id: number; text: string; bad: boolean }[] = [];
const listeners = new Set<() => void>();
const setToasts = (t: typeof toasts) => { toasts = t; listeners.forEach((l) => l()); };
export function toast(text: string, bad = false) {
  const id = Date.now() + Math.random();
  setToasts([...toasts, { id, text, bad }]);
  setTimeout(() => setToasts(toasts.filter((t) => t.id !== id)), 5000);
}
export function Toasts() {
  const list = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => toasts);
  return <div className="toasts" role="status" aria-live="polite">{list.map((t) => <div key={t.id} className={t.bad ? 'toast toast-bad' : 'toast'}>{t.text}</div>)}</div>;
}

/** Kritik işlemlerin onayı. Gerekçe istenirse en az 5 karakter yazılmadan onaylanamaz. */
export function Confirm({ title, children, action, danger, needsReason, onConfirm, onClose }: { title: string; children: ReactNode; action: string; danger?: boolean; needsReason?: boolean; onConfirm: (reason: string) => Promise<unknown>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  async function run() {
    if (needsReason && reason.trim().length < 5) return setError('En az 5 karakterlik bir gerekçe yaz');
    setBusy(true); setError('');
    try { await onConfirm(reason.trim()); onClose(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <h2>{title}</h2><div className="dialog-body">{children}</div>
      {needsReason && <TextArea label="Gerekçe" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />}
      {error && <p role="alert" className="banner banner-error">{error}</p>}
      <div className="row row-end"><button className="btn" onClick={onClose} disabled={busy}>Vazgeç</button><button className={danger ? 'btn btn-danger' : 'btn btn-main'} onClick={run} disabled={busy}>{busy ? 'İşleniyor' : action}</button></div>
    </dialog>
  );
}
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <nav className="pager" aria-label="Sayfalar"><span>{total > COUNT_LIMIT ? '10.000+ kayıt' : `${total} kayıt, sayfa ${page}/${pages}`}</span><button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Önceki</button><button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Sonraki</button></nav>;
}
