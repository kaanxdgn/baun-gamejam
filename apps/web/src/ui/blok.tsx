import type { EventSummary } from '@gj/shared';
import { useEffect, useRef, useState } from 'react';
import type { KeyName } from '../blok/handheld';
import type { Mode } from '../blok/lcd';
import type { Blok } from '../blok/scene';

/** Kampın gerçek adımları. from ve to kaydırma ilerlemesidir; "ic" olanlar ekranın içinde geçer. */
const CHAPTERS = [
  { from: 0.118, to: 0.24, title: 'Kartuşu tak', text: 'Programcı veya tasarımcı olarak başvur. Transkriptini ekle, neden katılmak istediğini yaz.' },
  { from: 0.285, to: 0.415, title: 'İçini aç', text: 'Eğitim kampında oyun motorunu, çizimi ve ekip çalışmasını parça parça öğren.' },
  { from: 0.51, to: 0.605, title: 'Ekibini tamamla', text: 'Takımlar karışık kurulur. Kod yazanla çizen, birbirine oturan farklı parçalardır.', ic: true },
  { from: 0.628, to: 0.742, title: 'Süreye karşı', text: 'Tema o an açıklanır ve sayaç işler. Süre bitmeden oyununu teslim et.', ic: true },
  { from: 0.766, to: 0.885, title: 'Kupayı kaldır', text: 'Jüri puanlar, herkes oynar ve oy verir. En iyi oyun kupayı alır.', ic: true },
];
const TAGS: { id: string; part: string; use: string; at?: 'up' | 'far' }[] = [{ id: 'cpu', part: 'İşlemci', use: 'kod', at: 'up' }, { id: 'ekran', part: 'Ekran', use: 'çizim', at: 'up' }, { id: 'ses', part: 'Hoparlör', use: 'ses', at: 'far' }, { id: 'tus', part: 'Tuşlar', use: 'kontroller' }, { id: 'pil', part: 'Piller', use: 'çay molası' }];
const PADS: [KeyName, string][] = [['cevir', 'Çevir'], ['sol', 'Sola'], ['asagi', 'Aşağı indir'], ['sag', 'Sağa'], ['birak', 'Bırak'], ['basla', 'Başla']];
const CODES: Record<string, KeyName> = { ArrowLeft: 'sol', ArrowRight: 'sag', ArrowDown: 'asagi', ArrowUp: 'cevir', ' ': 'birak' };
const START: Record<Mode, string> = { izle: 'Başla', oyun: 'Duraklat', durdu: 'Devam et', bitti: 'Yeniden başla' };
const ramp = (v: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** WebGL yoksa 3B paketi hiç indirilmez; başlık ve adımlar düz sayfa olarak kalır. */
const drawable = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bir el konsoluyla açılır: kartuş takılır, konsol sökülür, kamera ekranın içine girer, çıkışta oyun ziyaretçiye kalır. */
export function Konsol({ lead }: { lead?: EventSummary }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), pads = useRef(new Map<KeyName, HTMLElement>()), tags = useRef(new Map<string, HTMLElement>()), blok = useRef<Blok | null>(null);
  const [flat] = useState(() => quiet() || !drawable()), [shown, setShown] = useState(false), [game, setGame] = useState<{ mode: Mode; score: number; lines: number; best: number }>({ mode: 'izle', score: 0, lines: 0, best: 0 });
  const label = lead && { name: lead.name, year: String(lead.year), a: lead.theme.colorPrimary, b: lead.theme.colorAccent }, now = useRef(label); now.current = label; const mark = label ? Object.values(label).join() : '';
  const progress = () => { const el = root.current!, room = el.offsetHeight - innerHeight; return flat || room <= 0 ? 0 : Math.min(1, Math.max(0, -el.getBoundingClientRect().top / room)); };
  useEffect(() => {
    const el = root.current!, parts = [...el.querySelectorAll<HTMLElement>('[data-part]')]; let gone = false;
    const paint = () => { const p = progress(); for (const node of parts) { const from = Number(node.dataset.from), to = Number(node.dataset.to), inn = from === 0 ? 1 : ramp(p, from, from + 0.022), out = to >= 1 ? 0 : ramp(p, to - 0.022, to), o = inn * (1 - out); node.style.opacity = String(o); node.style.transform = `translateY(${Math.round((1 - inn) * 5 - out * 5) * 8}px)`; node.classList.toggle('off', o < 0.05); } };
    if (!flat) { paint(); addEventListener('scroll', paint, { passive: true }); addEventListener('resize', paint); }
    // 3B kütüphanesi ayrı pakettir; yazılar onu beklemez. Konsolun baskıları canvas'a yazıldığı için önce yazı tipi iner.
    if (drawable()) void Promise.all([import('../blok/scene'), document.fonts.load("700 30px 'Handjet Variable'", 'Game Jam İğüşö').catch(() => undefined)]).then(([{ mountBlok }]) => { if (!gone) blok.current = mountBlok({ canvas: canvas.current!, pads: pads.current, tags: tags.current, progress, still: flat, label: now.current, night: () => document.documentElement.dataset.theme === 'dark', ready: () => setShown(true), onGame: setGame }); }).catch(() => undefined);
    return () => { gone = true; blok.current?.stop(); blok.current = null; removeEventListener('scroll', paint); removeEventListener('resize', paint); };
  }, [flat]);
  useEffect(() => { if (now.current) blok.current?.label(now.current); }, [mark, shown]);
  // Oyun sürerken ok tuşları ve boşluk sayfayı kaydırmaz, parçayı oynatır. Esc duraklatır.
  useEffect(() => {
    if (game.mode !== 'oyun') return; const down = (e: KeyboardEvent) => { if (e.key === 'Escape') { blok.current?.pause(); return; } const k = CODES[e.key]; if (!k || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); if (!e.repeat) blok.current?.press(k); }, up = (e: KeyboardEvent) => { const k = CODES[e.key]; if (!k) return; e.preventDefault(); blok.current?.release(k); };
    addEventListener('keydown', down); addEventListener('keyup', up); return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, [game.mode]);
  /** Sona iner; konsol yerine oturunca odağı Başla tuşuna verir. */
  const jump = () => { const el = root.current!; scrollTo({ top: el.offsetTop + el.offsetHeight - innerHeight, behavior: 'smooth' }); let left = 80; const wait = setInterval(() => { const pad = pads.current.get('basla'); if (pad && !pad.classList.contains('off')) pad.focus({ preventScroll: true }); if (!pad || !left-- || document.activeElement === pad) clearInterval(wait); }, 120); };
  /** İlk adıma iner. Düz sayfada adımlar hemen alttadır; hareket istemeyene kayma gösterilmez. */
  const down = () => { const el = root.current!, stage = el.firstElementChild as HTMLElement; scrollTo({ top: el.offsetTop + (flat ? stage.offsetHeight : (el.offsetHeight - innerHeight) * 0.18), behavior: quiet() ? 'auto' : 'smooth' }); };
  const steps = CHAPTERS.map((c) => <div key={c.title} className={c.ic ? 'part part-in' : 'part'} data-part data-from={c.from} data-to={c.to}><h2>{c.title}</h2><p>{c.text}</p></div>);
  return (
    <section ref={root} className={flat ? 'konsol konsol-flat' : 'konsol'} aria-label="Tanıtım">
      <div className={shown ? 'stage drawn' : 'stage'}>
        <canvas ref={canvas} aria-hidden="true" />
        <div className="stage-text">
          <div className="part opening" data-part data-from="0" data-to="0.06"><h1>Game Jam</h1><p className="motto">Oyunu bu kez sen yap</p><div className="row"><a className="btn btn-main" href="#etkinlikler">Etkinliklere git</a>{!flat && <button type="button" className="btn" onClick={jump}>Hemen oyna</button>}</div></div>
          {!flat && steps}
          {!flat && <div className="part part-play" data-part data-from="0.945" data-to="1"><h2>Sıra sende</h2><p>Başla tuşuna bas, düşen parçalarla satırları doldur.</p><p className="hint"><kbd>←</kbd> <kbd>→</kbd> <kbd>↓</kbd> oynatır, <kbd>↑</kbd> çevirir, <kbd>Boşluk</kbd> bırakır, <kbd>Esc</kbd> duraklatır.</p><p className="score" role="status" aria-live={game.mode === 'oyun' ? 'off' : 'polite'}>{game.mode === 'izle' ? 'Şimdilik konsol kendi kendine oynuyor.' : game.mode === 'bitti' ? `Oyun bitti. Skorun ${game.score}, rekorun ${game.best}.` : game.mode === 'durdu' ? `Oyun durdu. Skorun ${game.score}.` : `Skor ${game.score}, satır ${game.lines}`}</p></div>}
        </div>
        {!flat && <>
          <ul className="tags" aria-hidden="true">{TAGS.map((t) => <li key={t.id} className={`lead-to off${t.at ? ` lead-to-${t.at}` : ''}`} ref={(node) => { if (node) tags.current.set(t.id, node); else tags.current.delete(t.id); }}><span><b>{t.part}</b> {t.use}</span></li>)}</ul>
          <div className="pads" role="group" aria-label="Oyun tuşları">{PADS.map(([k, name]) => <button key={k} type="button" className="pad off" aria-label={k === 'basla' ? START[game.mode] : name} ref={(node) => { if (node) pads.current.set(k, node); else pads.current.delete(k); }} onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); blok.current?.press(k); }} onPointerUp={() => blok.current?.release(k)} onPointerCancel={() => blok.current?.release(k)} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0) { blok.current?.press(k); setTimeout(() => blok.current?.release(k), 90); } }} />)}</div>
        </>}
        <button type="button" className="ride" data-part data-from="0" data-to="0.04" onClick={down}><span>Aşağı kaydır</span><svg viewBox="0 0 7 4" aria-hidden="true" focusable="false"><path d="M0 0h1v1h1v1h1v1h1v-1h1v-1h1v-1h1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1z" /></svg></button>
      </div>
      {flat && <div className="trail">{steps}</div>}
    </section>
  );
}
