import * as THREE from "three";
import { humanParts, merge } from "./human";

// Ultras: una persona fatta in codice (human.ts) disegnata in istanze. Lo scheletro (anche, ginocchia, spalle,
// gomiti, busto, testa) si muove nel vertex shader: corsa, pogo, pugno, applauso, braccia larghe. Vestiti,
// capelli, pelle e pose cambiano per istanza. Due dettagli: vicino alla camera il modello ricco, lontano quello leggero.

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
const SKIN = [0xf3cfb3, 0xe0aa84, 0xb97a55, 0x6e4430];
const HAIR = [0x231710, 0x5a3a22, 0xc9a25a, 0x111111];
const PANTS = [0x2c4a78, 0x16171c, 0x5d6270];

const v3 = (hex: number, k = 1) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r * k, c.g * k, c.b * k);
};

function fanGeometry(quality: number) {
  const parts = humanParts(quality, "fan");
  const g = merge(parts.map((p) => p.geo));
  const n = g.attributes.position.count;
  const bone = new Float32Array(n);
  const role = new Float32Array(n);
  const vari = new Float32Array(n);
  let o = 0;
  for (const p of parts) {
    const c = p.geo.attributes.position.count;
    bone.fill(p.bone, o, o + c);
    role.fill(p.role, o, o + c);
    vari.fill(p.vari, o, o + c);
    o += c;
  }
  g.setAttribute("bone", new THREE.BufferAttribute(bone, 1));
  g.setAttribute("role", new THREE.BufferAttribute(role, 1));
  g.setAttribute("vari", new THREE.BufferAttribute(vari, 1));
  g.computeBoundingSphere();
  return g;
}

