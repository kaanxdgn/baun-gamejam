const TZ = 'Europe/Istanbul';
export const formatDate = (iso: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) => (iso ? new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, ...opts }).format(new Date(iso)) : '');
export const formatDateTime = (iso: string | null) => formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const formatTime = (iso: string) => formatDate(iso, { hour: '2-digit', minute: '2-digit' });
export const formatMoney = (n: number | null) => (n === null ? '' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(n));
export const formatPercent = (n: number | null) => (n === null ? 'Henüz yok' : `%${String(n).replace('.', ',')}`);
export const formatMinutes = (m: number | null) => (m === null ? '' : `${Math.floor(m / 60) ? `${Math.floor(m / 60)} sa ` : ''}${m % 60 || m < 60 ? `${m % 60} dk` : ''}`.trim());
export function formatRange(a: string | null, b: string | null) {
  if (!a || !b) return 'Tarih açıklanacak';
  return new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'long' }).formatRange(new Date(a), new Date(b));
}
// Tarih alanları tarayıcının saat dilimine değil Türkiye saatine (UTC+3, yaz saati yok) göre yorumlanır.
export const toInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 16) : '');
export const fromInput = (v: string) => (v ? new Date(`${v}:00+03:00`).toISOString() : null);

/** Verilen zemin üzerinde daha okunaklı olan yazı rengini seçer (WCAG göreli parlaklığı). */
export function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
