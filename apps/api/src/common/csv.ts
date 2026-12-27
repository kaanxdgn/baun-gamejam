import type { Response } from 'express';

/** Excel, = + - @ ile başlayan hücreyi formül sayar; başına tırnak konur. Noktalı virgül Türkçe Excel'in ayracıdır. */
export function toCsv(rows: string[][]) {
  const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function sendCsv(res: Response, name: string, csv: string) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
  res.send(csv);
}
/** Türkçe Excel ondalık ayracı olarak virgül bekler. */
export const trNumber = (n: number | null) => (n === null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
