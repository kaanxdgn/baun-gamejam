import { runInNewContext } from 'node:vm';
import sharp from 'sharp';
import { writeZip } from '../../common/zip';
import { CEKIRDEK, type OrnekOyun, sayfa, stil } from './cekirdek';
import { demlik } from './demlik';
import { fenerci } from './fenerci';
import { hataAyikla } from './hata-ayikla';
import { kucukDev } from './kucuk-dev';
import { kuzeyiUnut } from './kuzeyi-unut';
import { origamiSavasi } from './origami-savasi';
import { sonHasat } from './son-hasat';
import { SvgTuval } from './svg-tuval';
import { ucurtmaHatti } from './ucurtma-hatti';

export const ORNEK_OYUNLAR: OrnekOyun[] = [sonHasat, kuzeyiUnut, fenerci, kucukDev, demlik, ucurtmaHatti, origamiSavasi, hataAyikla];
export function ornekOyun(ad: string): OrnekOyun {
  const o = ORNEK_OYUNLAR.find((x) => x.ad === ad);
  if (!o) throw new Error(`Örnek oyun yok: ${ad}`);
  return o;
}
export const oyunZip = (ad: string) => { const o = ornekOyun(ad); return writeZip([{ name: 'index.html', data: sayfa(o) }, { name: 'stil.css', data: stil(o.renk) }, { name: 'cekirdek.js', data: CEKIRDEK }, { name: 'oyun.js', data: o.kod }]); };

/** Kapak ve ekran görüntüsü, oyunun kendi çizim kodunun SVG'ye aktarılmış hâlidir; oyunda görülenle aynıdır. */
export function sahneSvg(ad: string, poz: number): string {
  const o = ornekOyun(ad), tuval = new SvgTuval(960, 540);
  let tohum = 7919 + poz * 104_729;
  const Math2 = Object.create(Math, { random: { value: () => { tohum = (tohum * 48_271) % 2_147_483_647; return tohum / 2_147_483_647; } } });
  runInNewContext(`${CEKIRDEK}\n${o.kod}\nyeniOyun(); { ${o.pozlar[poz]} } kare(tuval);`, { tuval, Math: Math2 });
  return tuval.svg();
}
export const sahneResmi = (ad: string, poz: number) => sharp(Buffer.from(sahneSvg(ad, poz)), { density: 120 }).resize({ width: 1280 }).webp({ quality: 88 }).toBuffer();
