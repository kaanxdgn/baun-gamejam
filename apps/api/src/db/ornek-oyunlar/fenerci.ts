import type { OrnekOyun } from './cekirdek';

export const fenerci: OrnekOyun = {
  ad: 'Fenerci', renk: { zemin: '#071426', vurgu: '#ffd35c' },
  ipucu: 'Işığı ok tuşlarıyla, fareyle veya parmağınla döndür. Yeterince aydınlanan gemi limana döner, karanlıkta kalan kayalara çarpar.',
  nasil: 'Sol ve sağ ok tuşları, fare veya parmakla feneri döndür. Gemiyi çemberi dolana kadar ışıkta tut, limana girsin. Sabaha kadar dayan.',
  kod: String.raw`
const FX = 480, FY = 372, GECE = 75, KAYA = [[60, 452, 1.1], [170, 474, 0.8], [270, 462, 0.7], [700, 464, 0.75], [800, 474, 0.9], [905, 452, 1.15]];
let aci, gemiler, sayac, kurtulan;
const OYUN = {
  baslat() { aci = -Math.PI / 2; gemiler = []; sayac = 0.6; kurtulan = 0; },
  guncelle(dt) {
    const p = giris.isaret;
    if (giris.x) { aci += giris.x * 1.9 * dt; p.kullanildi = false; }
    else if (p.kullanildi && p.y < FY + 60) { const h = Math.atan2(Math.min(p.y, FY - 4) - FY, p.x - FX); aci += sik(h - aci, -3.2 * dt, 3.2 * dt); }
    aci = sik(aci, -Math.PI + 0.06, -0.06);
    const zor = durum.t / GECE;
    if ((sayac -= dt) <= 0) { sayac = rast(2.5, 3.4) - zor * 1.2; gemiler.push({ x: rast(90, 870), y: -20, isik: 0, tur: Math.floor(rast(0, 3)), hiz: rast(28, 36) + zor * 18, kurtuldu: false }); }
    for (const s of gemiler) {
      if (s.kurtuldu) {
        const hx = s.x < FX ? 375 : 585, u = Math.hypot(hx - s.x, 445 - s.y);
        if (u < 8) { s.bitti = true; puanla(10); kurtulan++; sac(hx, 440, '#ffd35c', 12); } else { s.x += (hx - s.x) / u * 120 * dt; s.y += (445 - s.y) / u * 120 * dt; }
        continue;
      }
      const fark = Math.abs(Math.atan2(s.y - FY, s.x - FX) - aci);
      s.isik = sik(s.isik + (fark < 0.15 ? dt * 0.95 : -dt * 0.12), 0, 1);
      if (s.isik >= 1) { s.kurtuldu = true; puanla(5); }
      const k = s.x < FX ? 170 : 790;
      s.y += s.hiz * dt; s.x += sik(k - s.x, -14, 14) * dt;
      if (s.y > 432) { s.bitti = true; sac(s.x, 440, '#d8ecff', 24); canGit(); }
    }
    gemiler = gemiler.filter((s) => !s.bitti);
    durum.bilgi = 'Sabaha ' + Math.max(0, Math.ceil(GECE - durum.t)) + ' sn';
    if (durum.t >= GECE) bitir(true, 'Güneş doğdu, ' + kurtulan + ' gemi limana ulaştı.');
  },
  ciz(g) {
    const s = sik(durum.t / GECE, 0, 1);
    gok(g, s > 0.8 ? ['#16305c', '#27578a', '#3b7a9c'] : ['#081a38', '#0f3157', '#17506f']);
    for (let i = 0; i < 70; i++) { const y = 20 + sabit(i) * 500, x = (sabit(i + 90) * 1000 + durum.t * (4 + i % 5)) % 1000 - 20; cizgi(g, i % 3 ? '#ffffff14' : '#8fd6ff2e', 2.5, [x, y, x + 9, y - 4, x + 18, y, x + 27, y - 4, x + 36, y]); }
    // Işık huzmesi
    const B = 640, d = g.createRadialGradient(FX, FY, 10, FX, FY, B); d.addColorStop(0, '#fff3b8e6'); d.addColorStop(0.45, '#ffe07a70'); d.addColorStop(1, '#ffe07a00');
    g.fillStyle = d; g.beginPath(); g.moveTo(FX, FY); g.arc(FX, FY, B, aci - 0.15, aci + 0.15); g.closePath(); g.fill();
    for (const k of KAYA) kaya(g, k[0], k[1], k[2]);
    for (const y of [330, 584]) { kutu(g, y, 452, 92, 13, 3, '#8a5a35'); for (let i = 0; i < 4; i++) kutu(g, y + 6 + i * 25, 460, 7, 40, 2, '#5d3a22'); daire(g, y < FX ? y + 6 : y + 86, 445, 5, '#7dffb2'); isilti(g, y < FX ? y + 6 : y + 86, 445, 26, '#7dffb2'); }
    for (const s of gemiler) gemi(g, s);
    // Ada ve fener
    cokgen(g, '#1c2b33', [400, 540, 418, 492, 446, 476, 520, 474, 548, 494, 566, 540]); cokgen(g, '#31474f', [418, 492, 446, 476, 520, 474, 500, 496, 450, 500]);
    kutu(g, 512, 456, 40, 30, 2, '#e9dfc7'); cokgen(g, '#b8432f', [506, 458, 532, 438, 558, 458]); kutu(g, 526, 466, 11, 11, 1, '#ffd35c');
    cokgen(g, '#f3ead6', [455, 484, 464, 392, 496, 392, 505, 484]); cokgen(g, '#c8452f', [458, 455, 461, 428, 499, 428, 502, 455]); cokgen(g, '#00000022', [488, 392, 496, 392, 505, 484, 490, 484]);
    kutu(g, 474, 462, 12, 22, 5, '#4b3226'); kutu(g, 456, 386, 48, 8, 2, '#273640'); kutu(g, 466, 360, 28, 27, 2, '#fff0b0'); cizgi(g, '#273640', 2.5, [480, 360, 480, 386]); cokgen(g, '#b8432f', [460, 361, 480, 342, 500, 361]); daire(g, 480, 340, 4, '#273640');
    isilti(g, FX, FY, 62, '#fff0b0');
  },
};
function kaya(g, x, y, o) {
  oval(g, x, y + 34 * o, 74 * o, 14 * o, 0, '#bfe6ff30');
  cokgen(g, '#26343d', [x - 58 * o, y + 36 * o, x - 40 * o, y - 6 * o, x - 14 * o, y - 32 * o, x + 14 * o, y - 14 * o, x + 34 * o, y - 24 * o, x + 60 * o, y + 36 * o]);
  cokgen(g, '#445963', [x - 40 * o, y - 6 * o, x - 14 * o, y - 32 * o, x - 6 * o, y + 6 * o, x - 30 * o, y + 20 * o]); cokgen(g, '#3a4d57', [x + 14 * o, y - 14 * o, x + 34 * o, y - 24 * o, x + 40 * o, y + 16 * o]);
}
function gemi(g, s) {
  const x = s.x, y = s.y + Math.sin(durum.t * 2 + x) * 2, parlak = s.isik > 0.25, govde = parlak ? ['#d6543c', '#e58a2f', '#4f9d8a'][s.tur] : '#223a52', yelken = parlak ? '#fff4d8' : '#4a6480';
  oval(g, x, y + 15, 36, 6, 0, '#ffffff26');
  cokgen(g, govde, [x - 32, y - 2, x + 34, y - 2, x + 22, y + 15, x - 23, y + 15]); cizgi(g, '#ffffff50', 2.5, [x - 28, y + 3, x + 30, y + 3]);
  cizgi(g, parlak ? '#7a5334' : '#1a2b3d', 4, [x, y - 2, x, y - 50]);
  if (s.tur === 1) { kutu(g, x - 20, y - 18, 27, 16, 2, yelken); kutu(g, x + 10, y - 30, 11, 28, 2, govde); daire(g, x - 13, y - 10, 3, '#24445f'); daire(g, x - 3, y - 10, 3, '#24445f'); }
  else { cokgen(g, yelken, [x + 4, y - 48, x + 29, y - 9, x + 4, y - 9]); cokgen(g, parlak ? '#f0d9a8' : '#3d566f', [x - 4, y - 42, x - 25, y - 9, x - 4, y - 9]); }
  if (!s.kurtuldu) { yay(g, x, y - 16, 45, 0, 6.28, '#ffffff2e', 4); if (s.isik > 0.02) yay(g, x, y - 16, 45, -1.57, -1.57 + s.isik * 6.28, '#ffd35c', 5); }
}
`,
  pozlar: [
    'durum.t=20; aci=-2.2; gemiler=[{x:285,y:112,isik:.72,tur:0},{x:690,y:88,isik:.1,tur:2},{x:800,y:235,isik:0,tur:1},{x:120,y:300,isik:.15,tur:2}];',
    'durum.t=48; aci=-.75; gemiler=[{x:690,y:178,isik:.55,tur:1},{x:180,y:120,isik:.05,tur:0},{x:300,y:352,isik:1,tur:2,kurtuldu:true},{x:420,y:70,isik:.4,tur:0}];',
    'durum.t=66; aci=-1.57; gemiler=[{x:485,y:92,isik:.85,tur:2},{x:755,y:300,isik:.2,tur:0},{x:210,y:235,isik:0,tur:1},{x:640,y:385,isik:1,tur:0,kurtuldu:true}];',
  ],
};
