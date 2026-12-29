import type { Response } from 'express';

/** Excel, = + - @ ile başlayan hücreyi formül sayar; başına tırnak konur. Eksi sayı (-12,5) formül değildir, sayı kalır. Noktalı virgül Türkçe Excel'in ayracıdır. */
export function toCsv(rows: string[][]) {
  const cell = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) && !/^-\d+(,\d+)?$/.test(v) ? `'${v}` : v; return /[";\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function sendFile(res: Response, name: string, type: string, data: Buffer | string) {
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(data);
}
export const sendCsv = (res: Response, name: string, csv: string) => sendFile(res, `${name}.csv`, 'text/csv; charset=utf-8', csv);
/** Türkçe Excel ondalık ayracı olarak virgül bekler. */
export const trNumber = (n: number | null) => (n === null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
