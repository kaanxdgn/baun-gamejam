import { CanvasTexture, Color, type IUniform, NearestFilter, NoColorSpace, ShaderMaterial, type Texture, Vector2 } from 'three';
import { cellsOf, type Game } from './game';

/** Ekranın gerçek çözünürlüğü. Tonlar 0 (boş) ile 3 (en koyu) arasındadır. */
export const LW = 160, LH = 136;
const TONES = ['#000000', '#555555', '#aaaaaa', '#ffffff'];
// 5x7 harfler; her sayı bir satır, en soldaki nokta en büyük bit. Türkçe işaretler tabana eklenir.
const RAW = 'A:4ahhvhh B:uhhuhhu C:ehgggHe D:uhhhhhu E:vgguggv F:vgguggg G:ehgnhhe H:hhhvhhh I:e44444e J:72222ic K:hikokih L:ggggggv M:hrllhhh N:hhpljhh O:ehhhhhe P:uhhuggg Q:ehhhlid R:uhhukih S:fgge11u T:v444444 U:hhhhhhe V:hhhhha4 W:hhhllra X:hha4ahh Y:hhha444 Z:v1248gv 0:ehjlphe 1:4c4444e 2:eh1248v 3:v242hhe 4:26aiv22 5:vgu11he 6:68guhhe 7:v124888 8:ehhehhe 9:ehhf12c ::0440440 !:4444404 -:000v000 .:0000044';
const FONT = new Map(RAW.split(' ').map((s) => [s[0], [...s.slice(2)].map((c) => parseInt(c.toLowerCase(), 32))]));
const MARKS: Record<string, [string, number, number]> = { Ç: ['C', 0, 4], Ş: ['S', 0, 4], Ö: ['O', 10, 0], Ü: ['U', 10, 0], İ: ['I', 4, 0], Ğ: ['G', 14, 0] };
export function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, tone = 3, size = 1) {
  c.fillStyle = TONES[tone]; const row = (bits: number, dx: number, dy: number) => { for (let i = 0; i < 5; i++) if (bits & (16 >> i)) c.fillRect(x + (dx + i) * size, y + dy * size, size, size); };
  [...text].forEach((t, k) => { const [base, over, under] = MARKS[t] ?? [t, 0, 0]; FONT.get(base)?.forEach((bits, dy) => row(bits, k * 6, dy)); if (over) row(over, k * 6, -2); if (under) row(under, k * 6, 7); });
}
/** Her parça türünün kendi deseni vardır; renk görmeyen ekranda parçalar desenle ayrılır. */
export function block(c: CanvasRenderingContext2D, kind: number, x: number, y: number, s = 8) {
  const f = (tone: number, a: number, b: number, w: number, h = w) => { c.fillStyle = TONES[tone]; c.fillRect(x + a, y + b, w, h); };
  f(3, 0, 0, s - 0); const m = s - 2; f([2, 1, 2, 1, 2, 1, 2][kind - 1], 1, 1, m);
  if (kind === 1) { f(1, 1, 3, m, 2); } else if (kind === 2) { f(3, 3, 3, s - 6); } else if (kind === 3) { f(0, 3, 1, 2, m); f(0, 1, 3, m, 2); } else if (kind === 4) { f(2, 1, 1, 3); f(2, 4, 4, 3); } else if (kind === 5) { f(0, 2, 2, s - 4); } else if (kind === 6) { f(3, 2, 2, s - 4); f(1, 3, 3, s - 6); } else { f(1, 1, 1, m, 1); f(1, 1, 1, 1, m); f(3, 4, 4, 2); }
}
export type Mode = 'izle' | 'oyun' | 'durdu' | 'bitti';
const box = (c: CanvasRenderingContext2D, lines: string[], y: number) => { const w = Math.max(...lines.map((l) => l.length)) * 6 + 13, h = lines.length * 14 + 8, x = Math.round(52 - w / 2); c.fillStyle = TONES[3]; c.fillRect(x, y, w, h); c.fillStyle = TONES[0]; c.fillRect(x + 2, y + 2, w - 4, h - 4); lines.forEach((l, i) => write(c, l, Math.round(52 - (l.length * 6 - 1) / 2), y + 8 + i * 14)); };
/** Oyun ekranını çizer: solda 12x16 alan, sağda skor, satır ve sıradaki parça. */
export function draw(c: CanvasRenderingContext2D, g: Game, mode: Mode, best: number, t: number) {
  const f = (tone: number, x: number, y: number, w: number, h: number) => { c.fillStyle = TONES[tone]; c.fillRect(x, y, w, h); }; f(1, 0, 0, LW, LH);
  for (let y = 0; y < LH; y += 4) for (let x = y % 8 ? 2 : 0; x < LW; x += 4) if (x > 102 || x < 2) f(0, x, y, 1, 1);
  f(3, 1, 1, 102, 134); f(0, 4, 4, 96, 128); const blink = Math.floor(t * 9) % 2;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const k = g.grid[y * g.w + x]; if (!k) continue; if (g.full.includes(y) && blink) f(0, 4 + x * 8, 4 + y * 8, 8, 8); else block(c, k, 4 + x * 8, 4 + y * 8); }
  if (!g.full.length && !g.over) { for (const [x, y] of cellsOf(g.shadow())) if (y >= 0) { f(1, 4 + x * 8, 4 + y * 8, 8, 8); f(0, 5 + x * 8, 5 + y * 8, 6, 6); } for (const [x, y] of cellsOf(g.piece)) if (y >= 0) block(c, g.piece.kind, 4 + x * 8, 4 + y * 8); }
  const panel = (label: string, y: number, h: number) => { f(3, 105, y, 53, h); f(0, 107, y + 2, 49, h - 4); write(c, label, Math.round(132 - label.length * 3), y + 7); }, num = (n: number, y: number) => { const s = String(n); write(c, s, 153 - s.length * 6, y); };
  panel('SKOR', 1, 29); num(g.score, 19); panel('SATIR', 32, 27); num(g.lines, 49); panel('REKOR', 61, 27); num(Math.max(best, mode === 'izle' ? 0 : g.score), 78); panel('SIRADA', 90, 45); const next = cellsOf({ kind: g.next, turn: 0, x: 0, y: 0 }), wide = g.next === 1 ? 4 : g.next === 2 ? 2 : 3; for (const [x, y] of next) block(c, g.next, 132 - wide * 4 + x * 8, (g.next === 1 ? 104 : 109) + y * 8);
  if (mode === 'durdu') box(c, ['DURDU'], 50); if (mode === 'bitti') box(c, ['OYUN BİTTİ', `SKOR ${g.score}`], 44); if (mode === 'izle' && Math.floor(t * 1.4) % 3) box(c, ['BAŞLAYA BAS'], 52);
}

