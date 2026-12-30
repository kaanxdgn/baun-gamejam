import type { OrnekOyun } from './cekirdek';

export const origamiSavasi: OrnekOyun = {
  ad: 'Origami Savaşı', renk: { zemin: '#22303f', vurgu: '#ff8e72' },
  ipucu: 'Turna kurbağayı, kurbağa kaplumbağayı, kaplumbağa turnayı yener. 1, 2, 3 ile kâğıdı katla, yukarı aşağı okla yolu seç, boşlukla gönder. Dokunmatikte karta, sonra yola dokun.',
  nasil: '1 turna, 2 kurbağa, 3 kaplumbağa katlar. Yukarı ve aşağı ok yolu seçer, boşluk gönderir. Dokunmatikte karta, sonra yola dokun. Her birim üç kâğıt ister. Rakip kaleyi beş vuruşta yık.',
  kod: String.raw`
const YOL = [95, 215, 335], SOL = 118, SAG = 842, BEDEL = 3, BIZ = ['#f7f1e3', '#d9cfb8', '#b9ab8e'], RAKIP = ['#f08a6b', '#cf5f45', '#a5432f'];
let birim, kagit, bicim, serit, rakipCan, sayac, titre;
/** 0 turna, 1 kurbağa, 2 kaplumbağa: her biri sıradakini yener. */
const yener = (a, b) => (a + 1) % 3 === b;
function gonder(kim, tur, yol) { birim.push({ kim, tur, yol, x: kim ? SAG - 40 : SOL + 40, zip: rast(0, 3) }); }
const OYUN = {
  baslat() { birim = []; kagit = 6; bicim = 0; serit = 1; rakipCan = 5; sayac = 2.2; titre = 0; durum.can = 5; },
  guncelle(dt) {
    const p = giris.isaret; let yolla = giris.eylem; titre = Math.max(0, titre - dt);
    if (giris.tus >= '1' && giris.tus <= '3') bicim = Number(giris.tus) - 1;
    if (giris.adim === 'yukari') serit = Math.max(0, serit - 1); if (giris.adim === 'asagi') serit = Math.min(2, serit + 1);
    if (p.yeni) { if (p.y > 410) { const k = Math.floor((p.x - 210) / 180); if (k >= 0 && k < 3) bicim = k; } else { serit = sik(Math.floor((p.y - 35) / 120), 0, 2); yolla = true; } }
    kagit = Math.min(10, kagit + dt * 1.25);
    if (yolla) { if (kagit >= BEDEL) { kagit -= BEDEL; gonder(0, bicim, serit); sac(SOL + 40, YOL[serit], '#ffffff', 8); } else titre = 0.3; }
    if ((sayac -= dt) <= 0) {
      sayac = Math.max(1.7, 3.3 - durum.t * 0.018);
      // Rakip bazen ilerleyen birime karşılık verir, bazen rastgele katlar.
      const tehdit = birim.filter((b) => !b.kim).sort((a, b) => b.x - a.x)[0];
      if (tehdit && Math.random() < 0.35 + durum.t * 0.003) gonder(1, (tehdit.tur + 2) % 3, tehdit.yol); else gonder(1, Math.floor(rast(0, 3)), Math.floor(rast(0, 3)));
    }
    for (const b of birim) { b.x += (b.kim ? -1 : 1) * 74 * dt; b.zip += dt * 7; }
    for (const a of birim) for (const b of birim) if (!a.bitti && !b.bitti && !a.kim && b.kim && a.yol === b.yol && b.x - a.x < 52) {
      const x = (a.x + b.x) / 2;
      if (yener(a.tur, b.tur)) { b.bitti = true; puanla(5); sac(x, YOL[a.yol], RAKIP[0], 14); } else if (yener(b.tur, a.tur)) { a.bitti = true; sac(x, YOL[a.yol], BIZ[0], 14); } else { a.bitti = b.bitti = true; sac(x, YOL[a.yol], '#ffffff', 14); }
    }
    for (const b of birim) if (!b.bitti) { if (!b.kim && b.x > SAG - 22) { b.bitti = true; rakipCan--; puanla(20); sars = 0.15; sac(SAG, YOL[b.yol], RAKIP[1], 22); } if (b.kim && b.x < SOL + 22) { b.bitti = true; canGit(); sac(SOL, YOL[b.yol], BIZ[1], 22); } }
    birim = birim.filter((b) => !b.bitti); durum.bilgi = 'Rakip kale ' + Math.max(0, rakipCan) + ', kâğıt ' + Math.floor(kagit);
    if (rakipCan <= 0) { puanla(durum.can * 10); bitir(true, 'Rakip kale kat kat yıkıldı.'); }
  },
  ciz(g) {
    gok(g, ['#35566b', '#2d485c', '#24394b']);
    for (let i = 0; i < 24; i++) { const x = i % 8 * 124 - 10, y = Math.floor(i / 8) * 140; cokgen(g, i % 2 ? '#ffffff07' : '#00000012', [x, y, x + 124, y, x + 62, y + 140]); }
    YOL.forEach((y, i) => { const aktif = i === serit; cokgen(g, '#00000030', [70, y + 52, 895, y + 52, 885, y + 60, 80, y + 60]); cokgen(g, aktif ? '#8fb9a5' : '#6f9a8c', [78, y - 48, 890, y - 48, 900, y + 52, 66, y + 52]); for (let k = 0; k < 8; k++) cokgen(g, k % 2 ? '#ffffff12' : '#0000000d', [80 + k * 102, y - 48, 182 + k * 102, y - 48, 130 + k * 102, y + 52]); if (aktif) cokgen(g, '#ffe08a', [156, y - 13, 178, y, 156, y + 13]); });
    kale(g, SOL - 52, BIZ, durum.can); g.save(); g.translate(W, 0); g.scale(-1, 1); kale(g, W - SAG - 52, RAKIP, rakipCan); g.restore();
    for (const b of birim) { g.save(); g.translate(b.x, YOL[b.yol] - Math.abs(Math.sin(b.zip)) * (b.tur === 1 ? 20 : 5)); oval(g, 0, 40 + Math.abs(Math.sin(b.zip)) * (b.tur === 1 ? 20 : 5), 32, 6, 0, '#00000035'); g.scale(b.kim ? -1 : 1, 1); figur(g, b.tur, b.kim ? RAKIP : BIZ); g.restore(); }
    kutu(g, 0, 408, W, 140, 0, '#1a2836');
    for (let i = 0; i < 3; i++) { const x = 210 + i * 180, s = i === bicim, kay = s && titre ? Math.sin(titre * 60) * 5 : 0; kutu(g, x + 6 + kay, s ? 414 : 420, 168, 114, 10, s ? '#ffe08a' : '#34495c'); kutu(g, x + 11 + kay, s ? 419 : 425, 158, 104, 7, s ? '#fff8e6' : '#47617a'); g.save(); g.translate(x + 62 + kay, s ? 472 : 478); figur(g, i, s ? ['#4d8fa8', '#35728a', '#25566b'] : BIZ); g.restore(); g.save(); g.translate(x + 143 + kay, 498); g.scale(0.36, 0.36); figur(g, (i + 1) % 3, RAKIP); g.restore(); cizgi(g, s ? '#35728a' : '#ffffff90', 3, [x + 120 + kay, 460, x + 142 + kay, 460, x + 135 + kay, 453]); cizgi(g, s ? '#35728a' : '#ffffff90', 3, [x + 142 + kay, 460, x + 135 + kay, 467]); }
    for (let i = 0; i < 10; i++) { const x = 28 + i % 5 * 33, y = 432 + Math.floor(i / 5) * 46, var2 = kagit >= i + 1; cokgen(g, var2 ? '#f7f1e3' : '#ffffff18', [x, y, x + 19, y, x + 27, y + 9, x + 27, y + 36, x, y + 36]); if (var2) cokgen(g, '#cbbd9e', [x + 19, y, x + 27, y + 9, x + 19, y + 9]); }
    for (let i = 0; i < 5; i++) cokgen(g, i < rakipCan ? RAKIP[i % 2] : '#ffffff18', [790 + i * 32, 456, 804 + i * 32, 442, 818 + i * 32, 456, 804 + i * 32, 484]);
  },
};
function figur(g, tur, r) {
  if (tur === 0) { cokgen(g, r[2], [-6, 8, -34, -34, 6, -6]); cokgen(g, r[0], [0, 10, 4, -46, 26, 0]); cokgen(g, r[1], [-14, 12, 22, 2, 8, 34]); cokgen(g, r[0], [-14, 12, 8, 34, -10, 28]); cokgen(g, r[1], [-14, 12, -10, 24, -46, 6]); cokgen(g, r[0], [18, 6, 38, -22, 27, 10]); cokgen(g, r[2], [38, -22, 52, -13, 36, -11]); }
  if (tur === 1) { cokgen(g, r[2], [-30, 34, -40, 12, -12, 20]); cokgen(g, r[2], [22, 34, 40, 34, 20, 14]); cokgen(g, r[1], [-34, 22, 0, -16, 6, 30]); cokgen(g, r[0], [0, -16, 38, -2, 6, 30]); cokgen(g, r[0], [-30, 34, -34, 22, 6, 30]); cokgen(g, r[1], [2, -15, 14, -32, 20, -10]); cokgen(g, r[2], [20, -9, 32, -24, 36, -3]); daire(g, 14, -19, 3.5, '#22303f'); daire(g, 30, -13, 3.5, '#22303f'); }
  if (tur === 2) { cokgen(g, r[2], [-26, 34, -34, 18, -12, 18]); cokgen(g, r[2], [14, 34, 26, 34, 24, 16]); cokgen(g, r[1], [-40, 20, -22, -14, 0, 20]); cokgen(g, r[0], [-22, -14, 14, -16, 0, 20]); cokgen(g, r[1], [14, -16, 32, 20, 0, 20]); cokgen(g, r[0], [28, 12, 52, 2, 50, 18, 32, 21]); daire(g, 45, 8, 3, '#22303f'); cokgen(g, r[2], [-40, 20, 32, 20, 24, 27, -32, 27]); }
}
function kale(g, x, r, can) {
  for (let i = 0; i < 3; i++) { const h = 62 + (i === 1 ? 50 : 0), px = x + i * 24 - 10, y = 262 - h; cokgen(g, r[1], [px, 380, px + 18, 380, px + 18, y, px, y]); cokgen(g, r[2], [px + 18, 380, px + 36, 380, px + 36, y, px + 18, y]); cokgen(g, r[0], [px - 7, y, px + 18, y - 42, px + 18, y]); cokgen(g, r[1], [px + 18, y - 42, px + 43, y, px + 18, y]); }
  cokgen(g, r[0], [x - 24, 392, x - 12, 300, x + 28, 306, x + 28, 392]); cokgen(g, r[1], [x + 28, 392, x + 28, 306, x + 68, 300, x + 80, 392]); cokgen(g, '#22303f', [x + 12, 392, x + 28, 336, x + 44, 392]);
  for (let i = can; i < 5; i++) cizgi(g, '#22303f90', 3, [x - 8 + i * 15, 320, x + i * 15, 338, x - 5 + i * 15, 356]);
}
`,
  pozlar: [
    'durum.t=30;kagit=7;bicim=0;serit=1;durum.can=4;rakipCan=3;birim=[[0,0,1,430],[1,1,1,560],[0,2,0,300],[1,0,0,650],[0,1,2,520],[1,2,2,640],[0,0,2,250]].map(([kim,tur,yol,x],i)=>({kim,tur,yol,x,zip:i}));',
    'durum.t=60;kagit=3;bicim=1;serit=2;durum.can=2;rakipCan=1;birim=[[0,1,2,610],[1,2,2,720],[1,0,1,300],[0,2,1,220],[1,1,0,480],[0,0,0,390]].map(([kim,tur,yol,x],i)=>({kim,tur,yol,x,zip:i}));',
    'durum.t=8;kagit=9;bicim=2;serit=0;durum.can=5;rakipCan=5;birim=[[0,2,0,380],[1,0,0,520],[1,1,2,700]].map(([kim,tur,yol,x],i)=>({kim,tur,yol,x,zip:i}));',
  ],
};
