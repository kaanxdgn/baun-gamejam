/** Canvas 2D'nin örnek oyunların kullandığı bölümü; çizim yerine SVG üretir. */
type Durak = [number, string];
class Gecis { readonly duraklar: Durak[] = []; constructor(readonly ad: string, readonly etiket: string, readonly konum: string) {} addColorStop(o: number, renk: string) { this.duraklar.push([o, renk]); } }
type Matris = [number, number, number, number, number, number];
const n = (x: number) => String(Math.round(x * 100) / 100);

export class SvgTuval {
  fillStyle: string | Gecis = '#000';
  strokeStyle: string | Gecis = '#000';
  lineWidth = 1; lineCap = 'butt'; lineJoin = 'miter'; globalAlpha = 1;
  private m: Matris = [1, 0, 0, 1, 0, 0];
  private yigin: { m: Matris; alfa: number }[] = [];
  private yol = '';
  private gecisler: Gecis[] = [];
  private parca: string[] = [];
  constructor(private readonly en: number, private readonly boy: number) {}

  save() { this.yigin.push({ m: this.m, alfa: this.globalAlpha }); }
  restore() { const s = this.yigin.pop(); if (s) { this.m = s.m; this.globalAlpha = s.alfa; } }
  private carp([a, b, c, d, e, f]: Matris) { const m = this.m; this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; }
  translate(x: number, y: number) { this.carp([1, 0, 0, 1, x, y]); }
  scale(x: number, y: number) { this.carp([x, 0, 0, y, 0, 0]); }
  rotate(a: number) { this.carp([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }

  beginPath() { this.yol = ''; }
  closePath() { this.yol += 'Z'; }
  moveTo(x: number, y: number) { this.yol += `M${n(x)} ${n(y)}`; }
  lineTo(x: number, y: number) { this.yol += `${this.yol ? 'L' : 'M'}${n(x)} ${n(y)}`; }
  quadraticCurveTo(a: number, b: number, x: number, y: number) { this.yol += `Q${n(a)} ${n(b)} ${n(x)} ${n(y)}`; }
  arc(x: number, y: number, r: number, a: number, b: number) { this.ellipse(x, y, r, r, 0, a, b); }
  ellipse(x: number, y: number, rx: number, ry: number, donus: number, a: number, b: number) {
    const nokta = (t: number) => { const u = rx * Math.cos(t), v = ry * Math.sin(t); return `${n(x + u * Math.cos(donus) - v * Math.sin(donus))} ${n(y + u * Math.sin(donus) + v * Math.cos(donus))}`; };
    const orta = (a + b) / 2, buyuk = (b - a) / 2 > Math.PI ? 1 : 0, d = n((donus * 180) / Math.PI);
    this.yol += `${this.yol ? 'L' : 'M'}${nokta(a)}A${n(rx)} ${n(ry)} ${d} ${buyuk} 1 ${nokta(orta)}A${n(rx)} ${n(ry)} ${d} ${buyuk} 1 ${nokta(b)}`;
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) { const k = Math.min(r, w / 2, h / 2), y2 = `A${n(k)} ${n(k)} 0 0 1`; this.yol += `M${n(x + k)} ${n(y)}H${n(x + w - k)}${y2} ${n(x + w)} ${n(y + k)}V${n(y + h - k)}${y2} ${n(x + w - k)} ${n(y + h)}H${n(x + k)}${y2} ${n(x)} ${n(y + h - k)}V${n(y + k)}${y2} ${n(x + k)} ${n(y)}Z`; }
  fillRect(x: number, y: number, w: number, h: number) { this.ekle(`<path d="M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z" fill="${this.boya(this.fillStyle)}"`); }
  fill() { this.ekle(`<path d="${this.yol}" fill="${this.boya(this.fillStyle)}"`); }
  stroke() { this.ekle(`<path d="${this.yol}" fill="none" stroke="${this.boya(this.strokeStyle)}" stroke-width="${n(this.lineWidth)}" stroke-linecap="${this.lineCap}" stroke-linejoin="${this.lineJoin}"`); }
  createLinearGradient(x1: number, y1: number, x2: number, y2: number) { return this.gecis('linearGradient', `x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"`); }
  createRadialGradient(_x: number, _y: number, _r: number, x: number, y: number, r: number) { return this.gecis('radialGradient', `cx="${n(x)}" cy="${n(y)}" r="${n(r)}"`); }
  private gecis(etiket: string, konum: string) { const g = new Gecis(`g${this.gecisler.length}`, etiket, konum); this.gecisler.push(g); return g; }
  private boya(b: string | Gecis) { return b instanceof Gecis ? `url(#${b.ad})` : b; }
  private ekle(bas: string) { const m = this.m.map((x) => Math.round(x * 1e4) / 1e4).join(' '); this.parca.push(`${bas}${m === '1 0 0 1 0 0' ? '' : ` transform="matrix(${m})"`}${this.globalAlpha < 1 ? ` opacity="${n(this.globalAlpha)}"` : ''}/>`); }

  svg() {
    const tanim = this.gecisler.map((g) => `<${g.etiket} id="${g.ad}" gradientUnits="userSpaceOnUse" ${g.konum}>${g.duraklar.map(([o, r]) => `<stop offset="${n(o)}" stop-color="${r.slice(0, 7)}" stop-opacity="${r.length === 9 ? n(parseInt(r.slice(7), 16) / 255) : 1}"/>`).join('')}</${g.etiket}>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.en} ${this.boy}" width="${this.en}" height="${this.boy}"><defs>${tanim}</defs>${this.parca.join('')}</svg>`;
  }
}