const HEAD = 'float hash(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5453);}float bayer(vec2 p){p=mod(p,4.);float x=p.x,y=p.y;vec4 a=y<1.?vec4(0,8,2,10):y<2.?vec4(12,4,14,6):y<3.?vec4(3,11,1,9):vec4(15,7,13,5);return (x<1.?a.x:x<2.?a.y:x<3.?a.z:a.w)/16.+.03125;}\n';
export interface Lcd { material: ShaderMaterial; u: Record<'world' | 'mix' | 'curtain' | 'power' | 'time' | 'glow' | 'flip', IUniform>; ctx: CanvasRenderingContext2D; map: CanvasTexture; tones: Color[] }
/** Sıvı kristal ekran: görüntüyü noktalara böler, dört tona indirir, noktaların arasını ve arkaya düşen gölgesini gösterir. */
export function lcd(size: Vector2): Lcd {
  const e = document.createElement('canvas'); e.width = LW; e.height = LH; const ctx = e.getContext('2d')!, map = new CanvasTexture(e); map.colorSpace = NoColorSpace; map.magFilter = map.minFilter = NearestFilter; map.generateMipmaps = false; const tones = [0, 1, 2, 3].map(() => new Color());
  const u = { map: { value: map as Texture }, world: { value: null as Texture | null }, big: { value: size }, tones: { value: tones }, mix: { value: 0 }, curtain: { value: 0 }, power: { value: 1 }, time: { value: 0 }, glow: { value: 1 }, flip: { value: 0 } };
  const material = new ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D map,world;uniform vec2 big;uniform vec3 tones[4];uniform float mix,curtain,power,time,glow,flip;varying vec2 v;${HEAD}
float small(vec2 p){return floor(texture2D(map,(floor(p)+.5)/vec2(${LW}.,${LH}.)).r*3.+.5);}
float large(vec2 p){vec2 c=floor(p);float l=texture2D(world,(c+.5)/big).r;l=flip>.5?l:1.-l;return floor(clamp(l*3.+.5+(bayer(c)-.5)*.62,0.,3.));}
float wall(vec2 p,float l){vec2 s=big/vec2(20.,17.),c=floor(p/s),f=floor(mod(p,s));float r=c.y/17.;bool on=curtain<=1.?r<curtain-.001:r>=curtain-1.;if(!on||curtain<=0.||curtain>=2.)return l;float e=min(min(f.x,f.y),min(s.x-1.-f.x,s.y-1.-f.y));return e<1.?3.:e<3.?1.:e<5.?2.:mod(c.x+c.y,2.)<1.?1.:0.;}
vec3 tone(float l){return l<.5?tones[0]:l<1.5?tones[1]:l<2.5?tones[2]:tones[3];}
void main(){vec2 res=vec2(${LW}.,${LH}.);float k=hash(floor(v*res/4.));bool deep=k<mix;vec2 R=deep?big:res,p=v*R;float l,s;if(deep){l=wall(p,large(p));s=l;}else{l=small(p);s=small(p+vec2(-.55,.7));}
l*=step(k,power*1.2);vec2 f=fract(p),w=fwidth(p);float near=smoothstep(.55,.2,max(w.x,w.y));float gap=1.-smoothstep(.0,.09+w.x,f.x)*smoothstep(1.,.91-w.x,f.x)*smoothstep(.0,.09+w.y,f.y)*smoothstep(1.,.91-w.y,f.y);vec3 c=tone(l);c=mix_(c,tones[0],gap*near*(deep?.16:.42));if(!deep&&l<.5)c=mix_(c,tones[1],smoothstep(.5,2.,s)*.34*power);
vec2 q=v-.5;c*=glow*(1.-dot(q,q)*.22*(1.-mix));gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`.replace(/mix_\(/g, 'blend(').replace('void main(){vec2 res', 'vec3 blend(vec3 a,vec3 b,float t){return a+(b-a)*t;}\nvoid main(){vec2 res') });
  return { material, u: u as unknown as Lcd['u'], ctx, map, tones };
}
