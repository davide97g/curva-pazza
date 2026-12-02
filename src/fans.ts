import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Ultras in vinile: un'unica geometria (busto, testa, sciarpa a righe, gambe, braccia, capelli o cuffia, occhi)
// disegnata in istanze. Corsa, tifo e lampi di colore sono nel vertex shader: migliaia di omini, una draw call.

export type Team = { name: string; a: number; b: number; desc: string };
export const TEAMS: Team[] = [
  { name: "Squali", a: 0x2f7bff, b: 0xffffff, desc: "azzurro e bianco" },
  { name: "Lupi", a: 0xffc21a, b: 0xd62828, desc: "giallo e rosso" },
  { name: "Vespe", a: 0xffd400, b: 0x1b1b1f, desc: "giallo e nero" },
  { name: "Tori", a: 0x8f1d2c, b: 0xffffff, desc: "granata e bianco" },
  { name: "Draghi", a: 0x1fae5b, b: 0xffffff, desc: "verde e bianco" },
  { name: "Fenicotteri", a: 0xff5fa8, b: 0x1b1b1f, desc: "rosa e nero" },
  { name: "Corvi", a: 0x6c3bd1, b: 0x101014, desc: "viola e nero" },
  { name: "Leoni", a: 0xff7a1a, b: 0x1f3fa8, desc: "arancio e blu" },
];
const SKIN = [0xffd9b8, 0xf1b98c, 0xc98b5e, 0x8a5a3c];
const HAIR = [0x2b1d14, 0x6b4423, 0xe8c26a, 0x1a1a1a];

// parti
const P_SHIRT = 0;
const P_HEAD = 1;
const P_SCARF = 2;
const P_LEG_L = 3;
const P_LEG_R = 4;
const P_ARM_L = 5;
const P_ARM_R = 6;
const P_HAIR = 7;
const P_EYE = 8;

function tag(g: THREE.BufferGeometry, part: number) {
  const n = g.attributes.position.count;
  g.setAttribute("part", new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute("uv");
  return g;
}

function fanGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const body = new THREE.SphereGeometry(0.25, 16, 12);
  body.scale(1, 1.12, 0.86);
  body.translate(0, 0.5, 0);
  parts.push(tag(body, P_SHIRT));
  const head = new THREE.SphereGeometry(0.235, 18, 14);
  head.translate(0, 0.93, 0);
  parts.push(tag(head, P_HEAD));
  // capelli/cuffia: calotta sopra la testa
  const hair = new THREE.SphereGeometry(0.245, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42);
  hair.translate(0, 0.945, 0.012);
  parts.push(tag(hair, P_HAIR));
  const scarf = new THREE.TorusGeometry(0.19, 0.065, 8, 20);
  scarf.rotateX(Math.PI / 2);
  scarf.translate(0, 0.72, 0);
  parts.push(tag(scarf, P_SCARF));
  const tail = new THREE.CapsuleGeometry(0.05, 0.2, 3, 6);
  tail.scale(1.25, 1, 0.6);
  tail.translate(0.09, 0.58, -0.2); // le frange davanti (-z = avanti)
  parts.push(tag(tail, P_SCARF));
  for (const s of [-1, 1]) {
    const leg = new THREE.CapsuleGeometry(0.085, 0.16, 4, 8);
    leg.translate(s * 0.11, 0.17, 0);
    parts.push(tag(leg, s < 0 ? P_LEG_L : P_LEG_R));
    const arm = new THREE.CapsuleGeometry(0.068, 0.17, 4, 8);
    arm.translate(s * 0.29, 0.5, 0);
    parts.push(tag(arm, s < 0 ? P_ARM_L : P_ARM_R));
    const eye = new THREE.SphereGeometry(0.036, 8, 6);
    eye.scale(1, 1.3, 0.6);
    eye.translate(s * 0.085, 0.95, -0.215);
    parts.push(tag(eye, P_EYE));
  }
  const g = mergeGeometries(parts)!;
  g.computeBoundingSphere();
  return g;
}

const v3 = (hex: number) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
};

export class Fans {
  mesh: THREE.InstancedMesh;
  private anim: THREE.InstancedBufferAttribute;
  private lk: THREE.InstancedBufferAttribute;
  private m: Float32Array;
  private a: Float32Array;
  private l: Float32Array;
  cap: number;
  count = 0;
  uniforms = { uTime: { value: 0 } };
  private obj = new THREE.Object3D();