// scheletro: stesso codice per il colore e per le ombre
const SKIN_GLSL = /* glsl */ `
attribute float bone;
attribute float role;
attribute float vari;
attribute vec4 aAnim; // fase, corsa, tifo, squadra
attribute vec4 aLook; // pelle, capelli (1..5), vestito, lampo
attribute vec4 aBody; // pantaloni, posa, rabbia (rivale), colore capelli
uniform float uTime;
mat3 rx(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 ry(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rz(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void joint(inout vec3 p, inout vec3 n, vec3 piv, mat3 r) { p = r * (p - piv) + piv; n = r * n; }
float hairId() { return aBody.z > 0.5 ? 3.0 : aLook.y; }
void skin(inout vec3 p, inout vec3 n) {
  if (vari > 0.5 && abs(vari - hairId()) > 0.5) { p = vec3(0.0); return; }
  float ph = aAnim.x, run = aAnim.y, cheer = aAnim.z, pose = aBody.y;
  float sw = sin(ph);
  // corsa
  float thL = sw * 0.85 * run, thR = -sw * 0.85 * run;
  float knL = -(0.12 + 1.25 * max(0.0, -sin(ph + 0.9))) * run;
  float knR = -(0.12 + 1.25 * max(0.0, sin(ph + 0.9))) * run;
  float sxL = -sw * 0.8 * run, sxR = sw * 0.8 * run;
  float szL = -0.1, szR = 0.1;
  float elL = 0.25 + 1.2 * run, elR = 0.25 + 1.2 * run;
  float lean = -0.2 * run, twist = sw * 0.25 * run;
  float nod = 0.06 * run, turn = -twist * 0.7;
  float hop = abs(cos(ph)) * 0.05 * run, sway = 0.0;
  // fermi: braccia lungo i fianchi
  float idle = (1.0 - run) * (1.0 - cheer);
  szL -= idle * 0.06; szR += idle * 0.06;
  elL = mix(elL, 0.18, idle); elR = mix(elR, 0.18, idle);
  // tifo
  if (cheer > 0.001) {
    float k = uTime * 7.0 + ph * 3.0;
    float j = max(0.0, sin(k));
    float cZL = 0.0, cZR = 0.0, cXL = 0.0, cXR = 0.0, cEL = 0.3, cER = 0.3, cTh = 0.0, cKn = 0.0, cHop = 0.0, cSway = 0.0, cNod = 0.0, cTw = 0.0;
    if (pose < 0.5) { // pogo, braccia al cielo
      cZL = -2.75 - 0.18 * sin(k * 2.0); cZR = 2.75 + 0.18 * sin(k * 2.0 + 1.0);
      cXL = 0.2; cXR = 0.2; cEL = 0.25; cER = 0.25;
      cHop = j * 0.2 - (1.0 - j) * 0.05; cTh = (1.0 - j) * 0.45; cKn = -(1.0 - j) * 0.9; cNod = -0.22;
    } else if (pose < 1.5) { // pugno che pompa, l'altra mano sul fianco
      float pm = 0.5 + 0.5 * sin(k * 1.4);
      cZR = 2.45 + pm * 0.25; cXR = 0.35; cER = 0.2 + (1.0 - pm) * 1.5;
      cZL = -0.55; cXL = -0.2; cEL = 1.9;
      cHop = j * 0.06; cNod = -0.28 * pm; cTw = 0.15;
    } else if (pose < 2.5) { // applausi sopra la testa
      float cl = abs(sin(k * 1.7));
      cZL = -2.45 + cl * 0.4; cZR = 2.45 - cl * 0.4; cXL = 0.45; cXR = 0.45; cEL = 0.55; cER = 0.55;
      cHop = j * 0.08; cNod = -0.18;
    } else { // braccia larghe, ondeggia a tempo
      float w = sin(uTime * 3.2 + ph);
      cZL = -1.5 - w * 0.4; cZR = 1.5 - w * 0.4; cXL = 0.15; cXR = 0.15; cEL = 0.2; cER = 0.2;
      cSway = w * 0.14; cHop = j * 0.04; cNod = -0.1;
    }
    szL = mix(szL, cZL, cheer); szR = mix(szR, cZR, cheer);
    sxL = mix(sxL, cXL, cheer); sxR = mix(sxR, cXR, cheer);
    elL = mix(elL, cEL, cheer); elR = mix(elR, cER, cheer);
    thL = mix(thL, cTh, cheer); thR = mix(thR, cTh, cheer);
    knL = mix(knL, cKn, cheer); knR = mix(knR, cKn, cheer);
    hop = mix(hop, cHop, cheer); sway = cSway * cheer; nod = mix(nod, cNod, cheer);
    twist = mix(twist, cTw, cheer); turn = mix(turn, 0.0, cheer);
    lean = mix(lean, 0.04, cheer);
  }
  int b = int(bone + 0.5);
  // gambe
  if (b == 4) joint(p, n, vec3(-0.088, 0.34, 0.0), rx(knL));
  if (b == 6) joint(p, n, vec3(0.088, 0.34, 0.0), rx(knR));
  if (b == 3 || b == 4) joint(p, n, vec3(-0.088, 0.6, 0.0), rx(thL));
  if (b == 5 || b == 6) joint(p, n, vec3(0.088, 0.6, 0.0), rx(thR));
  // braccia
  if (b == 8) joint(p, n, vec3(-0.205, 0.74, 0.0), rx(elL));
  if (b == 10) joint(p, n, vec3(0.205, 0.74, 0.0), rx(elR));
  if (b == 7 || b == 8) joint(p, n, vec3(-0.19, 0.955, 0.0), rx(sxL) * rz(szL));
  if (b == 9 || b == 10) joint(p, n, vec3(0.19, 0.955, 0.0), rx(sxR) * rz(szR));
  // testa, busto
  if (b == 2) joint(p, n, vec3(0.0, 1.06, 0.0), ry(turn) * rx(nod));
  if (b == 1 || b == 2 || b >= 7) joint(p, n, vec3(0.0, 0.7, 0.0), ry(twist) * rx(lean));
  // tutto il corpo
  joint(p, n, vec3(0.0), rz(sway));
  p.y += hop;
}
`;

export class Fans {
  meshes: THREE.InstancedMesh[];
  private attrs: { anim: THREE.InstancedBufferAttribute; look: THREE.InstancedBufferAttribute; body: THREE.InstancedBufferAttribute }[];
  counts = [0, 0];
  caps: number[];
  uniforms = { uTime: { value: 0 } };
  near = new THREE.Vector3(); // posizione della camera: chi è vicino ha il modello ricco
  nearDist = 15;
  private obj = new THREE.Object3D();

