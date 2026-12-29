import { type Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Yüzdeki kabartma: ekrandaki desenlerin aynısı, örnek başına "motif" sayısıyla seçilir.
const FACE = `float motif(vec2 q,float k){vec2 a=abs(q);float m=max(a.x,a.y),s=fwidth(q.x)+fwidth(q.y)+.002;
if(k>7.5)return 0.;if(k<1.5)return smoothstep(.11+s,.11,a.y)*smoothstep(.34+s,.34,a.x);if(k<2.5)return smoothstep(.15+s,.15,m);if(k<3.5)return max(smoothstep(.08+s,.08,a.x),smoothstep(.08+s,.08,a.y))*smoothstep(.32+s,.32,m);if(k<4.5)return smoothstep(.33+s,.33,m)*step(0.,q.x*q.y);if(k<5.5)return smoothstep(.3+s,.3,m)*smoothstep(.17,.17+s,m);if(k<6.5)return max(smoothstep(.32+s,.32,m)*smoothstep(.24,.24+s,m),smoothstep(.1+s,.1,m));return max(smoothstep(.07+s,.07,abs(q.x+q.y))*smoothstep(.32+s,.32,m),0.);}\n`;
/** Köşesi yuvarlatılmış, yüzü desenli blok malzemesi. */
export function blockMaterial(flat = false) {
  const m = flat ? new MeshLambertMaterial() : new MeshStandardMaterial({ roughness: 0.42, metalness: 0, envMapIntensity: 0.75 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float motif;varying float vK;varying vec3 vP,vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=motif;vP=position;vQ=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vK;varying vec3 vP,vQ;\n${FACE}`).replace('#include <color_fragment>', `#include <color_fragment>\n{vec3 a=abs(vQ);vec2 q=a.z>a.x&&a.z>a.y?vP.xy:a.x>a.y?vP.zy:vP.xz;float e=max(abs(q.x),abs(q.y));diffuseColor.rgb*=mix(1.,${flat ? '.5' : '.66'},motif(q,floor(vK+.5)));diffuseColor.rgb*=1.-${flat ? '.5' : '.0'}*smoothstep(.41,.45,e);}`);
  };
  return m;
}
/** Aynı bloktan çok sayıda. put ile tek tek yerleştirilir; ölçeği 0 olan görünmez. */
export class Cubes {
  readonly mesh: InstancedMesh; private motif: InstancedBufferAttribute; private m = new Matrix4(); private v = new Vector3(); private s = new Vector3(); private static still = new Quaternion();
  constructor(readonly count: number, material: MeshLambertMaterial | MeshStandardMaterial, detail = 2) { const g = new RoundedBoxGeometry(0.96, 0.96, 0.96, detail, 0.09); this.motif = new InstancedBufferAttribute(new Float32Array(count).fill(2), 1); g.setAttribute('motif', this.motif); this.mesh = new InstancedMesh(g, material, count); this.mesh.frustumCulled = false; for (let i = 0; i < count; i++) this.put(i, 0, 0, 0, 0); }
  put(i: number, x: number, y: number, z: number, size = 1, turn: Quaternion = Cubes.still) { this.mesh.setMatrixAt(i, this.m.compose(this.v.set(x, y, z), turn, this.s.setScalar(size))); }
  look(i: number, color: Color, motif: number) { this.mesh.setColorAt(i, color); this.motif.setX(i, motif); }
  done(colors = false) { this.mesh.instanceMatrix.needsUpdate = true; if (colors) { if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true; this.motif.needsUpdate = true; } }
}
