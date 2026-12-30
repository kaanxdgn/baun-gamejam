import type { OrnekOyun } from './cekirdek';

export const hataAyikla: OrnekOyun = {
  ad: 'Hata Ayıkla', renk: { zemin: '#0c1a24', vurgu: '#5ff0b0' },
  ipucu: 'Ok tuşlarıyla, fareyle veya parmağınla dolaş. Dağılmış parçaları al, aynı biçimdeki boşluğa götür. Böceklere yakalanma.',
  nasil: 'Ok tuşları, fare veya parmakla dolaş. Parçanın üstünden geçince alırsın, aynı biçimdeki boşluğa değince yerine oturur. Böceklerden kaç. Dört bölüm var.',
  kod: String.raw`
const SATIR = [92, 212, 332, 452], RENK = ['#ff6b7a', '#ffc857', '#5ab8ff', '#c58bff'];
let bolum, ben, parca, bosluk, bocek, elde, mola;
function kur() {
  const sira = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  bosluk = SATIR.map((y, i) => ({ x: 300 + Math.floor(rast(0, 5)) * 90, y, tur: sira[i], dolu: false }));
  parca = [0, 1, 2, 3].map((tur, i) => ({ tur, x: i % 2 ? rast(830, 910) : rast(50, 130), y: [152, 392, 272, 60][i], al: false }));
  bocek = Array.from({ length: 2 + bolum }, (_, i) => ({ x: rast(320, 800), y: [152, 272, 392][i % 3] + (i > 2 ? rast(-12, 12) : 0), v: (i % 2 ? 1 : -1) * (85 + bolum * 24 + i * 9), t: rast(0, 9) }));
  ben = { x: 480, y: 510, sersem: 1 }; elde = null; mola = 0;
}
const OYUN = {
  baslat() { bolum = 0; kur(); },
  guncelle(dt) {
    const p = giris.isaret; let x = giris.x, y = giris.y;
    if (x || y) p.kullanildi = false; else if (p.kullanildi && uzak(p, ben) > 8) { const u = uzak(p, ben); x = (p.x - ben.x) / u; y = (p.y - ben.y) / u; }
    const n = Math.max(1, Math.hypot(x, y)); ben.x = sik(ben.x + x / n * 265 * dt, 24, W - 24); ben.y = sik(ben.y + y / n * 265 * dt, 24, H - 24); ben.sersem = Math.max(0, ben.sersem - dt);
    if (x) ben.yon = Math.sign(x);
    if (mola) { if ((mola -= dt) <= 0) { if (++bolum >= 4) return bitir(true, 'Bütün satırlar yerinde, program çalışıyor.'); kur(); } return; }
    if (!elde) { const k = parca.find((q) => !q.al && uzak(q, ben) < 40); if (k) { k.al = true; elde = k; } }
    else { const b = bosluk.find((q) => !q.dolu && q.tur === elde.tur && uzak(q, ben) < 46); if (b) { b.dolu = true; elde = null; puanla(15); sac(b.x, b.y, RENK[b.tur], 20); if (bosluk.every((q) => q.dolu)) { puanla(25); mola = 0.9; } } }
    for (const b of bocek) { b.x += b.v * dt; b.t += dt; if (b.x < 190 || b.x > 780) { b.v *= -1; b.x = sik(b.x, 190, 780); } if (!ben.sersem && uzak(b, ben) < 32) { canGit(); ben.sersem = 1.8; sac(ben.x, ben.y, '#5ff0b0', 18); if (elde) { elde.al = false; elde.x = elde.tur % 2 ? 870 : 90; elde.y = 272; elde = null; } } }
    durum.bilgi = 'Bölüm ' + (bolum + 1) + ' / 4, ' + bosluk.filter((q) => q.dolu).length + ' satır tamam';
  },
  ciz(g) {
    gok(g, ['#0e2430', '#103340', '#0c2230']);
    for (let i = 0; i < 30; i++) { const x = Math.floor(sabit(i) * 24) * 40 + 10, y = Math.floor(sabit(i + 60) * 14) * 40 + 10, u = 40 + Math.floor(sabit(i + 9) * 4) * 40, k = i % 2 ? 40 : -40; cizgi(g, '#1f6a66', 3, [x, y, x + u, y, x + u + 40, y + k]); daire(g, x, y, 5, '#2f8f82'); daire(g, x + u + 40, y + k, 5, '#2f8f82'); const a = (durum.t * 0.5 + sabit(i)) % 1; daire(g, x + u * a, y, 3, '#a8ffe0'); }
    for (const x of [18, 798]) { kutu(g, x, 18, 144, 504, 14, '#0a1820c0'); for (let i = 0; i < 9; i++) { kutu(g, x === 18 ? 6 : 938, 42 + i * 54, 16, 24, 3, '#c9a24a'); } }
    SATIR.forEach((y, s) => {
      const b = bosluk[s], hepsi = b.dolu; kutu(g, 184, y - 38, 592, 76, 10, '#050d13'); kutu(g, 187, y - 35, 586, 70, 8, hepsi ? '#133a35' : '#152633'); for (let k = 0; k <= s; k++) kutu(g, 200, y - 20 + k * 11, 18, 5, 2, '#4a6b7a');
      for (let k = 0; k < 6; k++) { const x = 255 + k * 90; if (Math.abs(x + 45 - b.x) < 5 || Math.abs(x - 45 - b.x) < 5) continue; const w = 34 + sabit(s * 9 + k) * 38; kutu(g, x - w / 2, y - 9, w, 18, 6, ['#3f7f8c', '#59768a', '#36677c', '#6d8f7a'][(s + k) % 4]); }
      if (b.dolu) sekil(g, b.x, b.y, b.tur, 1); else { kutu(g, b.x - 37, b.y - 31, 74, 62, 10, '#050d13'); const n = 0.85 + Math.sin(durum.t * 4 + s) * 0.05; g.globalAlpha = 0.38; sekil(g, b.x, b.y, b.tur, n); g.globalAlpha = 1; yay(g, b.x, b.y, 29, 0, 6.28, elde && elde.tur === b.tur ? '#ffffff' : '#ffffff40', 2.5); }
      daire(g, 752, y, 7, hepsi ? '#5ff0b0' : '#ff5a5a'); isilti(g, 752, y, 26, hepsi ? '#5ff0b0' : '#ff5a5a');
    });
    for (const q of parca) if (!q.al) { isilti(g, q.x, q.y, 48, RENK[q.tur]); sekil(g, q.x, q.y + Math.sin(durum.t * 3 + q.tur) * 4, q.tur, 1); }
    for (const b of bocek) bocekCiz(g, b);
    if (!ben.sersem || Math.floor(ben.sersem * 9) % 2 === 0) robot(g);
  },
};
function sekil(g, x, y, tur, o) {
  const r = RENK[tur], a = 24 * o;
  if (tur === 0) daire(g, x, y, a, r); if (tur === 1) cokgen(g, r, [x, y - a * 1.1, x + a * 1.15, y + a * 0.85, x - a * 1.15, y + a * 0.85]); if (tur === 2) kutu(g, x - a, y - a * 0.9, a * 2, a * 1.8, 5, r); if (tur === 3) cokgen(g, r, [x, y - a * 1.2, x + a * 1.2, y, x, y + a * 1.2, x - a * 1.2, y]);
  cizgi(g, '#0c1a24', 4 * o, [x - 9 * o, y - 2 * o, x + 9 * o, y - 2 * o]); cizgi(g, '#0c1a24', 4 * o, [x - 9 * o, y + 7 * o, x + 3 * o, y + 7 * o]);
}
function bocekCiz(g, b) {
  const s = Math.sign(b.v), w = Math.sin(b.t * 16) * 5; for (const k of [-11, 0, 11]) for (const y of [-1, 1]) cizgi(g, '#ff8a5a', 3, [b.x + k, b.y + 8 * y, b.x + k + w * y * (k ? 1 : -1), b.y + 23 * y]);
  oval(g, b.x, b.y, 22, 15, 0, '#d9382f'); oval(g, b.x - 4 * s, b.y - 5, 13, 5, 0, '#ff7a62'); cizgi(g, '#6d1216', 3, [b.x - 20 * s, b.y, b.x + 9 * s, b.y]); daire(g, b.x + 19 * s, b.y, 9, '#4a1015'); daire(g, b.x + 23 * s, b.y - 4, 2.6, '#ffffff'); daire(g, b.x + 23 * s, b.y + 4, 2.6, '#ffffff'); daire(g, b.x - 6 * s, b.y - 7, 3, '#6d1216'); daire(g, b.x - 6 * s, b.y + 7, 3, '#6d1216');
}
function robot(g) {
  const x = ben.x, y = ben.y + Math.sin(durum.t * 6) * 2, s = ben.yon || 1; isilti(g, x, y, 54, '#5ff0b0'); oval(g, x, y + 25, 17, 4, 0, '#00000060'); cizgi(g, '#5ff0b0', 3, [x, y - 18, x, y - 29]); daire(g, x, y - 31, 4.5, '#ffffff'); kutu(g, x - 21, y - 19, 42, 34, 11, '#5ff0b0'); kutu(g, x - 16, y - 14, 32, 22, 7, '#0c1a24'); daire(g, x - 6 + 3 * s, y - 3, 3.6, '#a8ffe0'); daire(g, x + 7 + 3 * s, y - 3, 3.6, '#a8ffe0'); kutu(g, x - 13, y + 14, 10, 9, 3, '#2fa07a'); kutu(g, x + 3, y + 14, 10, 9, 3, '#2fa07a');
  if (elde) sekil(g, x, y - 58, elde.tur, 0.8);
}
`,
  pozlar: [
    'bolum=2;kur();durum.t=2;ben={x:560,y:276,sersem:0,yon:1};bosluk.forEach((b,i)=>{b.dolu=i===0});elde={tur:bosluk[2].tur};parca=parca.filter(p=>p.tur!==bosluk[0].tur&&p.tur!==elde.tur);bocek=[{x:300,y:152,v:1,t:.1},{x:700,y:392,v:-1,t:.4},{x:360,y:272,v:-1,t:.3}];',
    'bolum=3;kur();durum.t=5;ben={x:170,y:150,sersem:0,yon:-1};bosluk.forEach((b,i)=>{b.dolu=i>1});parca=parca.filter(p=>bosluk.some(b=>!b.dolu&&b.tur===p.tur));bocek=[{x:500,y:152,v:-1,t:.1},{x:420,y:272,v:1,t:.4},{x:650,y:392,v:-1,t:.3},{x:300,y:400,v:1,t:.2}];',
    'bolum=0;kur();durum.t=1;ben.sersem=0;bocek=[{x:350,y:152,v:1,t:.1},{x:620,y:272,v:-1,t:.4}];',
  ],
};
