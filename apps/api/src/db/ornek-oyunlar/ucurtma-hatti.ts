import type { OrnekOyun } from './cekirdek';

export const ucurtmaHatti: OrnekOyun = {
  ad: 'Uçurtma Hattı', renk: { zemin: '#1f4f73', vurgu: '#ffcf4a' },
  ipucu: 'Yükselmek için boşluğu, yukarı oku veya ekranı basılı tut; bırakınca süzülürsün. Tellere değmeden yirmi mektup topla.',
  nasil: 'Boşluk, yukarı ok, fare veya parmakla basılı tut: uçurtma yükselir. Bırakınca alçalır. İki elektrik telinin arasında kalıp mektupları topla.',
  kod: String.raw`
const DIREK = 380, HEDEF = 20;
let direkler, mektup, uc, yol, kuyruk, topla;
function direkEkle() { const n = direkler.length, zor = sik(n / 24, 0, 1), son = direkler[n - 1], orta = son ? sik(son.o + rast(-95 - 45 * zor, 95 + 45 * zor), 170, 330) : 250, ara = n < 2 ? 260 : 232 - 62 * zor; direkler.push({ o: orta, u: orta - ara / 2, a: orta + ara / 2 }); if (n > 1) { mektup.push({ x: (n - 0.5) * DIREK, k: rast(-0.5, 0.5) }); if (n % 2) mektup.push({ x: (n - 0.16) * DIREK, k: rast(-0.3, 0.3) }); } }
function tel(x, hangi) { const i = Math.max(0, Math.floor(x / DIREK)), u = sik(x / DIREK - i, 0, 1), a = direkler[i], b = direkler[i + 1]; return a[hangi] + (b[hangi] - a[hangi]) * u + 100 * u * (1 - u); }
const OYUN = {
  baslat() { direkler = []; mektup = []; for (let i = 0; i < 6; i++) direkEkle(); yol = 0; uc = { y: 262, vy: 0, sersem: 1.2 }; kuyruk = []; topla = 0; },
  guncelle(dt) {
    const hiz = 215 + Math.min(110, durum.t * 2), yuksel = giris.y < 0 || giris.isaret.basili || boslukBasili;
    yol += hiz * dt; while (direkler.length * DIREK < yol + 1600) direkEkle();
    uc.vy = sik(uc.vy + (yuksel ? -760 : 560) * dt, -270, 260); uc.y += uc.vy * dt; uc.sersem = Math.max(0, uc.sersem - dt);
    const x = yol + 230, ust = tel(x, 'u'), alt = tel(x, 'a');
    if (uc.y - 19 < ust || uc.y + 19 > alt) { if (!uc.sersem) { canGit(); sac(230, uc.y, '#fff3a0', 20); uc.sersem = 1.6; } uc.vy = 0; uc.y += (sik(uc.y, ust + 45, alt - 45) - uc.y) * 0.25; }
    kuyruk.unshift({ x, y: uc.y }); if (kuyruk.length > 34) kuyruk.pop();
    for (const m of mektup) { const y = mektupY(m); if (!m.al && Math.abs(m.x - x) < 34 && Math.abs(y - uc.y) < 36) { m.al = true; topla++; puanla(10); sac(230, y, '#ffffff', 9); } }
    mektup = mektup.filter((m) => !m.al && m.x > yol - 60);
    durum.bilgi = topla + ' / ' + HEDEF + ' mektup'; if (topla >= HEDEF) { puanla(durum.can * 20); bitir(true, 'Kayıp mektupların hepsi yerine ulaştı.'); }
  },
  ciz(g) {
    gok(g, ['#4fa3d8', '#93cfe8', '#fbe7c0']); daire(g, 800, 110, 44, '#fff3c4'); isilti(g, 800, 110, 120, '#fff3c4');
    for (let i = 0; i < 6; i++) { const x = (i * 230 - yol * 0.12) % 1380; bulut(g, x < -180 ? x + 1380 : x, 70 + sabit(i) * 130, 0.7 + sabit(i + 4) * 0.6); }
    for (const [hiz, y, renk] of [[0.2, 400, '#8fb7a0'], [0.4, 440, '#6d9f77']]) { const n = [0, 540]; for (let x = 0; x <= W; x += 40) n.push(x, y + Math.sin((x + yol * hiz) * 0.008) * 32 + Math.sin((x + yol * hiz) * 0.021) * 10); n.push(W, 540); cokgen(g, renk, n); }
    for (let i = 0; i < 9; i++) { const x = ((i * 150 - yol * 0.6) % 1350 + 1350) % 1350 - 120, y = 478; if (sabit(i) > 0.35) { kutu(g, x, y - 32, 58, 42, 2, ['#f5e4c3', '#eec9a8', '#dfe5d8'][i % 3]); cokgen(g, '#c8553d', [x - 8, y - 30, x + 29, y - 58, x + 66, y - 30]); kutu(g, x + 10, y - 18, 13, 13, 1, '#5b7f95'); kutu(g, x + 34, y - 16, 13, 26, 1, '#7a4c37'); } else { kutu(g, x + 20, y - 20, 9, 32, 2, '#6a4a2f'); oval(g, x + 24, y - 40, 28, 32, 0, '#4d8355'); } }
    g.fillStyle = '#56834f'; g.fillRect(0, 486, W, 60); g.save(); g.translate(-yol, 0);
    const ilk = Math.max(0, Math.floor(yol / DIREK) - 1), son = Math.min(direkler.length - 1, ilk + 5);
    for (let i = ilk; i <= son; i++) { const x = i * DIREK, d = direkler[i]; cokgen(g, '#6b4a33', [x - 8, 500, x - 5, d.u - 34, x + 5, d.u - 34, x + 8, 500]); for (const y of [d.u, d.a]) { kutu(g, x - 36, y - 13, 72, 8, 2, '#553824'); for (const k of [-28, 0, 28]) kutu(g, x + k - 4, y - 8, 8, 12, 3, '#d8f0ee'); } }
    for (const h of ['u', 'a']) for (const kay of [-4, 4]) { const n = []; for (let x = ilk * DIREK; x <= Math.min((son - 0.01) * DIREK, yol + W + 40); x += 19) n.push(x, tel(x, h) + (h === 'u' ? -4 : 4) + kay); if (n.length > 3) cizgi(g, '#2a2f3c', 3, n); }
    for (const m of mektup) if (m.x < yol + W + 50) zarf(g, m.x, mektupY(m) + Math.sin(durum.t * 4 + m.x) * 4);
    kuyruk.forEach((k, i) => { if (i % 6 === 5) { const y = k.y + 18 + Math.sin(durum.t * 9 - i * 0.6) * 5, x = k.x - 14 - i * 0.6; cokgen(g, ['#ffcf4a', '#ff7a59', '#ffffff'][Math.floor(i / 6) % 3], [x - 9, y - 7, x, y, x - 9, y + 7]); cokgen(g, ['#ffcf4a', '#ff7a59', '#ffffff'][Math.floor(i / 6) % 3], [x + 9, y - 7, x, y, x + 9, y + 7]); } });
    if (kuyruk.length > 1) { const n = []; kuyruk.forEach((k, i) => n.push(k.x - 14 - i * 0.6, k.y + 18 + Math.sin(durum.t * 9 - i * 0.6) * 5)); cizgi(g, '#ffffffb0', 2, n); }
    if (!uc.sersem || Math.floor(uc.sersem * 9) % 2 === 0) { g.save(); g.translate(yol + 230, uc.y); g.rotate(0.75 + uc.vy * 0.0011); cokgen(g, '#ff5d4a', [0, -36, 25, 0, 0, 0]); cokgen(g, '#ffcf4a', [25, 0, 0, 40, 0, 0]); cokgen(g, '#2c7fb8', [0, 40, -25, 0, 0, 0]); cokgen(g, '#fff4dc', [-25, 0, 0, -36, 0, 0]); cizgi(g, '#5b3a2a', 2.5, [0, -36, 0, 40]); cizgi(g, '#5b3a2a', 2.5, [-25, 0, 25, 0]); g.restore(); }
    g.restore();
  },
};
const mektupY = (m) => { const u = tel(m.x, 'u'), a = tel(m.x, 'a'); return (u + a) / 2 + m.k * (a - u) * 0.42; };
function bulut(g, x, y, o) { for (const [i, j, r] of [[0, 0, 28], [32, -12, 36], [70, -4, 30], [100, 6, 20]]) daire(g, x + i * o, y + j * o, r * o, '#ffffffd0'); kutu(g, x - 24 * o, y, 142 * o, 27 * o, 13 * o, '#ffffffd0'); }
function zarf(g, x, y) { isilti(g, x, y, 36, '#fffbe0'); kutu(g, x - 20, y - 14, 40, 28, 4, '#fffaf0'); cizgi(g, '#c9a36a', 2.5, [x - 17, y - 11, x, y + 3, x + 17, y - 11]); daire(g, x, y + 3, 5, '#d6493a'); }
let boslukBasili = false;
if (typeof document !== 'undefined') { addEventListener('keydown', (e) => { if (e.key === ' ') boslukBasili = true; }); addEventListener('keyup', (e) => { if (e.key === ' ') boslukBasili = false; }); addEventListener('blur', () => { boslukBasili = false; }); }
`,
  pozlar: [
    'yol=520;uc.sersem=0;durum.t=3;uc.y=(tel(750,"u")+tel(750,"a"))/2-14;uc.vy=-120;kuyruk=Array.from({length:34},(_,i)=>({x:750-i*4,y:uc.y+i*1.5}));',
    'for(let i=0;i<14;i++)direkEkle();yol=5000;uc.sersem=0;durum.t=30;mektup=[{x:5470,k:0},{x:5650,k:.3},{x:5880,k:-.3}];uc.y=(tel(5230,"u")+tel(5230,"a"))/2;uc.vy=130;kuyruk=Array.from({length:34},(_,i)=>({x:5230-i*5,y:uc.y-i*1.7}));',
    'yol=1010;uc.sersem=0;durum.t=6;uc.y=(tel(1240,"u")+tel(1240,"a"))/2+10;kuyruk=Array.from({length:34},(_,i)=>({x:1240-i*4,y:uc.y+Math.sin(i*.2)*12}));',
  ],
};
