/** Dört hücreli yedi parça. Kutunun içindeki [x, y] hücreleri; dönüş kutuyu saat yönünde çevirir. */
const SHAPES: { n: number; cells: [number, number][] }[] = [
  { n: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] }, { n: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }, { n: 3, cells: [[0, 1], [1, 1], [2, 1], [1, 0]] }, { n: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  { n: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] }, { n: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] }, { n: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
];
const TURNS = SHAPES.map(({ n, cells }) => { const all = [cells]; for (let i = 0; i < 3; i++) all.push(all[i].map(([x, y]) => [n - 1 - y, x])); return all; });
export interface Piece { kind: number; turn: number; x: number; y: number }
export const cellsOf = (p: Piece) => TURNS[p.kind - 1][p.turn].map(([x, y]) => [x + p.x, y + p.y]);
const POINTS = [0, 10, 30, 60, 100];

/** Düşen blok oyunu. Üstten 0'dan başlayan satırlar; grid değeri 0 boş, 1-7 parça türü. Zaman dışarıdan verilir. */
export class Game {
  grid: Uint8Array; piece!: Piece; next = 1; score = 0; lines = 0; over = false; full: number[] = []; landed = 0;
  private bag: number[] = []; private seed: number;
  constructor(readonly w: number, readonly h: number, seed = 1) { this.seed = seed >>> 0 || 1; this.grid = new Uint8Array(w * h); this.next = this.draw(); this.spawn(); }
  get level() { return 1 + Math.floor(this.lines / 6); }
  private random() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** Yedi parça karışık sırayla dağıtılır, torba bitince yeniden doldurulur. */
  private draw() { if (!this.bag.length) this.bag = [1, 2, 3, 4, 5, 6, 7]; return this.bag.splice(Math.floor(this.random() * this.bag.length), 1)[0]; }
  private spawn() { const kind = this.next; this.next = this.draw(); this.piece = { kind, turn: 0, x: Math.floor((this.w - SHAPES[kind - 1].n) / 2), y: kind === 1 ? -1 : 0 }; if (!this.fits(this.piece)) this.over = true; }
  fits(p: Piece) { return cellsOf(p).every(([x, y]) => x >= 0 && x < this.w && y < this.h && (y < 0 || !this.grid[y * this.w + x])); }
  private to(change: Partial<Piece>) { if (this.over || this.full.length) return false; const p = { ...this.piece, ...change }; if (!this.fits(p)) return false; this.piece = p; return true; }
  move(dx: number) { return this.to({ x: this.piece.x + dx }); }
  /** Duvara yakınken bir iki hücre kayarak döner. */
  spin() { const turn = (this.piece.turn + 1) % 4; return [0, -1, 1, -2, 2].some((dx) => this.to({ turn, x: this.piece.x + dx })) || this.to({ turn, y: this.piece.y - 1 }); }
  /** Bir satır iner; inemiyorsa yerleşir. Dolan satırlar full içinde bekler, sonraki çağrıda silinir. */
  step() {
    if (this.over) return;
    if (this.full.length) { const keep = Array.from({ length: this.h }, (_, y) => y).filter((y) => !this.full.includes(y)), next = new Uint8Array(this.w * this.h); keep.reverse().forEach((y, i) => next.set(this.grid.subarray(y * this.w, (y + 1) * this.w), (this.h - 1 - i) * this.w)); this.grid = next; this.full = []; this.spawn(); return; }
    if (this.to({ y: this.piece.y + 1 })) return;
    for (const [x, y] of cellsOf(this.piece)) { if (y < 0) { this.over = true; return; } this.grid[y * this.w + x] = this.piece.kind; }
    this.landed++; this.score++;
    for (let y = 0; y < this.h; y++) if (this.grid.subarray(y * this.w, (y + 1) * this.w).every(Boolean)) this.full.push(y);
    if (this.full.length) { this.score += POINTS[this.full.length] * this.level; this.lines += this.full.length; } else this.spawn();
  }
  drop() { if (this.over || this.full.length) return 0; let n = 0; while (this.to({ y: this.piece.y + 1 })) n++; this.step(); return n; }
  shadow() { const p = { ...this.piece }; while (this.fits({ ...p, y: p.y + 1 })) p.y++; return p; }
}

/** Kendi kendine oynayan oyuncu: her parça için en az boşluk ve en düz yığını veren yeri seçer. */
export class Bot {
  private goal: { turn: number; x: number } | null = null; private kind = -1; private count = -1;
  constructor(private game: Game) {}
  private plan() {
    const g = this.game, { w, h } = g; let best = -Infinity;
    for (let turn = 0; turn < 4; turn++) for (let x = -2; x < w; x++) {
      const p: Piece = { ...g.piece, turn, x }; if (!g.fits(p)) continue; while (g.fits({ ...p, y: p.y + 1 })) p.y++;
      const put = new Set(cellsOf(p).map(([a, b]) => b * w + a)), at = (i: number) => g.grid[i] || put.has(i); let holes = 0, rough = 0, tall = 0, full = 0, before = -1;
      for (let a = 0; a < w; a++) { let top = h; for (let b = 0; b < h; b++) if (at(b * w + a)) { top = b; break; } for (let b = top + 1; b < h; b++) if (!at(b * w + a)) holes++; const high = h - top; tall += high; if (before >= 0) rough += Math.abs(high - before); before = high; }
      for (let b = 0; b < h; b++) { let n = 0; for (let a = 0; a < w; a++) if (at(b * w + a)) n++; if (n === w) full++; }
      const score = full * 7.6 - holes * 7.9 - rough * 1.8 - tall * 5.1 - (h - p.y) * 3; if (score > best) { best = score; this.goal = { turn, x }; }
    }
  }
  /** Bir hamle yapar; yerine geldiyse bir satır indirir. */
  play() {
    const g = this.game; if (g.over || g.full.length) { g.step(); return; } if (this.kind !== g.piece.kind || this.count !== g.landed) { this.kind = g.piece.kind; this.count = g.landed; this.goal = null; this.plan(); }
    const to = this.goal; if (to && g.piece.turn !== to.turn && g.spin()) return; if (to && g.piece.x !== to.x && g.move(Math.sign(to.x - g.piece.x))) return; g.step();
  }
}
