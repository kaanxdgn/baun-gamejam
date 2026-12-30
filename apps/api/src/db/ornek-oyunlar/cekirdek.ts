/** Örnek oyunların ortak parçası. Tarayıcıda çalışan düz JavaScript'tir; oyunun ZIP'ine ayrı dosya olarak girer. */
export interface OrnekOyun {
  ad: string;
  /** Başlangıç ekranındaki kısa açıklama ve oyun sayfasındaki "Nasıl oynanır?" metni. */
  ipucu: string;
  nasil: string;
  renk: { zemin: string; vurgu: string };
  /** OYUN = { baslat, guncelle(dt), ciz(g) } tanımlar. */
  kod: string;
  /** Kapak ve ekran görüntüsü için üç an. Her biri baslat() sonrasında durumu kurar. ZIP'e girmez. */
  pozlar: [string, string, string];
}

export const CEKIRDEK = String.raw`'use strict';
const W = 960, H = 540;
const durum = { puan: 0, can: 3, bilgi: '', t: 0, bitti: null };
const giris = { x: 0, y: 0, eylem: false, adim: '', tus: '', isaret: { x: W / 2, y: H / 2, basili: false, yeni: false, kullanildi: false } };
let parcalar = [], sars = 0;

const sik = (n, a, b) => Math.max(a, Math.min(b, n));
const rast = (a, b) => a + Math.random() * (b - a);
const sec = (l) => l[Math.floor(Math.random() * l.length)];
const uzak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function puanla(n) { durum.puan = Math.max(0, durum.puan + n); }
function canGit() { durum.can--; sars = 0.35; }
function bitir(kazandi, metin) { if (!durum.bitti) durum.bitti = { kazandi, metin }; }
function sac(x, y, renk, n) { for (let i = 0; i < n; i++) { const a = rast(0, 6.28), h = rast(40, 190); parcalar.push({ x, y, vx: Math.cos(a) * h, vy: Math.sin(a) * h - 60, r: rast(2, 6), omur: rast(0.35, 0.8), renk }); } }

// ---- Çizim yardımcıları ----
function kutu(g, x, y, w, h, r, renk) { g.fillStyle = renk; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); }
function daire(g, x, y, r, renk) { g.fillStyle = renk; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
function oval(g, x, y, a, b, donus, renk) { g.fillStyle = renk; g.beginPath(); g.ellipse(x, y, a, b, donus, 0, Math.PI * 2); g.fill(); }
function cokgen(g, renk, n) { g.fillStyle = renk; g.beginPath(); g.moveTo(n[0], n[1]); for (let i = 2; i < n.length; i += 2) g.lineTo(n[i], n[i + 1]); g.closePath(); g.fill(); }
function cizgi(g, renk, kalin, n) { g.strokeStyle = renk; g.lineWidth = kalin; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(n[0], n[1]); for (let i = 2; i < n.length; i += 2) g.lineTo(n[i], n[i + 1]); g.stroke(); }
function yay(g, x, y, r, a, b, renk, kalin) { g.strokeStyle = renk; g.lineWidth = kalin; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); }
function gok(g, renkler) { const d = g.createLinearGradient(0, 0, 0, H); renkler.forEach((c, i) => d.addColorStop(i / (renkler.length - 1), c)); g.fillStyle = d; g.fillRect(0, 0, W, H); }
function isilti(g, x, y, r, renk) { const d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, renk + 'cc'); d.addColorStop(1, renk + '00'); g.fillStyle = d; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
/** Aynı sayıya hep aynı değeri verir; arka plan her karede kıpırdamaz. */
const sabit = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

function yeniOyun() { Object.assign(durum, { puan: 0, can: 3, bilgi: '', t: 0, bitti: null }); parcalar = []; sars = 0; OYUN.baslat(); }
function adimla(dt) {
  durum.t += dt; sars = Math.max(0, sars - dt);
  OYUN.guncelle(dt);
  for (const p of parcalar) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt; p.omur -= dt; }
  parcalar = parcalar.filter((p) => p.omur > 0);
  if (durum.can <= 0) bitir(false, 'Hakkın bitti.');
  giris.eylem = false; giris.adim = ''; giris.tus = ''; giris.isaret.yeni = false;
}
function kare(g) {
  g.save();
  if (sars > 0) g.translate(Math.sin(sars * 90) * 6, Math.cos(sars * 70) * 4);
  OYUN.ciz(g);
  for (const p of parcalar) { g.globalAlpha = sik(p.omur * 2, 0, 1); daire(g, p.x, p.y, p.r, p.renk); }
  g.globalAlpha = 1; g.restore();
}

if (typeof document !== 'undefined') addEventListener('load', () => {
  const bul = (id) => document.getElementById(id);
  const c = bul('sahne'), g = c.getContext('2d'), perde = bul('perde'), basla = bul('basla');
  let oynuyor = false, son = 0, birikim = 0;
  const basili = new Set();
  const YON = { ArrowLeft: 'sol', ArrowRight: 'sag', ArrowUp: 'yukari', ArrowDown: 'asagi', a: 'sol', d: 'sag', w: 'yukari', s: 'asagi' };
  const ad = (e) => YON[e.key] || YON[e.key.toLowerCase()];
  const eksen = () => { giris.x = (basili.has('sag') ? 1 : 0) - (basili.has('sol') ? 1 : 0); giris.y = (basili.has('asagi') ? 1 : 0) - (basili.has('yukari') ? 1 : 0); };
  addEventListener('keydown', (e) => {
    if (!oynuyor) return;
    const y = ad(e);
    if (y) { if (!e.repeat) giris.adim = y; basili.add(y); eksen(); e.preventDefault(); }
    if (e.key === ' ' || e.key === 'Enter') { if (!e.repeat) giris.eylem = true; e.preventDefault(); }
    if (!e.repeat && e.key >= '1' && e.key <= '9') giris.tus = e.key;
  });
  addEventListener('keyup', (e) => { basili.delete(ad(e)); eksen(); });
  addEventListener('blur', () => { basili.clear(); eksen(); });
  const yer = (e) => { const k = c.getBoundingClientRect(); giris.isaret.x = (e.clientX - k.left) * W / k.width; giris.isaret.y = (e.clientY - k.top) * H / k.height; giris.isaret.kullanildi = true; };
  c.addEventListener('pointerdown', (e) => { yer(e); giris.isaret.basili = giris.isaret.yeni = true; try { c.setPointerCapture(e.pointerId); } catch { /* yakalama desteklenmiyor */ } });
  c.addEventListener('pointermove', yer);
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { giris.isaret.basili = false; });
  const yaz = () => { bul('puan').textContent = 'Puan ' + durum.puan; bul('bilgi').textContent = durum.bilgi; bul('can').textContent = 'Hak ' + Math.max(0, durum.can); };
  function baslat() { yeniOyun(); perde.hidden = true; oynuyor = true; birikim = 0; giris.eylem = false; c.focus(); }
  basla.addEventListener('click', baslat);
  function dongu(simdi) {
    const gecen = Math.min(0.1, (simdi - son) / 1000); son = simdi;
    if (oynuyor) {
      birikim += gecen;
      while (birikim >= 1 / 60 && !durum.bitti) { adimla(1 / 60); birikim -= 1 / 60; }
      yaz();
      if (durum.bitti) {
        oynuyor = false; basili.clear(); eksen();
        bul('baslik').textContent = durum.bitti.kazandi ? 'Kazandın!' : 'Oyun bitti';
        bul('ipucu').textContent = durum.bitti.metin + ' Puanın: ' + durum.puan + '.';
        basla.textContent = 'Yeniden oyna'; perde.hidden = false; basla.focus();
      }
    }
    kare(g); requestAnimationFrame(dongu);
  }
  yeniOyun(); yaz(); requestAnimationFrame(dongu);
});
`;

