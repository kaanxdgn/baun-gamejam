import { type CSSProperties, useState } from 'react';

/** Sayfaların bölümleri. Her bölümün rengi sahne.css'te, resmi aşağıdadır. */
export type Bolum = 'giris' | 'profil' | 'etkinlik' | 'kamp' | 'takim' | 'sayac' | 'juri' | 'sertifika' | 'yonetim' | 'bildirim' | 'galeri' | 'oyun';

/** Resimler: her harf bir blok rengi, nokta boşluk. Kamptaki büyük harfli satır dolunca silinir. */
const PICTURES: Record<Bolum, string[]> = {
  giris: ['.yyy...........oooooo', 'yywyy..........orrrro', 'yw.yyyyyyyyyy..orrrro', 'yy.yy....y.yy..orrwwo', '.yyy.....y.yy..orrnwo', '...............orrwwo', '...............orrrro', '...............oooooo'],
  profil: ['.yyyyyyy.', 'yywyyyyyy', 'yynyyynyy', 'yynyyynyy', 'yyyyyyyyy', 'yynyyynyy', 'yyynnnyyy', '.yyyyyyy.'],
  etkinlik: ['bbbbbb..gggggg..pppppp', 'bwwwwb..gwwwwg..pwwwwp', 'bwyywb..gwrrwg..pwccwp', 'bwyywb..gwrrwg..pwccwp', 'bbbbbb..gggggg..pppppp', '.bbbb....gggg....pppp.', 'nnnnnnnnnnnnnnnnnnnnnn'],
  kamp: ['n.............n', 'n.....yy......n', 'n.....yy......n', 'n.............n', 'nBBBBRRRPPPKKKn', 'nrryy.kkkbbb.on', 'nrryyookpppbbon', 'nnnnnnnnnnnnnnn'],
  takim: ['rrrrrbbbb', 'rrrrbbbbb', 'rrrrrbbbb', 'yrrrbbbkk', 'yyrkkbkkk', 'yyyykkkkk', 'yyyyykkkk', 'yyyykkkkk'],
  sayac: ['nnnnnnnnnnn', '.wyyyyyyyw.', '..wyyyyyw..', '....wyw....', '....wyw....', '..w..y..w..', '.wyyyyyyyw.', 'nnnnnnnnnnn'],
  juri: ['.....yyyyy.....', '......yyy......', '.....rrrrr.....', '.....rrwrr.....', 'bbbbbrwwrr.....', 'bwwwbrrwrrggggg', 'bbwwbrrwrrgwwwg', 'bwwbbrwwwrggwwg'],
  sertifika: ['yyyyyyyyyyy..wwwwwwww', 'y.ywyyyyy.y..wnnnnnnw', 'yyywyyyyyyy..wwwwwwww', '...yyyyy.....wnnnnwww', '....yyy......wwwwwrrw', '.....y.......wnnnwrrw', '...ooooo.....wwwwwwww', '...ooooo.....wwwwwb.b'],
  yonetim: ['.............rrr', '.........yyy.rrr', '.........yyy.rrr', '.....ppp.yyy.rrr', '.....ppp.yyy.rrr', 'ooo..ppp.yyy.rrr', 'ooo..ppp.yyy.rrr', 'nnnnnnnnnnnnnnnn'],
  bildirim: ['.....yy.....', '....yyyy....', '...ywyyyy...', '...ywyyyy...', '...yyyyyy...', '..yyyyyyyy..', '.yyyyyyyyyy.', '.....rr.....'],
  galeri: ['...nnnnn......', 'nnnnnnnnnnnnnn', 'nwwnnyyyynnrrn', 'nnnnyyccyynnnn', 'nnnnyccwcynnnn', 'nnnnyyccyynnnn', 'nnnnnyyyynnnnn', 'nnnnnnnnnnnnnn'],
  oyun: ['..bbbbbbbbbbb..', '.bbbbbbbbbbbbb.', 'bbbwbbbbbbbybbb', 'bbwwwbnbnbkbrbb', 'bbbwbbbbbbbgbbb', 'bbbbbbbbbbbbbbb', 'bbbbb.....bbbbb', '.bbb.......bbb.'],
};
/** Yere düşen parçalar: genişlik, renk ve [x, yükseklik] hücreleri. */
const PIECES: [number, string, [number, number][]][] = [
  [4, 'c', [[0, 0], [1, 0], [2, 0], [3, 0]]], [2, 'y', [[0, 0], [1, 0], [0, 1], [1, 1]]], [3, 'p', [[0, 0], [1, 0], [2, 0], [1, 1]]], [3, 'r', [[0, 0], [1, 0], [1, 1], [2, 1]]],
  [3, 'g', [[0, 0], [1, 0], [2, 0], [0, 1]]], [3, 'o', [[0, 0], [1, 0], [2, 0], [2, 1]]], [1, 'b', [[0, 0], [0, 1], [0, 2], [0, 3]]], [3, 'k', [[0, 0], [1, 0], [2, 0], [1, 1]]],
];
const W = 120, H = 9, ORDER = [2, 1, 5, 7, 0, 3, 1, 4, 6, 2, 7, 1, 0, 5];
interface Block { x: number; y: number; hue: string; wait: number; move: string }

