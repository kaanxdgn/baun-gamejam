import type { OrnekOyun } from './cekirdek';

export const kucukDev: OrnekOyun = {
  ad: 'Küçük Dev', renk: { zemin: '#241a3a', vurgu: '#ff9d5c' },
  ipucu: 'Ok tuşlarıyla yürü, yukarı ok veya boşlukla zıpla. Dokunmatikte devin önüne basılı tut, ekranın üst yarısına dokununca zıplar.',
  nasil: 'Sağ ve sol ok tuşları yürütür, yukarı ok veya boşluk zıplatır. Dokunmatikte gideceğin yana basılı tut, üst yarıya dokununca zıplar. Çatılardan düşme, evine ulaş.',
  kod: String.raw`
const SON = 5200;
let cati, isik, kus, dev, kam, hava, yonu;
const OYUN = {
  baslat() {
    cati = [{ x: -200, w: 620, y: 420 }]; isik = []; kus = []; let x = 420, y = 420;
    while (x < SON) { const ara = rast(70, 125), w = rast(190, 400); y = sik(y + rast(-75, 80), 300, 455); x += ara; cati.push({ x, w, y }); for (let k = 0; k < 3; k++) isik.push({ x: x + 40 + k * (w - 80) / 2, y: y - 46 - (k === 1 ? 62 : 0) }); if (w > 290 && x > 900) kus.push({ a: x + 60, b: x + w - 50, x: x + 90, y: y - 16, v: rast(55, 100) }); x += w; }
    cati.push({ x: x + 70, w: 900, y: 420, ev: true }); dev = { x: 120, y: 420, vy: 0, yerde: true, son: cati[0], sersem: 0 }; kam = 0; hava = 0; yonu = 1;
  },
  guncelle(dt) {
    const p = giris.isaret; let x = giris.x, zipla = giris.adim === 'yukari' || giris.eylem;
    if (p.basili) { const f = p.x - (dev.x - kam); if (Math.abs(f) > 25) x = Math.sign(f); if (p.yeni && p.y < H / 2) zipla = true; }
    if (x) yonu = x;
    dev.x = Math.max(20, dev.x + x * 285 * dt); dev.yuru = x ? (dev.yuru || 0) + dt * 11 : 0; dev.sersem = Math.max(0, dev.sersem - dt);
    hava = dev.yerde ? 0.1 : hava - dt;
    if (zipla && hava > 0) { dev.vy = -735; dev.yerde = false; hava = 0; sac(dev.x, dev.y, '#ffffff', 4); }
    const onceki = dev.y; dev.vy += 1900 * dt; dev.y += dev.vy * dt; dev.yerde = false;
    for (const c of cati) if (dev.vy >= 0 && onceki <= c.y + 6 && dev.y >= c.y && dev.x > c.x - 12 && dev.x < c.x + c.w + 12) { dev.y = c.y; dev.vy = 0; dev.yerde = true; dev.son = c; }
    if (dev.y > 640) { canGit(); dev.x = Math.max(dev.son.x + 40, 40); dev.y = dev.son.y - 120; dev.vy = 0; dev.sersem = 1.5; }
    for (const i of isik) if (!i.al && Math.abs(i.x - dev.x) < 30 && Math.abs(i.y - (dev.y - 24)) < 38) { i.al = true; puanla(5); sac(i.x - kam, i.y, '#ffe07a', 8); }
    for (const k of kus) { k.x += k.v * dt; if (k.x > k.b || k.x < k.a) { k.v *= -1; k.x = sik(k.x, k.a, k.b); } if (!dev.sersem && Math.abs(k.x - dev.x) < 26 && Math.abs(k.y - (dev.y - 18)) < 30) { if (dev.vy > 60) { k.gitti = true; dev.vy = -520; puanla(10); sac(k.x - kam, k.y, '#cfd6ea', 14); } else { canGit(); dev.sersem = 1.5; dev.vy = -380; } } }
    kus = kus.filter((k) => !k.gitti); kam += (sik(dev.x - 330, 0, 1e9) - kam) * Math.min(1, dt * 7);
    const ev = cati[cati.length - 1]; durum.bilgi = 'Eve ' + Math.max(0, Math.ceil((ev.x + 330 - dev.x) / 40)) + ' adım';
    if (dev.x > ev.x + 330) { puanla(50 + durum.can * 10); bitir(true, 'Küçük dev evinde. Şehir yine onun kadar büyük.'); }
  },
  ciz(g) {
    gok(g, ['#2b1e4d', '#7b3f72', '#f08a5d', '#ffc98a']); daire(g, 700, 300, 74, '#ffe2a8'); isilti(g, 700, 300, 190, '#ffd08a');
    for (const [hiz, taban, renk, isi] of [[0.12, 250, '#6b3d6e', '#ffb67a40'], [0.3, 320, '#46295a', '#ffc98a70']]) for (let i = 0; i < 26; i++) { const x = i * 92 - (kam * hiz) % 92 - 60, n = i + Math.floor(kam * hiz / 92), h = sabit(n + taban) * 130; g.fillStyle = renk; g.fillRect(x, taban + 40 - h, 80, 500); if (sabit(n) > 0.6) cizgi(g, renk, 4, [x + 40, taban + 40 - h, x + 40, taban + 4 - h]); for (let k = 0; k < 6; k++) if (sabit(n * 7 + k) > 0.45) { g.fillStyle = isi; g.fillRect(x + 13 + k % 3 * 21, taban + 60 - h + Math.floor(k / 3) * 32, 11, 15); } }
    g.save(); g.translate(-kam, 0);
    cati.forEach((c, n) => { if (c.x - kam < W && c.x + c.w > kam) bina(g, c, n); });
    for (const i of isik) if (!i.al && i.x > kam - 30 && i.x < kam + W + 30) { const y = i.y + Math.sin(durum.t * 4 + i.x) * 4; isilti(g, i.x, y, 24, '#ffe07a'); kutu(g, i.x - 6, y - 6, 12, 12, 0, '#fff0a8'); }
    for (const k of kus) guvercin(g, k);
    if (dev.sersem === 0 || Math.floor(dev.sersem * 10) % 2 === 0) devCiz(g);
    g.restore();
  },
};
function bina(g, c, n) {
  const r = [['#2a2140', '#51407a'], ['#35203f', '#74436c'], ['#1f2747', '#435089']][n % 3];
  g.fillStyle = r[0]; g.fillRect(c.x, c.y, c.w, 400); g.fillStyle = r[1]; g.fillRect(c.x - 8, c.y, c.w + 16, 14); g.fillStyle = '#ffffff40'; g.fillRect(c.x - 8, c.y, c.w + 16, 3);
  for (let x = 0; x < Math.floor((c.w - 24) / 48); x++) for (let y = 0; y < 4; y++) { g.fillStyle = sabit(n * 31 + x * 7 + y) > 0.42 ? '#ffcf7a' : '#ffffff14'; g.fillRect(c.x + 24 + x * 48, c.y + 38 + y * 50, 24, 28); }
  if (!c.ev && c.w > 230) { g.fillStyle = r[1]; g.fillRect(c.x + c.w - 64, c.y - 30, 26, 30); g.fillStyle = '#ffffff30'; g.fillRect(c.x + c.w - 68, c.y - 34, 34, 6); }
  if (c.ev) { const x = c.x + 330, y = c.y; g.fillStyle = '#f4d9a8'; g.fillRect(x, y - 130, 170, 130); cokgen(g, '#c8553d', [x - 22, y - 126, x + 85, y - 205, x + 192, y - 126]); g.fillStyle = '#5a3a2b'; g.fillRect(x + 20, y - 74, 44, 74); g.fillStyle = '#ffcf5c'; g.fillRect(x + 92, y - 92, 52, 42); isilti(g, x + 118, y - 70, 70, '#ffcf5c'); }
}
/** Yedi piksel boyunda: her karakter bir piksel. */
function devCiz(g) {
  const d = ['.kkk.', '.ttt.', '.tgt.', 'mmmmm', 'tmmmt', '.mmm.', Math.sin(dev.yuru || 0) > 0 ? '.b.b.' : 'b...b'], renk = { k: '#3b2440', t: '#ffd2a6', g: '#2a1a33', m: '#ff7043', b: '#3b2440' }, p = 7;
  g.save(); g.translate(dev.x, dev.y - 49); g.scale(yonu, 1); d.forEach((s, y) => [...s].forEach((h, x) => { if (renk[h]) { g.fillStyle = renk[h]; g.fillRect((x - 2.5) * p, y * p, p + 0.3, p + 0.3); } })); g.fillStyle = '#ffd2a6'; g.fillRect(3.5, 14, p, p); g.restore();
}
function guvercin(g, k) { const y = k.y, s = Math.sign(k.v); oval(g, k.x, y, 20, 13, 0, '#aab4d0'); oval(g, k.x - 6 * s, y - 2, 13, 7, 0.2 * s, '#7682a8'); daire(g, k.x + 16 * s, y - 13, 8, '#8f9bc0'); cokgen(g, '#ffb04d', [k.x + 23 * s, y - 15, k.x + 32 * s, y - 11, k.x + 23 * s, y - 9]); daire(g, k.x + 18 * s, y - 15, 2, '#1e1830'); cizgi(g, '#ff8f6b', 3, [k.x - 3, y + 12, k.x - 3, y + 17]); cizgi(g, '#ff8f6b', 3, [k.x + 5, y + 12, k.x + 5, y + 17]); }
`,
  pozlar: [
    'const c=cati.find(x=>x.x>900&&x.w>290)||cati[4];dev.x=c.x+40;dev.y=c.y-86;kam=dev.x-330;dev.yuru=1;durum.t=1;',
    'const c=cati[cati.length-1];dev.x=c.x+190;dev.y=c.y;kam=dev.x-430;dev.yuru=1;durum.t=2;',
    'dev.x=360;dev.y=360;kam=40;dev.yuru=1;durum.t=.4;',
  ],
};