export const stil = (r: OrnekOyun['renk']) => `*{box-sizing:border-box}[hidden]{display:none!important}
html,body{margin:0;height:100%;overflow:hidden;background:${r.zemin};color:#fff;font:600 clamp(12px,2.3vw,18px)/1.35 system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center}
#ust{display:flex;justify-content:space-between;gap:1em;width:min(100vw,160vh);padding:.2em .8em;white-space:nowrap}
#cerceve{position:relative;width:min(100vw,160vh);aspect-ratio:16/9;max-height:92vh}
#sahne{display:block;width:100%;height:100%;touch-action:none;outline:0;cursor:crosshair}
#perde{position:fixed;inset:0;overflow:auto;display:grid;place-content:center;justify-items:center;gap:.5em;padding:8px 12px;text-align:center;background:#0d0d14b8}
#perde h1{margin:0;font-size:1.9em;line-height:1.1}#perde p{margin:0;max-width:34em;line-height:1.3}
#basla{border:0;border-radius:.4em;padding:.4em 1.3em;font:inherit;font-weight:700;color:#17131f;background:${r.vurgu};cursor:pointer;min-height:34px}
#basla:focus-visible{outline:3px solid #fff;outline-offset:3px}
`;
export const sayfa = (o: OrnekOyun) => `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${o.ad}</title><link rel="stylesheet" href="stil.css"></head>
<body><div id="ust"><span id="puan">Puan 0</span><span id="bilgi"></span><span id="can">Hak 3</span></div>
<main id="cerceve"><canvas id="sahne" width="960" height="540" tabindex="0" aria-label="${o.ad} oyun alanı"></canvas>
<div id="perde"><h1 id="baslik">${o.ad}</h1><p id="ipucu" role="status">${o.ipucu}</p><button id="basla">Başla</button></div></main>
<script src="cekirdek.js"></script><script src="oyun.js"></script></body></html>
`;
