import { join } from 'node:path';
import { contrast, type ReportTable } from '@gj/shared';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { API_ROOT } from '../config';
import { trNumber } from './csv';

const font = (f: string) => join(API_ROOT, 'assets', 'fonts', f);
/** Yerleşik PDF yazı tiplerinde ğ, ş, ı, İ yoktur; bu yüzden yazı tipleri belgeye gömülür. */
function open(options: PDFKit.PDFDocumentOptions) {
  const doc = new PDFDocument({ autoFirstPage: true, ...options });
  doc.registerFont('body', font('InstrumentSans_400Regular.ttf')).registerFont('bold', font('InstrumentSans_600SemiBold.ttf')).registerFont('head', font('BricolageGrotesque_700Bold.ttf'));
  const done = new Promise<Buffer>((resolve, reject) => { const parts: Buffer[] = []; doc.on('data', (d: Buffer) => parts.push(d)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject); });
  return { doc, finish: () => { doc.end(); return done; } };
}
const onColor = (bg: string) => (contrast('#ffffff', bg) >= 4.5 ? '#ffffff' : '#141414');
export const trDate = (d: Date) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'long' }).format(d);

export interface CertificatePdf { title: string; holderName: string; body: string; eventName: string; serialNo: string; issuedAt: Date; verifyUrl: string; primary: string; accent: string; signName: string; signTitle: string; sample?: boolean }

/** Yatay A4: solda etkinliğin renginde bant ve doğrulama kodu, sağda metin. */
export async function certificatePdf(c: CertificatePdf): Promise<Buffer> {
  const { doc, finish } = open({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `${c.title} - ${c.holderName}`, Author: 'BAÜN Game Jam' } });
  const [W, H] = [doc.page.width, doc.page.height], band = 210, ink = onColor(c.primary);
  doc.rect(0, 0, band, H).fill(c.primary);
  doc.rect(band, 0, 8, H).fill(c.accent);
  doc.fillColor(ink).font('head').fontSize(22).text(c.eventName, 28, 44, { width: band - 50, lineGap: 1 });
  const qr = QRCode.create(c.verifyUrl, { errorCorrectionLevel: 'M' }).modules, box = 118, cell = box / (qr.size + 4), top = H - box - 92;
  doc.rect(28, top, box, box).fill('#ffffff').fillColor('#000000');
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.get(y, x)) doc.rect(28 + (x + 2) * cell, top + (y + 2) * cell, cell + 0.15, cell + 0.15);
  doc.fill('#000000').fillColor(ink).font('bold').fontSize(10).text(c.serialNo, 28, top + box + 12).font('body').fontSize(9).text('Belgeyi doğrulamak için kodu okut.', 28, top + box + 28, { width: band - 50 });

  const left = band + 70, width = W - left - 60;
  doc.fillColor('#141414').font('head').fontSize(30).text(c.title, left, 92, { width });
  // Uzun adlar tek satıra sığana kadar küçülür.
  let size = 44;
  doc.font('head');
  while (size > 22 && doc.fontSize(size).widthOfString(c.holderName) > width) size -= 2;
  doc.fontSize(size).fillColor('#141414').text(c.holderName, left, doc.y + 34, { width });
  doc.rect(left, doc.y + 6, 72, 5).fill(c.accent);
  // Metin imza satırına kadar olan yere sığar; taşan kısım üç noktayla kesilir.
  const foot = H - 104, start = doc.y + 26;
  doc.fillColor('#333333').font('body').fontSize(14).text(c.body, left, start, { width, lineGap: 5, height: Math.min(170, foot - 24 - start), ellipsis: true });
  doc.fillColor('#141414').font('body').fontSize(11).text(trDate(c.issuedAt), left, foot + 18, { width: width / 2 });
  if (c.signName) doc.font('bold').fontSize(12).text(c.signName, left + width / 2, foot, { width: width / 2, align: 'right' }).font('body').fontSize(11).text(c.signTitle, { width: width / 2, align: 'right' });
  if (c.sample) doc.save().rotate(-24, { origin: [W / 2 + 80, H / 2] }).font('head').fontSize(120).fillColor('#b3261e').fillOpacity(0.16).text('ÖRNEK', left, H / 2 - 70, { lineBreak: false }).restore();
  return finish();
}

export const cellText = (v: string | number | null, type: string) => (v === null ? '' : typeof v === 'string' ? v : type === 'money' ? `${new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} TL` : type === 'percent' ? `%${trNumber(v)}` : trNumber(v));

/** Rapor tabloları. Başlık satırı her sayfada yinelenir. */
export async function reportPdf(title: string, subtitle: string, tables: ReportTable[]): Promise<Buffer> {
  const { doc, finish } = open({ size: 'A4', layout: 'landscape', margin: 40, bufferPages: true, info: { Title: title, Author: 'BAÜN Game Jam' } });
  const width = doc.page.width - 80, bottom = doc.page.height - 56;
  doc.font('head').fontSize(22).fillColor('#141414').text(title, 40, 40, { width }).font('body').fontSize(10).fillColor('#555555').text(subtitle, { width });
  for (const t of tables) {
    const weight = t.columns.map((c, i) => Math.min(34, Math.max(c.label.length, 6, ...t.rows.slice(0, 200).map((r) => cellText(r[i], c.type).length))));
    const sum = weight.reduce((a, b) => a + b, 0), cols = weight.map((w) => (w / sum) * width);
    const line = (cells: string[], bold: boolean) => {
      doc.font(bold ? 'bold' : 'body').fontSize(9);
      const h = Math.max(...cells.map((c, i) => doc.heightOfString(c || ' ', { width: cols[i] - 8 }))) + 8;
      if (doc.y + h > bottom) { doc.addPage(); doc.y = 40; if (!bold) line(t.columns.map((c) => c.label), true); doc.font(bold ? 'bold' : 'body').fontSize(9); }
      const y = doc.y;
      let x = 40;
      cells.forEach((c, i) => { doc.fillColor('#141414').text(c, x + 4, y + 4, { width: cols[i] - 8, align: t.columns[i].type === 'text' ? 'left' : 'right' }); x += cols[i]; });
      doc.moveTo(40, y + h).lineTo(40 + width, y + h).lineWidth(bold ? 1 : 0.4).strokeColor(bold ? '#141414' : '#cccccc').stroke();
      doc.x = 40; doc.y = y + h;
    };
    if (doc.y + 90 > bottom) { doc.addPage(); doc.y = 40; }
    doc.moveDown(1.2).font('bold').fontSize(13).fillColor('#141414').text(t.title, 40, doc.y, { width });
    if (t.note) doc.font('body').fontSize(9).fillColor('#555555').text(t.note, { width });
    doc.moveDown(0.3);
    line(t.columns.map((c) => c.label), true);
    if (!t.rows.length) doc.font('body').fontSize(9).fillColor('#555555').text('Kayıt yok', 44, doc.y + 4);
    for (const r of t.rows) line(r.map((v, i) => cellText(v, t.columns[i].type)), false);
  }
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) { doc.switchToPage(i); doc.page.margins.bottom = 0; doc.font('body').fontSize(8).fillColor('#555555').text(`${i + 1} / ${count}`, 40, doc.page.height - 32, { width, align: 'right', lineBreak: false }); }
  return finish();
}
