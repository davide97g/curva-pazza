import * as THREE from "three";

// Particelle: coriandoli (istanze), fumo dei fumogeni e scintille (punti morbidi).

const puffVert = `attribute float aSize; attribute vec4 aCol;
varying vec4 vCol;
#include <fog_pars_vertex>
void main(){
  vCol = aCol;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (420.0 / -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const puffFrag = `varying vec4 vCol;
#include <common>
#include <fog_pars_fragment>
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
  #include <fog_fragment>
}`;

class Points {
  pts: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private v: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private grow: Float32Array;
  private base: Float32Array; // rgb + alpha iniziali
  private drag: Float32Array;
  private grav: Float32Array;
  private n = 0;
  private cap: number;
  private head = 0;
  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.v = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.max = new Float32Array(cap);
    this.grow = new Float32Array(cap);
    this.base = new Float32Array(cap * 4);
    this.drag = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsLib.fog },
      vertexShader: puffVert,
      fragmentShader: puffFrag,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      fog: true,
    });
    this.pts = new THREE.Points(g, m);
    this.pts.frustumCulled = false;
    g.setDrawRange(0, 0);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, r: number, gg: number, b: number, a: number, drag = 1, grav = 0) {
    // anello: quando è pieno sovrascrive le più vecchie
    const i = this.n < this.cap ? this.n++ : (this.head = (this.head + 1) % this.cap);
    this.pos.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = life;
    this.max[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.base.set([r, gg, b, a], i * 4);
    this.drag[i] = drag;
    this.grav[i] = grav;
  }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 4 + 3] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= k;
      this.v[i * 3 + 1] = this.v[i * 3 + 1] * k - this.grav[i] * dt;
      this.v[i * 3 + 2] *= k;
      this.pos[i * 3] += this.v[i * 3] * dt;
      this.pos[i * 3 + 1] += this.v[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const f = Math.max(0, this.life[i] / this.max[i]);
      this.col[i * 4] = this.base[i * 4];
      this.col[i * 4 + 1] = this.base[i * 4 + 1];
      this.col[i * 4 + 2] = this.base[i * 4 + 2];
      this.col[i * 4 + 3] = this.base[i * 4 + 3] * Math.min(1, f * 2.5) * Math.min(1, (1 - f) * 12 + 0.2);
    }
    const g = this.pts.geometry;
    g.setDrawRange(0, this.n);
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aCol as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() {
    this.life.fill(0);
    this.col.fill(0);
  }
}

export class Fx {
  smoke = new Points(1400, false);
  glow = new Points(1600, true);
  confetti: THREE.InstancedMesh;
  private cn = 0;
  private cHead = 0;
  private cCap = 900;
  private cp: Float32Array;
  private cv: Float32Array;
  private cr: Float32Array;
  private cl: Float32Array;
  private obj = new THREE.Object3D();
  private tmpC = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.add(this.smoke.pts, this.glow.pts);
    const g = new THREE.PlaneGeometry(0.12, 0.2);
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, metalness: 0.2 });
    this.confetti = new THREE.InstancedMesh(g, m, this.cCap);
    this.confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confetti.frustumCulled = false;
    this.confetti.count = 0;
    this.confetti.setColorAt(0, new THREE.Color());
    scene.add(this.confetti);
    this.cp = new Float32Array(this.cCap * 3);
    this.cv = new Float32Array(this.cCap * 3);
    this.cr = new Float32Array(this.cCap * 4);
    this.cl = new Float32Array(this.cCap);
  }

  confettiBurst(x: number, y: number, z: number, n: number, colors: number[], power = 1) {
    for (let k = 0; k < n; k++) {
      const i = this.cn < this.cCap ? this.cn++ : (this.cHead = (this.cHead + 1) % this.cCap);
      const a = Math.random() * Math.PI * 2;
      const s = (2 + Math.random() * 5) * power;
      this.cp.set([x + (Math.random() - 0.5) * 2, y, z + (Math.random() - 0.5) * 2], i * 3);
      this.cv.set([Math.cos(a) * s, (5 + Math.random() * 7) * power, Math.sin(a) * s], i * 3);
      this.cr.set([Math.random() * 6, Math.random() * 6, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16], i * 4);
      this.cl[i] = 2.5 + Math.random() * 1.5;
      this.confetti.setColorAt(i, this.tmpC.setHex(colors[k % colors.length]));
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  // nuvola colorata (fumogeno) che sale
  flare(x: number, y: number, z: number, color: THREE.Color) {
    this.glow.emit(x, y, z, (Math.random() - 0.5) * 0.6, 1 + Math.random(), (Math.random() - 0.5) * 0.6, 0.35, 0.5, -0.8, color.r * 3, color.g * 3, color.b * 3, 0.9, 2);
    if (Math.random() < 0.6) this.smoke.emit(x, y + 0.2, z + 0.3, (Math.random() - 0.5) * 0.6, 1.8 + Math.random(), 1.5 + Math.random() * 1.5, 1.8, 0.45, 1.3, color.r * 0.7 + 0.08, color.g * 0.7 + 0.08, color.b * 0.7 + 0.08, 0.22, 0.6, -0.2);
  }
  pop(x: number, y: number, z: number, color: THREE.Color, big = 1) {
    for (let k = 0; k < 5; k++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.emit(x, y, z, Math.cos(a) * 3 * big, 1 + Math.random() * 3, Math.sin(a) * 3 * big, 0.35, 0.35 * big, -0.4, color.r * 2.5, color.g * 2.5, color.b * 2.5, 1, 4, 6);
    }
    this.smoke.emit(x, y, z, 0, 0.6, 0, 0.6, 0.6 * big, 2.5, 1, 1, 1, 0.6, 3);
  }
  clash(x: number, y: number, z: number) {
    for (let k = 0; k < 2; k++) {
      const a = Math.random() * Math.PI * 2;
      this.glow.emit(x, y, z, Math.cos(a) * 5, 2 + Math.random() * 4, Math.sin(a) * 5, 0.2, 0.22, 0, 1.6, 1.2, 0.5, 1, 4, 10);
    }
    if (Math.random() < 0.5) this.smoke.emit(x, y, z, 0, 1, 0, 0.8, 0.7, 2, 0.85, 0.82, 0.78, 0.4, 2);
  }
  firework(x: number, y: number, z: number, color: THREE.Color) {
    for (let k = 0; k < 70; k++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = 9 + Math.random() * 3;
      this.glow.emit(x, y, z, Math.cos(a) * r * s, u * s, Math.sin(a) * r * s, 1.3 + Math.random() * 0.5, 0.7, -0.3, color.r * 4, color.g * 4, color.b * 4, 1, 1.6, 4);
    }
    this.glow.emit(x, y, z, 0, 0, 0, 0.25, 9, -20, 6, 6, 6, 1, 0, 0);
  }
  ring(x: number, y: number, z: number, color: THREE.Color, n = 24, speed = 7) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      this.glow.emit(x, y, z, Math.cos(a) * speed, 0.5, Math.sin(a) * speed, 0.45, 0.5, -0.5, color.r * 3, color.g * 3, color.b * 3, 1, 3, 0);
    }
  }

  update(dt: number) {
    this.smoke.update(dt);
    this.glow.update(dt);
    const o = this.obj;
    let live = 0;
    for (let i = 0; i < this.cn; i++) {
      if (this.cl[i] <= 0) {
        o.scale.setScalar(0);
        o.updateMatrix();
        this.confetti.setMatrixAt(i, o.matrix);
        continue;
      }
      live++;
      this.cl[i] -= dt;
      const v = this.cv;
      v[i * 3 + 1] -= 9 * dt;
      // i coriandoli planano: forte attrito in caduta
      const k = Math.exp(-2.2 * dt);
      v[i * 3] *= k;
      v[i * 3 + 2] *= k;
      if (v[i * 3 + 1] < -1.6) v[i * 3 + 1] = -1.6;
      this.cp[i * 3] += v[i * 3] * dt + Math.sin(this.cl[i] * 5 + i) * 0.6 * dt;
      this.cp[i * 3 + 1] += v[i * 3 + 1] * dt;
      this.cp[i * 3 + 2] += v[i * 3 + 2] * dt;
      if (this.cp[i * 3 + 1] < 0.02) {
        this.cp[i * 3 + 1] = 0.02;
        v[i * 3] = v[i * 3 + 2] = 0;
      }
      this.cr[i * 4] += this.cr[i * 4 + 2] * dt;
      this.cr[i * 4 + 1] += this.cr[i * 4 + 3] * dt;
      o.position.set(this.cp[i * 3], this.cp[i * 3 + 1], this.cp[i * 3 + 2]);
      o.rotation.set(this.cr[i * 4], this.cr[i * 4 + 1], 0);
      o.scale.setScalar(Math.min(1, this.cl[i] * 2));
      o.updateMatrix();
      this.confetti.setMatrixAt(i, o.matrix);
    }
    this.confetti.count = live ? this.cn : 0;
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.smoke.clear();
    this.glow.clear();
    this.cl.fill(0);
  }
}
