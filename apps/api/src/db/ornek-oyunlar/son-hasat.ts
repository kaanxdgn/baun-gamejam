import type { OrnekOyun } from './cekirdek';

export const sonHasat: OrnekOyun = {
  ad: 'Son Hasat', renk: { zemin: '#26313a', vurgu: '#d5e26b' },
  ipucu: 'Sepeti ok tuşlarıyla, fareyle veya parmağınla taşı. Zeytinleri topla, dolu tanelerinden kaç. Sekiz zeytin bir sepet eder.',
  nasil: 'Sol ve sağ ok tuşları, fare veya parmakla sepeti taşı. Rüzgâr zeytinleri savurur. Dolu tanesi bir hak götürür. Her dolan sepet hasadı hızlandırır.',
  kod: String.raw`
const SURE = 60;
let sx, dusen, sayac, dolu, sepet, ruzgar, simsek;
const OYUN = {
  baslat() { sx = W / 2; dusen = []; sayac = 0.4; dolu = 0; sepet = 0; ruzgar = 0; simsek = 3; },
  guncelle(dt) {
    const p = giris.isaret, zor = durum.t / SURE;
    if (giris.x) { sx += giris.x * 620 * dt; p.kullanildi = false; } else if (p.kullanildi) sx += sik(p.x - sx, -900 * dt, 900 * dt);
    sx = sik(sx, 60, W - 60);
    ruzgar = Math.sin(durum.t * 0.7) * (30 + 90 * zor);
    if ((simsek -= dt) < -0.25) simsek = rast(4, 8) - zor * 3;
    if ((sayac -= dt) <= 0) { sayac = Math.max(0.26, 0.8 - sepet * 0.06); dusen.push({ x: rast(120, W - 120), y: 105, d: rast(0, 6), tur: Math.random() < 0.14 + zor * 0.24 ? 'dolu' : Math.random() < 0.09 ? 'altin' : 'zeytin' }); }
    for (const o of dusen) {
      o.y += (185 + sepet * 16 + (o.tur === 'dolu' ? 110 : 0)) * dt; o.x = sik(o.x + ruzgar * dt * (o.tur === 'dolu' ? 0.4 : 1), 20, W - 20); o.d += dt * 3;
      if (o.y > 432 && o.y < 470 && Math.abs(o.x - sx) < 58) {
        o.bitti = true;
        if (o.tur === 'dolu') { canGit(); sac(o.x, 436, '#dff3ff', 14); }
        else { puanla(o.tur === 'altin' ? 5 : 1); dolu++; sac(o.x, 436, o.tur === 'altin' ? '#ffd84d' : '#a7bd3f', 5); if (dolu >= 8) { dolu = 0; sepet++; puanla(10); sac(sx, 430, '#fff2a8', 22); } }
      } else if (o.y > 505) o.bitti = true;
    }
    dusen = dusen.filter((o) => !o.bitti);
    durum.bilgi = sepet + ' sepet, ' + Math.max(0, Math.ceil(SURE - durum.t)) + ' sn';
    if (durum.t >= SURE) bitir(true, 'Fırtına geldi ama ' + sepet + ' sepet zeytin kurtuldu.');
  },
  ciz(g) {
    const zor = sik(durum.t / SURE, 0, 1);
    gok(g, simsek < 0 ? ['#9fb4c9', '#c9d2cf', '#e8d9a8'] : zor > 0.6 ? ['#27313f', '#48505a', '#8c7a58'] : ['#3c4d63', '#7f8b8c', '#e0b06a']);
    if (simsek < 0) cizgi(g, '#fffbe0', 5, [700, 60, 672, 130, 704, 138, 660, 230, 690, 238, 655, 330]);
    for (let i = 0; i < 6; i++) { const x = (i * 210 + durum.t * 14) % 1240 - 140; oval(g, x, 44 + i % 3 * 20, 130, 34, 0, '#232c38b0'); oval(g, x + 60, 62 + i % 2 * 20, 90, 28, 0, '#313c4ab0'); }
    cokgen(g, '#5d6f55', [0, 350, 160, 285, 330, 335, 520, 270, 720, 330, 960, 280, 960, 540, 0, 540]); cokgen(g, '#47593f', [0, 400, 220, 340, 460, 385, 700, 345, 960, 395, 960, 540, 0, 540]);
    for (let i = 0; i < 9; i++) { const x = 40 + i * 112, y = 372 + (i % 2) * 16; kutu(g, x - 3, y, 7, 26, 2, '#3b2f22'); oval(g, x, y - 6, 27, 20, 0, '#37492f'); oval(g, x - 8, y - 12, 14, 9, 0, '#5c7445'); }
    cokgen(g, '#6d4f2e', [0, 462, 960, 452, 960, 540, 0, 540]); for (let i = 0; i < 7; i++) cizgi(g, '#0000001f', 4, [i * 170 - 60, 540, 330 + i * 52, 458]);
    agac(g, 95, 1); agac(g, 865, -1);
    for (let i = 0; i < 46; i++) { const x = sabit(i) * W, y = 70 + sabit(i + 50) * 46, e = Math.sin(durum.t * 2 + i) * 0.2 + ruzgar * 0.004; oval(g, x, y, 25, 8, e + sabit(i + 9) * 2 - 1, ['#7f9a5a', '#56713f', '#9fb57a'][i % 3]); }
    for (let i = 0; i < 14; i++) tane(g, 60 + i * 65, 118 + sabit(i + 7) * 20, 0.3, 'zeytin', 0.8);
    for (let i = 0; i < 26 * zor; i++) { const x = (sabit(i) * 1100 + durum.t * ruzgar) % 1000, y = (sabit(i + 31) * 600 + durum.t * 700) % 560; cizgi(g, '#dbe9f355', 2, [x, y, x + ruzgar * 0.08, y + 18]); }
    for (const o of dusen) tane(g, o.x, o.y, o.d, o.tur, 1.35);
    sepetCiz(g, sx, 436, dolu);
  },
};
function agac(g, x, yon) { cokgen(g, '#5a4632', [x - 26, 500, x - 14, 380, x - 30 * yon, 250, x - 60 * yon, 120, x - 20 * yon, 110, x + 14 * yon, 230, x + 60 * yon, 130, x + 86 * yon, 140, x + 22 * yon, 290, x + 22, 390, x + 36, 500]); cizgi(g, '#7b6248', 4, [x - 4, 480, x + 2, 390, x - 6 * yon, 290]); daire(g, x + 4, 350, 9, '#3d2f21'); }
function tane(g, x, y, d, tur, o) {
  if (tur === 'dolu') { daire(g, x, y, 11 * o, '#cfe6f2'); daire(g, x - 3 * o, y - 4 * o, 4 * o, '#ffffff'); cizgi(g, '#e9f6ff70', 3, [x, y - 20 * o, x, y - 42 * o]); return; }
  const r = tur === 'altin' ? ['#f0b91e', '#fff0a0'] : ['#5f7324', '#b4c95a'];
  g.save(); g.translate(x, y); g.rotate(Math.sin(d) * 0.6); oval(g, 9 * o, -14 * o, 11 * o, 4 * o, -0.5, '#7f9a5a'); oval(g, 0, 0, 9 * o, 12 * o, 0, r[0]); oval(g, -3 * o, -4 * o, 2.6 * o, 4.5 * o, 0.3, r[1]); g.restore();
}
function sepetCiz(g, x, y, n) {
  oval(g, x, y + 62, 66, 9, 0, '#00000040'); yay(g, x, y + 6, 50, Math.PI, Math.PI * 2, '#8a5a2b', 7);
  for (let i = 0; i < n; i++) tane(g, x - 34 + (i % 5) * 17, y - 1 - Math.floor(i / 5) * 9, i, 'zeytin', 1);
  cokgen(g, '#c98d4b', [x - 60, y + 6, x + 60, y + 6, x + 46, y + 62, x - 46, y + 62]);
  for (let s = 0; s < 4; s++) for (let i = 0; i < 8; i++) if ((i + s) % 2) kutu(g, x - 50 + s * 3 + i * (13 - s * 0.8), y + 12 + s * 12, 11, 9, 2, '#a76c32');
  kutu(g, x - 64, y, 128, 11, 5, '#e2ac68');
}
`,
  pozlar: [
    'durum.t=24;ruzgar=60;sx=430;dolu=6;simsek=2;dusen=[["zeytin",250,210],["altin",430,330],["zeytin",560,250],["dolu",690,300],["zeytin",350,390],["zeytin",620,180],["dolu",200,350]].map(([tur,x,y],i)=>({tur,x,y,d:i}));',
    'durum.t=52;ruzgar=-90;sx=600;dolu=4;simsek=-.1;dusen=[["zeytin",560,360],["dolu",430,280],["zeytin",330,220],["dolu",760,370],["altin",660,220],["zeytin",240,400]].map(([tur,x,y],i)=>({tur,x,y,d:i}));',
    'durum.t=8;ruzgar=20;sx=300;dolu=3;simsek=2;dusen=[["zeytin",310,300],["zeytin",520,230],["zeytin",700,340],["dolu",800,240]].map(([tur,x,y],i)=>({tur,x,y,d:i}));',
  ],
};