  constructor(cap: number, hiCap = 140) {
    this.caps = [cap, hiCap];
    const u = this.uniforms;
    const teamA = TEAMS.map((t) => v3(t.a));
    const teamB = TEAMS.map((t) => v3(t.b, t.b === 0xffffff ? 0.82 : 1));
    const skin = SKIN.map((c) => v3(c));
    const hair = HAIR.map((c) => v3(c));
    const pants = PANTS.map((c) => v3(c));
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: u.uTime, uTeamA: { value: teamA }, uTeamB: { value: teamB }, uSkin: { value: skin }, uHair: { value: hair }, uPants: { value: pants } });
      sh.vertexShader =
        SKIN_GLSL +
        `uniform vec3 uTeamA[${TEAMS.length}];
uniform vec3 uTeamB[${TEAMS.length}];
uniform vec3 uSkin[4];
uniform vec3 uHair[4];
uniform vec3 uPants[3];
varying vec3 vCol;
varying float vFlash;
varying float vRough;
` +
        sh.vertexShader;
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `vec3 objectNormal = vec3(normal);
vec3 skinned = position;
skin(skinned, objectNormal);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`,
        )
        .replace(
          "#include <begin_vertex>",
          `vec3 transformed = skinned;
int ti = int(aAnim.w + 0.5);
vec3 A = uTeamA[ti];
vec3 Bc = uTeamB[ti];
vec3 sk = uSkin[int(aLook.x + 0.5)];
float of = aLook.z;
vec3 dark = vec3(0.03, 0.035, 0.05);
float bl = dot(Bc, vec3(0.333));
vec3 hood = bl > 0.6 ? vec3(0.5, 0.52, 0.56) : (bl < 0.08 ? vec3(0.09, 0.09, 0.11) : Bc * 0.85);
// righe verticali sulla maglia (vestito 1)
float stripe = mod(floor(position.x * 15.0 + 40.5), 2.0);
vec3 torso = of < 0.5 ? A : of < 1.5 ? (stripe < 1.0 ? A : Bc) : of < 2.5 ? dark : hood;
vec3 slU = of < 1.5 ? A : of < 2.5 ? dark : hood;
vec3 slL = of < 1.5 ? sk : slU;
vec3 trim = of < 1.5 ? Bc : A;
vec3 pantsC = uPants[int(aBody.x + 0.5)];
vec3 hairC = uHair[int(aBody.w + 0.5)];
int r = int(role + 0.5);
vec3 col = sk;
float rough = 0.6;
if (r == 1) { col = torso; rough = of > 1.5 && of < 2.5 ? 0.45 : 0.82; }
else if (r == 2) { col = trim; rough = 0.8; }
else if (r == 3) { col = pantsC; rough = 0.9; }
else if (r == 4) { col = aBody.x > 0.5 ? vec3(0.85) : vec3(0.06); rough = 0.5; }
else if (r == 5) { col = vec3(0.82, 0.82, 0.8); rough = 0.7; }
else if (r == 6) { col = hairC; rough = 0.85; }
else if (r == 7) { col = vec3(0.95); rough = 0.2; }
else if (r == 8) { col = vec3(0.04, 0.03, 0.03); rough = 0.15; }
else if (r == 9) {
  float st = position.y < 0.99 ? floor(position.y * 38.0) : floor(atan(position.z, position.x) * 2.2);
  col = mod(st, 2.0) < 1.0 ? A : Bc; rough = 0.95;
}
else if (r == 10) { col = slU; rough = 0.82; }
else if (r == 11) { col = slL; rough = of < 1.5 ? 0.6 : 0.82; }
else if (r == 12) { col = A; rough = 0.7; }
else if (r == 13) { col = aBody.z > 0.5 ? A : Bc; rough = 0.95; }
else if (r == 14) { col = vec3(0.25, 0.04, 0.05); rough = 0.4; }
else if (r == 15) { col = hairC * 0.8; rough = 0.9; }
else if (r == 16) { col = aBody.z > 0.5 ? Bc : A; rough = 0.95; }
// rivali: un filo più rossi in faccia
if (r == 0) col = mix(col, vec3(0.9, 0.35, 0.3), aBody.z * 0.2);
vFlash = aLook.w;
vCol = mix(col, vec3(1.0), aLook.w * 0.6);
vRough = rough;`,
        );
      sh.fragmentShader =
        `varying vec3 vCol;
varying float vFlash;
varying float vRough;
` + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vCol;")
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vRough;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCol * vFlash * 0.9;");
    };
    mat.customProgramCacheKey = () => "fans-human-v2";
    // ombre con la stessa posa
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = u.uTime;
      sh.vertexShader = SKIN_GLSL + sh.vertexShader;
      sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position;\nvec3 nn = vec3(0.0, 1.0, 0.0);\nskin(transformed, nn);");
    };
    depth.customProgramCacheKey = () => "fans-human-depth-v2";

    this.meshes = [];
    this.attrs = [];
    [0.36, 0.8].forEach((quality, k) => {
      const g = fanGeometry(quality);
      const capK = this.caps[k];
      const anim = new THREE.InstancedBufferAttribute(new Float32Array(capK * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const look = new THREE.InstancedBufferAttribute(new Float32Array(capK * 4), 4).setUsage(THREE.DynamicDrawUsage);
      const body = new THREE.InstancedBufferAttribute(new Float32Array(capK * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aAnim", anim);
      g.setAttribute("aLook", look);
      g.setAttribute("aBody", body);
      const m = new THREE.InstancedMesh(g, mat, capK);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.castShadow = true;
      m.receiveShadow = k === 1;
      m.customDepthMaterial = depth;
      m.frustumCulled = false;
      m.count = 0;
      this.meshes.push(m);
      this.attrs.push({ anim, look, body });
    });
  }

  begin() {
    this.counts[0] = this.counts[1] = 0;
  }

  private slot(x: number, y: number, z: number): [number, number] {
    const dx = x - this.near.x;
    const dy = y - this.near.y;
    const dz = z - this.near.z;
    let k = dx * dx + dy * dy + dz * dz < this.nearDist * this.nearDist ? 1 : 0;
    if (k === 1 && this.counts[1] >= this.caps[1]) k = 0;
    if (this.counts[k] >= this.caps[k]) return [-1, -1];
    return [k, this.counts[k]++];
  }

  // yaw 0 = guarda avanti (-z). look: byte casuale da cui escono pelle, capelli, vestiti, posa, corporatura.
  push(x: number, y: number, z: number, yaw: number, s: number, ph: number, run: number, cheer: number, team: number, look: number, flash = 0, anger = 0) {
    const [k, i] = this.slot(x, y, z);
    if (k < 0) return;
    const h = hash(look);
    const build = 0.93 + ((h >>> 8) & 15) * 0.012; // spalle più o meno larghe
    const tall = 0.95 + ((h >>> 12) & 15) * 0.007;
    const sx = s * build;
    const sy = s * tall;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const m = this.meshes[k].instanceMatrix.array as Float32Array;
    const o = i * 16;
    m[o] = c * sx;
    m[o + 1] = 0;
    m[o + 2] = -sn * sx;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = sy;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = sn * s;
    m[o + 9] = 0;
    m[o + 10] = c * s;
    m[o + 11] = 0;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;
    this.setAttrs(k, i, ph, run, cheer, team, look, h, flash, anger);
  }

  // omino che vola via: rotazione libera, si sbraccia
  pushTumble(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number, ph: number, team: number, look: number, flash = 0) {
    const [k, i] = this.slot(x, y, z);
    if (k < 0) return;
    const o = this.obj;
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.setScalar(s);
    o.updateMatrix();
    o.matrix.toArray(this.meshes[k].instanceMatrix.array as Float32Array, i * 16);
    this.setAttrs(k, i, ph, 1, 0.6, team, look, hash(look), flash, 0, 3);
  }

  private setAttrs(k: number, i: number, ph: number, run: number, cheer: number, team: number, look: number, h: number, flash: number, anger: number, pose = -1) {
    const at = this.attrs[k];
    const a = at.anim.array as Float32Array;
    const l = at.look.array as Float32Array;
    const b = at.body.array as Float32Array;
    const j = i * 4;
    a[j] = ph;
    a[j + 1] = run;
    a[j + 2] = cheer;
    a[j + 3] = team;
    l[j] = look & 3;
    l[j + 1] = 1 + ((look >>> 2) % 5); // capelli 1..5
    l[j + 2] = (h >>> 2) & 3; // maglia, maglia a righe, bomber, felpa
    l[j + 3] = flash;
    b[j] = (h >>> 4) % 3; // jeans, neri, tuta
    b[j + 1] = pose >= 0 ? pose : (h >>> 6) & 3;
    b[j + 2] = anger;
    b[j + 3] = (look & 3) >= 2 ? (h & 1 ? 0 : 3) : (h >>> 16) & 3; // pelle scura: capelli scuri
  }

  end() {
    this.meshes.forEach((m, k) => {
      const n = this.counts[k];
      m.count = n;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n * 16);
      m.instanceMatrix.needsUpdate = true;
      for (const at of [this.attrs[k].anim, this.attrs[k].look, this.attrs[k].body]) {
        at.clearUpdateRanges();
        at.addUpdateRange(0, n * 4);
        at.needsUpdate = true;
      }
    });
  }
}

function hash(x: number) {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
