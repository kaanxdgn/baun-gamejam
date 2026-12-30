import type { OrnekOyun } from './cekirdek';

export const demlik: OrnekOyun = {
  ad: 'Demlik', renk: { zemin: '#2b1a14', vurgu: '#ffbf5e' },
  ipucu: 'Balonda istenen çayı seç (1, 2, 3 veya dokun), sonra yolcuya ver: ok tuşlarıyla seçip boşluğa bas ya da yolcuya dokun.',
  nasil: '1 açık, 2 demli, 3 limonlu çayı seçer. Sol ve sağ okla yolcuyu seç, boşlukla ver. Dokunmatikte önce çaya, sonra yolcuya dokun. Sabır çubuğu bitmeden yetiştir.',
  kod: String.raw`
const TREN = 75, YERX = [150, 370, 590, 810], CAYX = [270, 480, 690], CAY = ['#eda24f', '#8f2f12', '#d9822b'];
let yolcu, elde, secili, sayac, servis, tepsi;
const OYUN = {
  baslat() { yolcu = [null, null, null, null]; elde = -1; secili = 0; sayac = 0.3; servis = 0; tepsi = 0; },
  guncelle(dt) {
    const zor = durum.t / TREN, p = giris.isaret; let ver = false;
    if (giris.tus >= '1' && giris.tus <= '3') { elde = Number(giris.tus) - 1; tepsi = 1; }
    if (giris.adim === 'sol') secili = (secili + 3) % 4; if (giris.adim === 'sag') secili = (secili + 1) % 4;
    if (giris.eylem) ver = true;
    if (p.yeni) { if (p.y > 385) { const k = CAYX.findIndex((x) => Math.abs(x - p.x) < 100); if (k >= 0) { elde = k; tepsi = 1; } } else { const k = YERX.findIndex((x) => Math.abs(x - p.x) < 105); if (k >= 0) { secili = k; ver = true; } } }
    tepsi = Math.max(0, tepsi - dt * 4);
    if ((sayac -= dt) <= 0) { const bos = [0, 1, 2, 3].filter((i) => !yolcu[i]); sayac = rast(1.5, 2.3) - zor * 0.8; if (bos.length) yolcu[sec(bos)] = { ister: Math.floor(rast(0, 3)), sabir: 1, hiz: 1 / (11 - zor * 5), tip: Math.floor(rast(0, 6)), giris: 0, mutlu: 0 }; }
    yolcu.forEach((y, i) => {
      if (!y) return; y.giris = Math.min(1, y.giris + dt * 4);
      if (y.mutlu) { if ((y.mutlu -= dt) <= 0) yolcu[i] = null; return; }
      if ((y.sabir -= dt * y.hiz) <= 0) { yolcu[i] = null; canGit(); }
    });
    const y = yolcu[secili];
    if (ver && y && !y.mutlu && elde >= 0) { if (y.ister === elde) { puanla(5 + Math.ceil(y.sabir * 10)); servis++; y.mutlu = 0.6; sac(YERX[secili], 250, '#ffd98a', 14); } else { y.sabir -= 0.3; sars = 0.15; } elde = -1; }
    durum.bilgi = 'Trene ' + Math.max(0, Math.ceil(TREN - durum.t)) + ' sn';
    if (durum.t >= TREN) bitir(true, 'Tren kalktı. ' + servis + ' yolcu çayını içti.');
  },
  ciz(g) {
    gok(g, ['#6d4534', '#a4684a', '#d39a68']);
    for (let i = 0; i < 4; i++) { const x = 45 + i * 236; g.fillStyle = '#f7e3b8'; g.beginPath(); g.moveTo(x, 260); g.lineTo(x, 115); g.arc(x + 81, 115, 81, Math.PI, Math.PI * 2); g.lineTo(x + 162, 260); g.closePath(); g.fill(); }
    const t = 300 - (durum.t * 26) % 1500; for (let i = 0; i < 6; i++) { const x = t + i * 236 + 200; kutu(g, x, 150, 222, 100, 12, '#2f6f73'); kutu(g, x, 205, 222, 9, 0, '#f2c572'); for (let k = 0; k < 4; k++) kutu(g, x + 18 + k * 50, 166, 36, 32, 5, '#bfe3e0'); }
    g.fillStyle = '#7a4c37'; g.fillRect(0, 254, W, 300); for (let i = 0; i < 5; i++) { const x = 17 + i * 236; g.fillStyle = '#5b3728'; g.fillRect(x - 17, 0, 45, 290); g.fillStyle = '#80533c'; g.fillRect(x - 17, 0, 10, 290); } g.fillStyle = '#4b2d21'; g.fillRect(0, 0, W, 26);
    daire(g, 480, 58, 40, '#3d241b'); daire(g, 480, 58, 33, '#fff6df'); for (let i = 0; i < 12; i++) daire(g, 480 + Math.cos(i * 0.524) * 27, 58 + Math.sin(i * 0.524) * 27, 2, '#3d241b'); const a = durum.t / TREN * 6.28 - 1.57; cizgi(g, '#3d241b', 4, [480, 58, 480 + Math.cos(a) * 22, 58 + Math.sin(a) * 22]); cizgi(g, '#c8452f', 3, [480, 58, 480, 42]);
    yolcu.forEach((y, i) => { if (y) insan(g, YERX[i], 372 + (1 - y.giris) * 130, y); });
    if (yolcu[secili]) cokgen(g, '#ffe27a', [YERX[secili] - 12, 92, YERX[secili] + 12, 92, YERX[secili], 108]);
    kutu(g, -10, 366, 980, 30, 4, '#e0a566'); kutu(g, -10, 390, 980, 160, 0, '#8d5530'); for (let i = 0; i < 9; i++) { kutu(g, i * 112 - 20, 404, 96, 130, 6, '#7a4727'); kutu(g, i * 112 - 12, 412, 80, 4, 2, '#a86a3f'); }
    CAYX.forEach((x, i) => { kutu(g, x - 92, 398, 184, 134, 14, elde === i ? '#ffe2a0' : '#f6e6c4'); kutu(g, x - 86, 404, 172, 122, 10, elde === i ? '#fff4d3' : '#e9d3a6'); caydanlik(g, x - 32, 476, ['#5fa8a0', '#c8553d', '#e0b040'][i]); bardak(g, x + 49, 482, i, 1); for (let k = 0; k <= i; k++) daire(g, x - 74 + k * 14, 417, 4.5, '#7a4727'); });
    if (elde >= 0) { const x = YERX[secili] + 62, y = 338 - tepsi * 16; oval(g, x, y + 27, 34, 8, 0, '#c9ccd4'); bardak(g, x, y, elde, 0.85); }
  },
};
function bardak(g, x, y, tur, o) {
  oval(g, x, y + 31 * o, 27 * o, 6 * o, 0, '#ffffff'); oval(g, x, y + 30 * o, 18 * o, 3.5 * o, 0, '#d7dbe0');
  g.fillStyle = '#ffffff70'; g.beginPath(); g.moveTo(x - 18 * o, y - 30 * o); g.quadraticCurveTo(x - 7 * o, y - 4 * o, x - 15 * o, y + 13 * o); g.quadraticCurveTo(x - 13 * o, y + 28 * o, x, y + 28 * o); g.quadraticCurveTo(x + 13 * o, y + 28 * o, x + 15 * o, y + 13 * o); g.quadraticCurveTo(x + 7 * o, y - 4 * o, x + 18 * o, y - 30 * o); g.closePath(); g.fill();
  g.fillStyle = CAY[tur]; g.beginPath(); g.moveTo(x - 13 * o, y - 18 * o); g.quadraticCurveTo(x - 5 * o, y - 3 * o, x - 12 * o, y + 13 * o); g.quadraticCurveTo(x - 11 * o, y + 25 * o, x, y + 25 * o); g.quadraticCurveTo(x + 11 * o, y + 25 * o, x + 12 * o, y + 13 * o); g.quadraticCurveTo(x + 5 * o, y - 3 * o, x + 13 * o, y - 18 * o); g.closePath(); g.fill();
  if (tur === 2) { daire(g, x + 15 * o, y - 25 * o, 11 * o, '#ffe14d'); daire(g, x + 15 * o, y - 25 * o, 8 * o, '#fff6a8'); cizgi(g, '#ffe14d', 2, [x + 8 * o, y - 25 * o, x + 22 * o, y - 25 * o]); cizgi(g, '#ffe14d', 2, [x + 15 * o, y - 32 * o, x + 15 * o, y - 18 * o]); }
  for (let i = 0; i < 2; i++) { const b = Math.sin(durum.t * 3 + i + x) * 3; cizgi(g, '#ffffff70', 2.5, [x - 5 + i * 9, y - 36 * o, x - 5 + i * 9 + b, y - 43 * o, x - 5 + i * 9 - b, y - 50 * o]); }
}
function caydanlik(g, x, y, renk) {
  yay(g, x + 33, y + 14, 16, -1.4, 1.5, '#4b2d21', 7); cokgen(g, renk, [x - 26, y + 5, x - 52, y - 14, x - 45, y - 18, x - 22, y - 6]); oval(g, x, y + 14, 36, 25, 0, renk); oval(g, x - 11, y + 5, 10, 6, -0.5, '#ffffff50');
  kutu(g, x - 20, y - 33, 40, 26, 10, renk); kutu(g, x - 23, y - 12, 46, 6, 3, '#4b2d2160'); kutu(g, x - 16, y - 38, 32, 7, 3, '#4b2d21'); daire(g, x, y - 42, 5, '#4b2d21');
}
function insan(g, x, y, k) {
  const ten = ['#f1c39a', '#d79b6c', '#a96c45', '#f5d2ae', '#8a5436', '#e3b083'][k.tip], sac2 = ['#3b2418', '#1f1a1c', '#7a4522', '#c9c4bb', '#2a1c17', '#a5552c'][k.tip], ust = ['#2f6f73', '#c8553d', '#5b4b8a', '#4d7c48', '#d99a2b', '#355a8c'][k.tip], z = k.mutlu ? Math.sin(k.mutlu * 20) * 5 : 0;
  if (k.tip === 2 || k.tip === 5) oval(g, x, y - 92 + z, 42, 46, 0, sac2);
  g.fillStyle = ust; g.beginPath(); g.moveTo(x - 62, y + 20); g.quadraticCurveTo(x - 58, y - 62 + z, x, y - 66 + z); g.quadraticCurveTo(x + 58, y - 62 + z, x + 62, y + 20); g.closePath(); g.fill();
  if (k.tip % 2) { cokgen(g, '#ffffffc0', [x - 15, y - 64 + z, x + 15, y - 64 + z, x, y - 36 + z]); } else { kutu(g, x - 26, y - 72 + z, 52, 17, 8, '#f2c572'); kutu(g, x + 6, y - 62 + z, 15, 36, 5, '#f2c572'); }
  kutu(g, x - 11, y - 82 + z, 22, 24, 8, ten); daire(g, x, y - 104 + z, 33, ten);
  g.fillStyle = sac2; g.beginPath(); g.arc(x, y - 108 + z, 34, Math.PI * 1.02, Math.PI * 1.98); g.quadraticCurveTo(x + 6, y - 128 + z, x - 33, y - 110 + z); g.closePath(); g.fill();
  if (k.tip === 0) { kutu(g, x - 36, y - 128 + z, 72, 9, 4, '#33454d'); kutu(g, x - 27, y - 148 + z, 54, 24, 10, '#33454d'); }
  if (k.tip === 3) { yay(g, x - 12, y - 104 + z, 8, 0, 6.28, '#33454d', 2.5); yay(g, x + 12, y - 104 + z, 8, 0, 6.28, '#33454d', 2.5); }
  daire(g, x - 12, y - 104 + z, 3.4, '#241812'); daire(g, x + 12, y - 104 + z, 3.4, '#241812');
  if (k.mutlu || k.sabir > 0.45) yay(g, x, y - 95 + z, 10, 0.3, 2.84, '#7a3322', 3); else yay(g, x, y - 80 + z, 9, 3.6, 5.8, '#7a3322', 3);
  if (k.mutlu) return;
  kutu(g, x + 34, y - 208, 72, 86, 16, '#fffaf0'); cokgen(g, '#fffaf0', [x + 42, y - 126, x + 32, y - 108, x + 62, y - 126]); bardak(g, x + 70, y - 158, k.ister, 0.85);
  kutu(g, x - 44, y - 164, 70, 11, 5, '#3d241b'); kutu(g, x - 42, y - 162, Math.max(4, 66 * k.sabir), 7, 3, k.sabir > 0.5 ? '#8fcf6a' : k.sabir > 0.25 ? '#ffc04d' : '#ff6a4d');
}
`,
  pozlar: [
    'durum.t=22;elde=1;secili=1;const y=(ister,sabir,tip)=>({ister,sabir,tip,giris:1,mutlu:0});yolcu=[y(2,.8,0),y(1,.55,2),y(0,.3,3),y(1,.9,1)];',
    'durum.t=50;elde=2;secili=2;const y=(ister,sabir,tip)=>({ister,sabir,tip,giris:1,mutlu:0});yolcu=[y(0,.4,4),null,y(2,.7,5),y(0,.2,0)];',
    'durum.t=5;elde=0;secili=0;const y=(ister,sabir,tip)=>({ister,sabir,tip,giris:1,mutlu:0});yolcu=[y(0,.9,3),null,null,y(2,.95,2)];',
  ],
};
