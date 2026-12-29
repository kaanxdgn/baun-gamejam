import { AmbientLight, BoxGeometry, CircleGeometry, Color, DirectionalLight, Euler, InstancedMesh, MathUtils, Matrix4, Mesh, MeshBasicMaterial, type MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three';
import { blockMaterial, Cubes } from './cube';
import { clamp, mix, noise, ramp, snap } from './ease';

/** Ekranın içindeki dünya bu çözünürlükte çizilir, sonra dört tona indirilir. */
export const RW = 320, RH = 272;
// Harfler parça numarasıdır; aynı harfli dört hücre bir parçadır.
const TEAM = ['abbbcccc', 'aabddeef', 'gahddeff', 'ghhiiefj', 'gghiijjj'], TEAM_KIND = '4312657327';
const PILE = 'GKKKIIJJLLLLHHFB|GGzKCIIJADEEHHFB|GyzzCCxJADDEEFFB|yyyzCwxxAADvvuuB|sskwwwqxprrvvutt|sskgjqqnpprloutt|mmkgjqnnpfrlooii|mmkgjdnbffllhoci|eeegjddbf77hhhci|6e99aadb55788cc1|66699aab55788441|2222000033334411'.split('|'), PILE_KIND = '161142672551643513711625435722627434713456325761', ORDER = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CUP = ['..aaaaaaa..', 'bbabaaacabb', 'b.abaaaca.b', 'b.abaaaca.b', 'bbabaaacabb', '..abaaaca..', '...abaca...', '....aba....', '.....b.....', '....bab....', '...baaab...', '..ccccccc..'];
const D35: Record<string, string> = { 0: 'xxxx.xx.xx.xxxx', 1: '.x.xx..x..x.xxx', 2: 'xxx..xxxxx..xxx', 3: 'xxx..x.xx..xxxx', 4: 'x.xx.xxxx..x..x', 5: 'xxxx..xxx..xxxx', 6: 'xxxx..xxxx.xxxx', 7: 'xxx..x..x.x..x.', 8: 'xxxx.xxxxx.xxxx', 9: 'xxxx.xxxx..xxxx' };
interface Cell { x: number; y: number; id: number; kind: number }
const read = (rows: string[], kind: (id: number) => number, order: string): Cell[] => rows.flatMap((r, y) => [...r].map((c, x) => ({ x, y: rows.length - 1 - y, id: order.indexOf(c), kind: kind(order.indexOf(c)) })));
const team = read(TEAM, (i) => Number(TEAM_KIND[i]), 'abcdefghij'), pile = read(PILE, (i) => Number(PILE_KIND[i]), ORDER);
/** Kamera: bakılan nokta, görünmesi gereken en ve boy, açı. */
interface Shot { x: number; y: number; w: number; h: number; yaw: number; pitch: number }
export const PART = { team: [0.5, 0.612], time: [0.612, 0.748], cup: [0.748, 0.9] } as const;

export function inner() {
  const scene = new Scene(), cam = new PerspectiveCamera(38, RW / RH, 0.5, 260), cubeMat = blockMaterial(true) as MeshLambertMaterial, N = 1100, cubes = new Cubes(N, cubeMat, 1), bg = new Color(), Q = new Quaternion(), E = new Euler(), v = new Vector3(), gray = new Color();
  scene.add(cubes.mesh); scene.background = bg; const sun = new DirectionalLight('#ffffff', 2.1), fill = new AmbientLight('#ffffff', 1.65); sun.position.set(-5, 9, 8); scene.add(sun, fill);
  const LEVEL = [0, 0.78, 0.42, 1, 0.56, 0.86, 0.34, 0.68], tint = (i: number, l: number, motif: number) => cubes.look(i, gray.setScalar(l), motif);
  // Arka plan: basamaklı tepeler, ay ve bulutlar. Tonları temaya göre değişir.
  const flat = (l: number, night: number) => { const m = new MeshBasicMaterial(); m.userData = { l, night }; return m; }, backs: MeshBasicMaterial[] = [], wall = (l: number, night: number) => { const m = flat(l, night); backs.push(m); return m; };
  const hills = (cx: number, z: number, wide: number, top: number, seed: number, m: MeshBasicMaterial) => { const unit = new BoxGeometry(1, 1, 1), n = Math.round(wide / 2), o = new InstancedMesh(unit, m, n), M = new Matrix4(); for (let i = 0; i < n; i++) { const h = Math.max(1, Math.round((Math.sin(i * 0.55 + seed) * 0.5 + 0.5) * top * (0.55 + 0.45 * noise(i + seed)))) * 1.0 + 12; o.setMatrixAt(i, M.makeScale(2, h, 1).setPosition(cx + (i - n / 2) * 2, h / 2 - 13, z)); } o.frustumCulled = false; scene.add(o); };
  const X = [0, 90, 180]; for (const [i, x] of X.entries()) { if (i === 2) continue; hills(x, -26, 96, 13, 1 + i * 3, wall(0.93, 0.12)); hills(x, -17, 76, 7, 4 + i * 5, wall(0.84, 0.22)); if (i) continue; const moon = new Mesh(new CircleGeometry(4.2, 40), wall(0.7, 0.92)); moon.position.set(x + 9, 14, -34); scene.add(moon); }
  const puff = new InstancedMesh(new PlaneGeometry(1, 1), wall(0.86, 0.3), 48); puff.frustumCulled = false; scene.add(puff);
  const rays = new ShaderMaterial({ uniforms: { t: { value: 0 }, night: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'uniform float t,night;varying vec2 u;void main(){float a=atan(u.y,u.x)/6.28318*18.+t*.35,l=step(.5,fract(a)),r=length(u);float d=mix(.98,.8,l),n=mix(.04,.3,l)*smoothstep(.5,.0,r)*1.6;gl_FragColor=vec4(vec3(mix(d,n,night)),1.);}' }), fan = new Mesh(new PlaneGeometry(120, 120), rays); fan.position.set(X[2], 7, -16); scene.add(fan);
  const floorM = [wall(0.5, 0.5), wall(0.5, 0.5), wall(0.5, 0.5)]; X.forEach((x, i) => { const f = new Mesh(new BoxGeometry(120, 12, 14), floorM[i]); f.position.set(x, -7.02, 0); scene.add(f); });
  // Gözler: bloklara can verir
  const EYES = 40, white = new InstancedMesh(new PlaneGeometry(0.3, 0.42), new MeshBasicMaterial({ color: '#ffffff' }), EYES * 2), black = new InstancedMesh(new PlaneGeometry(0.15, 0.22), new MeshBasicMaterial({ color: '#000000' }), EYES * 2); for (const o of [white, black]) { o.frustumCulled = false; scene.add(o); } const m4 = new Matrix4(), one = new Vector3(), off = new Vector3();
  let eye = 0; const look = (x: number, y: number, z: number, size: number, turn: Quaternion, t: number, dx: number, dy: number) => { if (eye >= EYES) return; const shut = Math.sin(t * 0.9 + eye * 2.7) > 0.985 ? 0.12 : 1; for (const s of [-1, 1]) { const i = eye * 2 + (s > 0 ? 1 : 0); off.set(s * 0.2, 0.06, 0.5).multiplyScalar(size).applyQuaternion(turn); white.setMatrixAt(i, m4.compose(v.set(x, y, z).add(off), turn, one.set(size, size * shut, 1))); off.z += 0.012; black.setMatrixAt(i, m4.compose(v.set(x + dx * 0.07, y + dy * 0.09, z).add(off), turn, one.set(size, size * shut, 1))); } eye++; };
  const center = Array.from({ length: 10 }, (_, i) => { const c = team.filter((a) => a.id === i); return [c.reduce((s, a) => s + a.x, 0) / 4, c.reduce((s, a) => s + a.y, 0) / 4]; }), faces = Array.from({ length: 10 }, (_, i) => team.filter((a) => a.id === i).sort((a, b) => b.y - a.y || a.x - b.x)[0]);
  const still = new Quaternion(); let clockText = '';

  function shot(p: number): Shot {
    const [a, b] = PART.team, [, c] = PART.time, [, d] = PART.cup; if (p < b) { const q = clamp((p - a) / (b - a)); return { x: X[0], y: 3.6, w: 12.5, h: 11.5, yaw: mix(-20, 14, q), pitch: mix(10, 4, q) }; }
    if (p < c) { const q = clamp((p - b) / (c - b)); return { x: X[1], y: mix(5.6, 9.4, ramp(q, 0.1, 0.9)), w: 22.5, h: mix(17, 24.5, ramp(q, 0.1, 0.9)), yaw: mix(18, -12, q), pitch: mix(-3, 3, q) }; }
    const q = clamp((p - c) / (d - c)); return { x: X[2], y: mix(5, 6.9, ramp(q, 0, 0.5)), w: 16.5, h: 19.5, yaw: mix(-22, 10, q), pitch: mix(6, -2, q) };
  }
  function update(p: number, t: number, night: number, fx: number, fy: number, tall: boolean, px: number, py: number) {
    let i = 0; eye = 0; const put = (x: number, y: number, z: number, l: number, motif: number, size = 1, turn: Quaternion = still) => { if (i >= N) return; cubes.put(i, x, y, z, size, turn); tint(i, night > 0.5 ? l * 0.8 + 0.22 : l * 0.98, motif); i++; };
    bg.setScalar(night > 0.5 ? 0.03 : 1); for (const m of backs) m.color.setScalar(night > 0.5 ? m.userData.night : m.userData.l); for (const m of floorM) m.color.setScalar(night > 0.5 ? 0.36 : 0.6); rays.uniforms.t.value = t; rays.uniforms.night.value = night > 0.5 ? 1 : 0;
    const [a, b] = PART.team, [, c] = PART.time, [, d] = PART.cup;
    if (p < b + 0.01) {
      // Takım: on farklı parça gelir, birbirine tam oturur
      const q = clamp((p - a) / (b - a)), done = ramp(q, 0.72, 0.78);
      for (let k = 0; k < 10; k++) {
        const s = 0.02 + k * 0.042, e = clamp((q - s) / 0.3), rest = 1 - (1 - Math.pow(1 - e, 1.5)), side = k % 2 ? 1 : -1, from = [side * (5 + noise(k) * 7), 7 + noise(k + 9) * 9, noise(k + 4) * 7 - 1], sx = snap(from[0] * clamp(rest * 2 - 0.9) * 1.1), sy = snap(from[1] * rest * 1.0), z = from[2] * rest, turn = snap((2 + (k % 3)) * clamp(rest * 1.8 - 0.5)) * side * (Math.PI / 2); Q.setFromEuler(E.set(0, 0, turn)); const [cx, cy] = center[k], hop = done * Math.max(0, Math.sin(t * 5 - cx * 0.7)) * 0.45, bob = (1 - done) * rest * Math.sin(t * 1.7 + k) * 0.3;
        for (const u of team) { if (u.id !== k) continue; off.set((u.x - cx) * 0.95, (u.y - cy) * 0.95, 0).applyQuaternion(Q); const x = X[0] - 3.5 + cx + sx + off.x, y = cy - 0.5 + sy + off.y + hop + bob; put(x, y, z, LEVEL[u.kind], u.kind, 0.985, Q); if (u === faces[k]) look(x, y, z, 1, still, t + k, rest > 0.05 ? -side : px, rest > 0.05 ? -1 : py); }
      }
    }
    if (p > b - 0.01 && p < c + 0.01) {
      // Sayaç: 48 saatten geriye, blok rakamlarla; yığın yükselir
      const q = clamp((p - b) / (c - b)), run = ramp(q, 0.1, 0.94), left = Math.round((1 - run) * 48 * 60), text = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`, hot = run > 0.86 && run < 1 ? Math.floor(t * 6) % 2 : 0, top = mix(7.2, 14.5, ramp(q, 0.1, 0.9)); clockText = text; let cx = X[1] - 8;
      for (const ch of text) { if (ch === ':') { for (const y of [1, 3]) put(cx, top + y, 1, night > 0.5 ? 1 : 0.06, 8, 0.95); cx += 2; continue; } [...D35[ch]].forEach((o, n) => { if (o === 'x') put(cx + (n % 3), top + 4 - Math.floor(n / 3) + Math.sin(t * 2 + cx) * 0.06, 1, hot ? 0.55 : night > 0.5 ? 1 : 0.06, 8, 1.02); }); cx += 4; }
      const total = 48, now = run * (total + 3); for (const [layer, z, lag, dim] of [[0, 0, 0, 1], [1, -6, 5, 0.72], [2, -12, 9, 0.5]] as const) for (const u of pile) { const f = now - lag - u.id; if (f <= 0) continue; const x = X[1] + (layer % 2 ? 7.5 - u.x : u.x - 7.5) * (layer ? 1.0 : 1) + (layer === 1 ? 5 : layer === 2 ? -7 : 0), fall = snap(Math.max(0, (1 - f / 3) * 9)); put(x, u.y - 0.5 + fall, z, layer ? (night > 0.5 ? LEVEL[u.kind] * 0.42 * dim : 1 + layer * 0.28) : LEVEL[u.kind], u.kind); }
    }
    if (p > c - 0.01) {
      // Kupa: satır satır kurulur, bloklar aşağıda sevinir, sonra her şey ekrandan dışarı taşar
      const q = clamp((p - c) / (d - c)), blow = Math.pow(ramp(q, 0.76, 1), 2), S = X[2];
      CUP.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '.') return; const row = 11 - y, f = clamp((q - 0.06 - row * 0.022 - noise(x * 3 + y) * 0.03) / 0.1), fall = snap((1 - f) * 15), n = noise(x * 17 + y * 5), dirX = (x - 5) * 0.5 + (n - 0.5) * 3, dirY = (row - 5) * 0.5; if (f <= 0) return; Q.setFromEuler(E.set(blow * n * 9, blow * n * 7, 0)); for (const z of ch === 'a' ? [-0.5, 0.5] : [0]) put(S + x - 5 + dirX * blow * 7, 2.5 + row + fall + dirY * blow * 7, z + blow * (10 + n * 16), ch === 'a' ? 0.92 : ch === 'b' ? 0.66 : 0.4, ch === 'c' ? 4 : 2, 1, Q); }));
      for (let k = -4; k <= 4; k++) for (let j = 0; j < 2; j++) put(S + k, j - 0.5 + 0, 0, 0.3 + ((k + j) & 1) * 0.16, 2); for (let k = 0; k < 14; k++) { const s = k % 2 ? 1 : -1, x = S + s * (6 + Math.floor(k / 2) * 1.55), z = 1 + (k % 3), y = -0.5 + Math.abs(Math.sin(t * 4 + k * 1.3)) * 1.3; put(x, y, z, LEVEL[1 + (k % 7)], 2); look(x, y, z, 1, still, t + k, -s, 1); }
      for (let k = 0; k < 60; k++) { const h = 20 - ((t * (2.4 + noise(k) * 2) + noise(k + 7) * 22) % 22), x = S - 15 + noise(k + 3) * 30; Q.setFromEuler(E.set(t * 2 + k, k, t + k)); if (q > 0.36) put(x, h, -4 + noise(k + 1) * 6, LEVEL[1 + (k % 7)], 1, 0.34, Q); }
    }
    const used = i; for (; i < N; i++) cubes.put(i, 0, -90, 0, 0); cubes.mesh.count = Math.max(1, used); cubes.done(true); for (let k = eye * 2; k < EYES * 2; k++) { white.setMatrixAt(k, m4.makeScale(0, 0, 0)); black.setMatrixAt(k, m4); } white.instanceMatrix.needsUpdate = black.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < 48; k++) { const g = Math.floor(k / 6), bx = X[g % 2] - 34 + ((noise(g) * 70 + t * (0.5 + noise(g + 2) * 0.5)) % 70), by = 11 + noise(g + 5) * 9, n = k % 6; puff.setMatrixAt(k, m4.makeScale([7, 5, 3, 4, 2, 2][n], 1, 1).setPosition(bx + [0, 0.5, 1.5, -0.5, 3.5, -3][n], by + [0, 1, 2, -1, 1, 0][n], -30)); } puff.instanceMatrix.needsUpdate = true;
    // Ekranın yalnızca görünen bölümüne sığacak uzaklık; yazının olduğu yan boş kalır
    const s = shot(p), needW = tall ? s.w : s.w / 0.6, needH = tall ? s.h / 0.62 : s.h, full = Math.max(needH / fy, needW / ((RW / RH) * fx)), D = full / 2 / Math.tan(MathUtils.degToRad(cam.fov / 2)), yaw = MathUtils.degToRad(s.yaw + px * 5), pitch = MathUtils.degToRad(s.pitch); cam.setViewOffset(RW, RH, tall ? 0 : -RW * fx * 0.18, tall ? -RH * fy * 0.13 : 0, RW, RH); cam.position.set(s.x + Math.sin(yaw) * Math.cos(pitch) * D, s.y + Math.sin(pitch) * D, Math.cos(yaw) * Math.cos(pitch) * D); cam.near = D * 0.1; cam.far = D + 80; cam.lookAt(s.x, s.y, 0); cam.updateProjectionMatrix();
    return clockText;
  }
  return { scene, cam, update };
}
