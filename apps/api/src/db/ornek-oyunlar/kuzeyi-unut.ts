import type { OrnekOyun } from './cekirdek';

export const kuzeyiUnut: OrnekOyun = {
  ad: 'Kuzeyi Unut', renk: { zemin: '#1d3a40', vurgu: '#f2c572' },
  ipucu: 'Pusula yalan söylüyor: ok tuşları seni başka yöne götürür. Gerçek yönü izlerinden çöz ve adımların bitmeden kırmızı işarete ulaş.',
  nasil: 'Ok tuşlarına bas veya haritada gitmek istediğin yana dokun. Yönler her adada farklı kayar; ayak izlerine bakarak kuralı bul. Beş ada var.',
  kod: String.raw`
const EN = 12, BOY = 7, HX = 66, HY = 34, K = 69, YONLER = { sag: 0, asagi: 1, sol: 2, yukari: 3 }, GIT = [[1, 0], [0, 1], [-1, 0], [0, -1]];
let harita, acik, ben, hedef, izler, kayma, kalan, ada, atlama, tepki;
const no = (x, y) => y * EN + x;
function yolUzunlugu(a, b) {
  const u = new Map([[no(a.x, a.y), 0]]), s = [a];
  while (s.length) { const c = s.shift(); if (c.x === b.x && c.y === b.y) return u.get(no(c.x, c.y)); for (const [i, j] of GIT) { const n = { x: c.x + i, y: c.y + j }; if (n.x < 0 || n.y < 0 || n.x >= EN || n.y >= BOY || harita[no(n.x, n.y)] || u.has(no(n.x, n.y))) continue; u.set(no(n.x, n.y), u.get(no(c.x, c.y)) + 1); s.push(n); } }
  return -1;
}
function yeniAda() {
  let uzunluk;
  do {
    harita = Array.from({ length: EN * BOY }, () => (Math.random() < 0.15 + ada * 0.025 ? 1 + Math.floor(Math.random() * 3) : 0));
    ben = { x: Math.floor(rast(0, 3)), y: Math.floor(rast(0, BOY)) }; hedef = { x: EN - 1 - Math.floor(rast(0, 3)), y: Math.floor(rast(0, BOY)) };
    harita[no(ben.x, ben.y)] = harita[no(hedef.x, hedef.y)] = 0; uzunluk = yolUzunlugu(ben, hedef);
  } while (uzunluk < 8);
  const eski = kayma; do kayma = 1 + Math.floor(Math.random() * 3); while (kayma === eski);
  acik = new Set(); izler = [{ x: ben.x, y: ben.y }]; kalan = uzunluk + 14 - ada; atlama = 0; ac();
}
function ac() { for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) acik.add(no(ben.x + x, ben.y + y)); }
const OYUN = {
  baslat() { ada = 0; kayma = 0; tepki = 0; yeniAda(); },
  guncelle(dt) {
    atlama = Math.max(0, atlama - dt * 6); tepki = Math.max(0, tepki - dt * 3);
    let y = giris.adim; const p = giris.isaret;
    if (p.yeni) { const dx = p.x - (HX + (ben.x + 0.5) * K), dy = p.y - (HY + (ben.y + 0.5) * K); y = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'sag' : 'sol') : dy > 0 ? 'asagi' : 'yukari'; }
    if (y) {
      const [i, j] = GIT[(YONLER[y] + kayma) % 4], n = { x: ben.x + i, y: ben.y + j };
      kalan--;
      if (n.x < 0 || n.y < 0 || n.x >= EN || n.y >= BOY || harita[no(n.x, n.y)]) { tepki = 1; if (n.x >= 0 && n.x < EN) acik.add(no(n.x, n.y)); }
      else { ben = n; izler.push({ x: n.x, y: n.y }); atlama = 1; ac(); }
      if (ben.x === hedef.x && ben.y === hedef.y) { puanla(20 + kalan * 2); sac(HX + (ben.x + 0.5) * K, HY + (ben.y + 0.5) * K, '#ffd35c', 30); if (++ada >= 5) return bitir(true, 'Beş adanın haritası da tamam.'); yeniAda(); }
      else if (kalan <= 0) { canGit(); if (durum.can > 0) yeniAda(); }
    }
    durum.bilgi = 'Ada ' + Math.min(5, ada + 1) + ' / 5, ' + kalan + ' adım';
  },
  ciz(g) {
    gok(g, ['#1f5b66', '#2a7a80', '#1d4d5a']);
    for (let i = 0; i < 40; i++) { const x = sabit(i) * W, y = sabit(i + 40) * H; yay(g, x, y, 10, 3.5, 5.9, '#ffffff1f', 2.5); }
    cokgen(g, '#00000030', [48, 28, 520, 20, 912, 30, 920, 300, 908, 530, 430, 536, 52, 528, 42, 260]); cokgen(g, '#ecd9ab', [44, 20, 520, 12, 908, 22, 914, 300, 904, 520, 430, 527, 48, 519, 38, 260]);
    for (let y = 0; y < BOY; y++) for (let x = 0; x < EN; x++) {
      const px = HX + x * K, py = HY + y * K, s = sabit(no(x, y) + ada * 100);
      if (acik.has(no(x, y))) { kutu(g, px + 2, py + 2, K - 4, K - 4, 9, s > 0.5 ? '#a9c47a' : '#b5cc86'); if (s > 0.55) cizgi(g, '#7f9f57', 2.5, [px + 14 + s * 20, py + 50, px + 17 + s * 20, py + 42, px + 20 + s * 20, py + 50]); engel(g, harita[no(x, y)], px + K / 2, py + K / 2, s); }
      else { kutu(g, px + 2, py + 2, K - 4, K - 4, 9, s > 0.5 ? '#dcc693' : '#e2cd9c'); if (s > 0.7) yay(g, px + 34, py + 38, 11, 3.6, 5.8, '#c2a76b', 2.5); }
    }
    const hx = HX + (hedef.x + 0.5) * K, hy = HY + (hedef.y + 0.5) * K, n = 1 + Math.sin(durum.t * 4) * 0.08;
    cizgi(g, '#c8372d', 9, [hx - 17 * n, hy - 17 * n, hx + 17 * n, hy + 17 * n]); cizgi(g, '#c8372d', 9, [hx + 17 * n, hy - 17 * n, hx - 17 * n, hy + 17 * n]);
    for (let i = 1; i < izler.length; i++) { const a = izler[i - 1], b = izler[i]; for (let k = 0; k < 3; k++) { const o = (k + 0.5) / 3, x = HX + (a.x + (b.x - a.x) * o + 0.5) * K, y = HY + (a.y + (b.y - a.y) * o + 0.5) * K, yan = k % 2 ? 6 : -6; oval(g, x + (b.y !== a.y ? yan : 0), y + (b.x !== a.x ? yan : 0), b.x !== a.x ? 6 : 3.6, b.x !== a.x ? 3.6 : 6, 0, '#6b4a2b'); } }
    kasif(g, HX + (ben.x + 0.5) * K + Math.sin(tepki * 20) * 4 * tepki, HY + (ben.y + 0.5) * K - Math.sin(atlama * 3.14) * 12);
    pusula(g, 884, 474, durum.t);
  },
};
function engel(g, tur, x, y, s) {
  if (tur === 1) { oval(g, x, y + 22, 22, 6, 0, '#00000028'); cokgen(g, '#7d8279', [x - 26, y + 22, x - 15, y - 8, x + 3, y - 20, x + 20, y - 4, x + 27, y + 22]); cokgen(g, '#a3a89c', [x - 15, y - 8, x + 3, y - 20, x + 4, y + 2, x - 10, y + 10]); }
  if (tur === 2) { oval(g, x, y + 24, 19, 5, 0, '#00000028'); kutu(g, x - 4, y + 4, 8, 20, 2, '#6a4a2f'); cokgen(g, '#3f7148', [x - 24, y + 10, x, y - 14, x + 24, y + 10]); cokgen(g, '#4f8a56', [x - 19, y - 4, x, y - 28, x + 19, y - 4]); }
  if (tur === 3) { oval(g, x, y + 4, 28, 20, 0, '#3f8fa0'); oval(g, x - 3, y + 1, 21, 13, 0, '#5fb3bf'); cizgi(g, '#c9eef0', 2.5, [x - 12, y, x - 4, y - 3, x + 4, y]); }
}
function kasif(g, x, y) {
  oval(g, x, y + 24, 16, 5, 0, '#00000035'); kutu(g, x - 13, y - 3, 26, 26, 8, '#c8553d'); kutu(g, x - 19, y - 1, 9, 19, 4, '#6b4a2b'); kutu(g, x - 10, y + 18, 8, 8, 2, '#2f3b45'); kutu(g, x + 2, y + 18, 8, 8, 2, '#2f3b45');
  daire(g, x, y - 12, 12, '#f0c79c'); oval(g, x, y - 18, 21, 5, 0, '#8a6232'); kutu(g, x - 11, y - 31, 22, 14, 6, '#a87a42'); daire(g, x + 3, y - 11, 2, '#2b2b2b'); daire(g, x + 9, y - 11, 2, '#2b2b2b');
}
function pusula(g, x, y, t) {
  daire(g, x + 3, y + 5, 53, '#00000040'); daire(g, x, y, 53, '#b98435'); daire(g, x, y, 44, '#fdf4dc'); for (let i = 0; i < 8; i++) { const a = i * 0.785; cizgi(g, '#7a5a2b', i % 2 ? 2 : 4, [x + Math.cos(a) * 34, y + Math.sin(a) * 34, x + Math.cos(a) * 41, y + Math.sin(a) * 41]); }
  g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.3) * 2.4 + t * 0.4); cokgen(g, '#c8372d', [-8, 0, 0, -32, 8, 0]); cokgen(g, '#33454d', [-8, 0, 0, 32, 8, 0]); g.restore(); daire(g, x, y, 5, '#b98435'); cizgi(g, '#5d3f1650', 2.5, [x - 26, y - 28, x - 8, y - 12, x - 14, y + 4, x + 12, y + 28]);
}
`,
  pozlar: [
    'ada=1;yeniAda();ben={x:1,y:4};hedef={x:9,y:1};harita[no(9,1)]=0;izler=[{x:1,y:4}];for(const [x,y] of [[2,4],[2,3],[3,3],[4,3],[4,4],[5,4],[6,4],[6,3],[6,2]]){harita[no(x,y)]=0;ben={x,y};izler.push(ben);ac();}durum.t=2.1;',
    'ada=3;yeniAda();ben={x:0,y:1};hedef={x:10,y:4};harita[no(10,4)]=0;izler=[{x:0,y:1}];for(const [x,y] of [[0,2],[0,3],[1,3],[2,3],[2,2],[3,2],[4,2],[5,2],[5,3],[5,4],[6,4],[7,4],[8,4]]){harita[no(x,y)]=0;ben={x,y};izler.push(ben);ac();}durum.t=5;',
    'ada=0;yeniAda();durum.t=.5;',
  ],
};
