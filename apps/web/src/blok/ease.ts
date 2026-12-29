export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ramp = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Izgara adımıyla ilerler: her tam sayıda durur, aralarda hızla kayar. */
export const snap = (v: number) => { const i = Math.floor(v); return i + ramp(v - i, 0.45, 1); };
export const noise = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
