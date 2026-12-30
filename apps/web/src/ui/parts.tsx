import { COUNT_LIMIT } from '@gj/shared';
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError, errorText } from '../lib/api';
import { TextArea } from './form';
import { BlokResim, bolumOf } from './sahne';

export const Loading = () => <div className="state" role="status"><span className="bekle" aria-hidden><i /><i /><i /><i /></span>Yükleniyor</div>;
/** Kayıt yoksa veya yetki yoksa yeniden denemek işe yaramaz; onun yerine çıkış yolu gösterilir. */
export const Failure = ({ error, retry }: { error: unknown; retry?: () => void }) => (
  <div className="state" role="alert"><p>{errorText(error)}</p>{retry && (error instanceof ApiError && [403, 404].includes(error.status) ? <Link className="btn" to="/">Etkinliklere dön</Link> : <button className="btn" onClick={retry}>Tekrar dene</button>)}</div>
);
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  const { pathname, search } = useLocation();
  return <div className="state"><BlokResim bolum={bolumOf(pathname, search) ?? (pathname === '/' ? 'etkinlik' : 'galeri')} /><h2>{title}</h2>{children}</div>;
}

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
  const box = useRef<HTMLDivElement>(null);
  // Açık pencere (dialog) sayfanın kalanını örter; bildirim her yenilikte onun da üstüne taşınır.
  useEffect(() => { const el = box.current; if (!el?.showPopover) return; if (el.matches(':popover-open')) el.hidePopover(); if (list.length) el.showPopover(); }, [list]);
  return <div role="status" aria-live="polite"><div ref={box} popover="manual" className="toasts">{list.map((t) => <div key={t.id} className={t.bad ? 'toast toast-bad' : 'toast'}>{t.text}</div>)}</div></div>;
}

/** Bölüm sekmeleri. Telefonda yana kayar; seçili sekme hep görünür yerde durur. */
export function Tabs({ label, list, value, onChange }: { label: string; list: readonly (readonly string[])[]; value: string; onChange: (key: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { const nav = ref.current!, tab = nav.querySelector('[aria-current]'); if (!tab) return; const a = nav.getBoundingClientRect(), b = tab.getBoundingClientRect(); nav.scrollLeft += b.left - a.left - (a.width - b.width) / 2; }, [value, list.length]);
  return <nav ref={ref} className="tabs" aria-label={label}>{list.map(([k, l]) => <button key={k} aria-current={value === k ? 'page' : undefined} onClick={() => onChange(k)}>{l}</button>)}</nav>;
}

/** Pencere kapanınca klavye odağı onu açan düğmeye döner. */
export function useReturnFocus() {
  const [opener] = useState(() => document.activeElement);
  useEffect(() => () => { if (opener instanceof HTMLElement) opener.focus({ preventScroll: true }); }, [opener]);
}

/** Kritik işlemlerin onayı. Gerekçe istenirse en az 5 karakter yazılmadan onaylanamaz. */
export function Confirm({ title, children, action, danger, needsReason, onConfirm, onClose }: { title: string; children: ReactNode; action: string; danger?: boolean; needsReason?: boolean; onConfirm: (reason: string) => Promise<unknown>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current?.showModal(); }, []);
  useReturnFocus();
  async function run() {
    if (needsReason && reason.trim().length < 5) return setError('En az 5 karakterlik bir gerekçe yaz');
    setBusy(true); setError('');
    try { await onConfirm(reason.trim()); onClose(); } catch (e) { setError(errorText(e)); setBusy(false); }
  }
  return (
    <dialog ref={ref} onClose={(e) => { e.stopPropagation(); onClose(); }} aria-label={title}>
      <h2>{title}</h2><div className="dialog-body">{children}</div>
      {needsReason && <TextArea label="Gerekçe" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />}
      {error && <p role="alert" className="banner banner-error">{error}</p>}
      <div className="row row-end"><button type="button" className="btn" onClick={onClose} disabled={busy}>Vazgeç</button><button type="button" className={danger ? 'btn btn-danger' : 'btn btn-main'} onClick={run} disabled={busy}>{busy ? 'İşleniyor' : action}</button></div>
    </dialog>
  );
}
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <nav className="pager" aria-label="Sayfalar"><span>{total > COUNT_LIMIT ? '10.000+ kayıt' : `${total} kayıt, sayfa ${page}/${pages}`}</span><button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Önceki</button><button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Sonraki</button></nav>;
}