  constructor(cap: number) {
    this.cap = cap;
    const g = fanGeometry();
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.lk = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    this.lk.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAnim", this.anim);
    g.setAttribute("aLook", this.lk);
    this.a = this.anim.array as Float32Array;
    this.l = this.lk.array as Float32Array;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.0 });
    const teamA = TEAMS.map((t) => v3(t.a));
    const teamB = TEAMS.map((t) => v3(t.b).multiplyScalar(t.b === 0xffffff ? 0.78 : 1)); // il bianco puro sotto i fari bruciava nel bagliore
    const skin = SKIN.map(v3);
    const hairs = HAIR.map(v3);
    const u = this.uniforms;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = u.uTime;
      sh.uniforms.uTeamA = { value: teamA };
      sh.uniforms.uTeamB = { value: teamB };
      sh.uniforms.uSkin = { value: skin };
      sh.uniforms.uHair = { value: hairs };
      sh.vertexShader =
        `attribute float part;
attribute vec4 aAnim; // fase, corsa, tifo, squadra
attribute vec4 aLook; // pelle, capelli, lampo, rabbia
uniform float uTime;
uniform vec3 uTeamA[${TEAMS.length}];
uniform vec3 uTeamB[${TEAMS.length}];
uniform vec3 uSkin[4];
uniform vec3 uHair[4];
varying vec3 vCol;
varying float vFlash;
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
` + sh.vertexShader;
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `float ph = aAnim.x;
float run = aAnim.y;
float cheer = aAnim.z;
float sw = sin(ph) * 0.95 * run;
float wave = sin(uTime * 13.0 + ph * 2.7);
float legA = 0.0, armX = 0.0, armZ = 0.0;
vec3 piv = vec3(0.0);
if (part > 2.5 && part < 4.5) {
  float side = part < 3.5 ? -1.0 : 1.0;
  legA = sw * side;
  piv = vec3(side * 0.11, 0.31, 0.0);
} else if (part > 4.5 && part < 6.5) {
  float side = part < 5.5 ? -1.0 : 1.0;
  armX = -sw * side * 0.85 * (1.0 - cheer);
  armZ = side * cheer * (2.55 + wave * 0.35) + side * 0.12;
  piv = vec3(side * 0.27, 0.64, 0.0);
}
vec3 objectNormal = rotZ(rotX(vec3(normal), legA + armX), armZ);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`,
        )
        .replace(
          "#include <begin_vertex>",
          `vec3 transformed = position - piv;
transformed = rotZ(rotX(transformed, legA + armX), armZ) + piv;
// saltelli: corsa (rimbalzo) o tifo (salto sul posto)
float hop = abs(sin(ph)) * 0.08 * run + cheer * max(0.0, sin(uTime * 8.0 + ph * 3.1)) * 0.28;
transformed.y += hop;
// busto inclinato in avanti quando corre
transformed = rotX(transformed - vec3(0.0, 0.05, 0.0), -0.12 * run) + vec3(0.0, 0.05, 0.0);
int ti = int(aAnim.w + 0.5);
vec3 A = uTeamA[ti];
vec3 B = uTeamB[ti];
vec3 col;
if (part < 0.5) col = A;
else if (part < 1.5) col = uSkin[int(aLook.x + 0.5)];
else if (part < 2.5) {
  float st = position.y < 0.66 ? floor(position.y * 22.0) : floor(atan(position.z, position.x) * 2.5);
  col = mod(st, 2.0) < 1.0 ? A : B;
} else if (part < 4.5) col = mix(vec3(0.07, 0.08, 0.12), B * 0.35, 0.4);
else if (part < 6.5) col = A * 0.92;
else if (part < 7.5) col = aLook.y > 3.5 ? (aLook.w > 0.5 ? A : B) : uHair[int(aLook.y + 0.5)];
else col = vec3(0.02);
// rabbia (nemici): faccia arrossata
if (part > 0.5 && part < 1.5) col = mix(col, vec3(0.95, 0.35, 0.3), aLook.w * 0.35);
vFlash = aLook.z;
vCol = mix(col, vec3(1.0), aLook.z * 0.6);`,
        );
      sh.fragmentShader =
        `varying vec3 vCol;
varying float vFlash;
` + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vCol;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCol * vFlash * 0.9;");
    };
    mat.customProgramCacheKey = () => "fans-v1";
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.m = this.mesh.instanceMatrix.array as Float32Array;
  }

  begin() {
    this.count = 0;
  }

  // yaw 0 = guarda avanti (-z). look: byte casuale (pelle 2 bit, capelli 3 bit).
  push(x: number, y: number, z: number, yaw: number, s: number, ph: number, run: number, cheer: number, team: number, look: number, flash = 0, anger = 0) {
    if (this.count >= this.cap) return;
    const i = this.count++;
    const o = i * 16;
    const c = Math.cos(yaw) * s;
    const sn = Math.sin(yaw) * s;
    const m = this.m;
    m[o] = c;
    m[o + 1] = 0;
    m[o + 2] = -sn;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = s;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = sn;
    m[o + 9] = 0;
    m[o + 10] = c;
    m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    this.setAttrs(i, ph, run, cheer, team, look, flash, anger);
  }

  // omino che vola via: rotazione libera
  pushTumble(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number, ph: number, team: number, look: number, flash = 0) {
    if (this.count >= this.cap) return;
    const i = this.count++;
    const o = this.obj;
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.setScalar(s);
    o.updateMatrix();
    o.matrix.toArray(this.m, i * 16);
    this.setAttrs(i, ph, 1, 1, team, look, flash, 0);
  }

  private setAttrs(i: number, ph: number, run: number, cheer: number, team: number, look: number, flash: number, anger: number) {
    const a = this.a;
    const l = this.l;
    const k = i * 4;
    a[k] = ph;
    a[k + 1] = run;
    a[k + 2] = cheer;
    a[k + 3] = team;
    l[k] = look & 3;
    const h = (look >> 2) & 7;
    l[k + 1] = h > 4 ? 4 : h; // 0-3 capelli, 4 cuffia nel secondo colore (più frequente)
    l[k + 2] = flash;
    l[k + 3] = anger;
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.anim.clearUpdateRanges();
    this.anim.addUpdateRange(0, this.count * 4);
    this.anim.needsUpdate = true;
    this.lk.clearUpdateRanges();
    this.lk.addUpdateRange(0, this.count * 4);
    this.lk.needsUpdate = true;
  }
}