/** Resmi sağa, yere düşmüş parçaları kalan genişliğe dizer. Sıra ve gecikme sabittir; rastgelelik yoktur. */
function build(bolum: Bolum): Block[] {
  const rows = PICTURES[bolum], wide = Math.max(...rows.map((r) => r.length)), left = W - 5 - wide, out: Block[] = [];
  rows.forEach((row, r) => [...row].forEach((c, i) => {
    if (c === '.') return; const y = H - rows.length + r, gone = c !== c.toLowerCase();
    // Takımın dört parçası dört köşeden gelip kenetlenir, sütunlar soldan sağa yükselir, kalanı alttan yukarı örülür.
    const move = gone ? 'silinir' : bolum === 'takim' ? `kenet-${c}` : 'duser';
    out.push({ x: left + i, y, hue: c.toLowerCase(), move, wait: bolum === 'takim' ? 150 + 'rbyk'.indexOf(c) * 260 : bolum === 'yonetim' ? i * 70 + (rows.length - r) * 60 : (rows.length - 1 - r) * 130 + ((i * 7) % 5) * 45 });
  }));
  for (let x = left - 3, n = bolum.length; x > 0; n++) {
    const [w, hue, cells] = PIECES[ORDER[n % ORDER.length]]; x -= w; if (x < 0) break;
    for (const [dx, up] of cells) out.push({ x: x + dx, y: H - 1 - up, hue, move: 'duser', wait: ((left - x) * 23) % 1300 });
    x -= n % 4 === 0 ? 2 : n % 3 === 0 ? 1 : 0;
  }
  return out;
}
const Cell = ({ x, y, hue, wait, move }: Block) => <g className={`${move} blok-${hue}`} style={{ '--bekle': `${wait}ms` } as CSSProperties}><rect x={x} y={y} width="1" height="1" /><path className="isik" d={`M${x} ${y}h1l-.16 .16h-.68v.68l-.16 .16z`} /><path className="golge" d={`M${x + 1} ${y}v1h-1l.16-.16h.68v-.68z`} /></g>;

/** Sayfanın üstündeki renkli blok şeridi. Süstür: ekran okuyucudan gizlidir, odaklanmaz. Üstüne gelince yeniden kurulur. */
export function BlokSahne({ bolum }: { bolum: Bolum }) {
  const [round, setRound] = useState(0), [blocks, setBlocks] = useState(() => ({ bolum, list: build(bolum) }));
  if (blocks.bolum !== bolum) setBlocks({ bolum, list: build(bolum) });
  return <div className="sahne" aria-hidden="true" onPointerEnter={(e) => { if (!e.currentTarget.getAnimations({ subtree: true }).some((a) => a.playState === 'running')) setRound(round + 1); }}><svg key={`${bolum}${round}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMax slice" focusable="false">{blocks.list.map((b) => <Cell key={`${b.x},${b.y}`} {...b} />)}</svg></div>;
}

/** Boş ekranlarda bölümün resmi tek başına durur. */
export function BlokResim({ bolum }: { bolum: Bolum }) {
  const list = build(bolum).filter((b) => b.x >= W - 5 - PICTURES[bolum][0].length), left = Math.min(...list.map((b) => b.x)), top = Math.min(...list.map((b) => b.y));
  return <svg className="resim" viewBox={`${left} ${top} ${W - 5 - left} ${H - top}`} aria-hidden="true" focusable="false">{list.map((b) => <Cell key={`${b.x},${b.y}`} {...b} />)}</svg>;
}

/** Düzenleme ekranı ile kamp alanında açık olan sekme bölümü belirler. */
const TABS: Record<string, Bolum> = {
  gorevliler: 'takim', form: 'etkinlik', basvurular: 'etkinlik', secim: 'juri', puanlama: 'juri', egitimler: 'kamp', devam: 'kamp', ucretler: 'kamp', program: 'kamp', takimlar: 'takim', girdiler: 'takim', yarisma: 'sayac', juri: 'juri', belgeler: 'sertifika', duyurular: 'bildirim', epostalar: 'bildirim', medya: 'galeri', tema: 'galeri', destek: 'bildirim', gunluk: 'galeri', oyun: 'oyun',
};
/** Ana sayfanın konsolu ve etkinlik sayfalarının kendi renkleri olduğu için onlarda bölüm yoktur. */
export function bolumOf(path: string, search: string): Bolum | null {
  const tab = new URLSearchParams(search).get('bolum') ?? '';
  if (/^\/(giris|kayit|sifre|hesap)/.test(path) || path === '/sifremi-unuttum') return 'giris';
  if (path.startsWith('/belge')) return 'sertifika';
  if (path === '/profil' || path === '/gizlilik') return 'profil';
  if (path === '/bildirimler') return 'bildirim';
  if (path === '/arsiv' || path === '/panel' || path.endsWith('/basvuru')) return 'etkinlik';
  if (path.startsWith('/panel/')) return TABS[tab] ?? 'yonetim';
  if (path.startsWith('/yonetim') || path === '/yillar') return tab === 'epostalar' ? 'bildirim' : 'yonetim';
  if (path === '/yoklama') return 'kamp';
  if (path.startsWith('/kamp/')) return path.includes('/juri/') ? 'juri' : path.includes('/takim/') ? TABS[tab] ?? 'takim' : TABS[tab] ?? 'kamp';
  return null;
}
