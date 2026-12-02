import * as THREE from "three";
import { BONES_GLSL, V, type People } from "./people";

// Ultras: persone vere (Quaternius, CC0, vedi people.ts) disegnate in istanze. Le animazioni sono già cotte in una
// texture: ogni istanza sceglie due clip (es. corsa e tifo) e quanto mescolarle. Vestiti, pelle, capelli, barba e
// cuffia cambiano per istanza; i vestiti sono colori per zona del corpo. Due corpi (uomo, donna) in due dettagli:
// vicino alla camera il modello ricco, lontano quello leggero.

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
const SKIN = [0xf1c8a8, 0xd9a07a, 0xa86d4a, 0x5e3a28];
const HAIR = [0x2a1a10, 0x5a3a22, 0xc9a25a, 0x121010];
const PANTS = [0x2c4a78, 0x17181d, 0x5d6270];
export const REF_OUTFIT = 4;

const v3 = (hex: number, k = 1) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r * k, c.g * k, c.b * k);
};

// acconciature possibili per corpo (maschere di pezzi)
const bit = (...v: number[]) => v.reduce((m, x) => m | (1 << x), 0);
const HAIR_M = [bit(V.BUZZED), bit(V.PARTED), bit(V.BUZZED, V.BEARD), bit(V.PARTED, V.BEARD), bit(V.BEANIE), bit(V.BEANIE, V.BEARD), bit(V.LONG), 0];
const HAIR_F = [bit(V.LONG), bit(V.BUNS), bit(V.BUZZED_F), bit(V.BEANIE, V.LONG)];
const BEANIE = bit(V.BEANIE);
const SCARF = bit(V.SCARF);

const COLOR_GLSL = /* glsl */ `
attribute vec4 aClip; // clip A, tempo A (0..1), clip B, tempo B
attribute vec4 aAnim; // mescola B, squadra, lampo, rabbia (rivale)
attribute vec4 aLook; // pelle, vestito, pantaloni, colore capelli
attribute float aMask; // pezzi opzionali visibili
uniform vec3 uTeamA[${TEAMS.length}];
uniform vec3 uTeamB[${TEAMS.length}];
uniform vec3 uSkin[4];
uniform vec3 uHair[4];
uniform vec3 uPants[3];
varying vec3 vCol;
varying float vFlash;
varying float vRough;
`;

const SKIN_CHUNK = /* glsl */ `
mat4 sk = poseMat(aClip.x, aClip.y);
if (aAnim.x > 0.001) sk = (1.0 - aAnim.x) * sk + aAnim.x * poseMat(aClip.z, aClip.w);
if (hiddenPiece(aMask)) sk = mat4(0.0);
`;

export class Fans {
  meshes: THREE.InstancedMesh[]; // [uomo lo, uomo hi, donna lo, donna hi]
  private attrs: { clip: THREE.InstancedBufferAttribute; anim: THREE.InstancedBufferAttribute; look: THREE.InstancedBufferAttribute; mask: THREE.InstancedBufferAttribute }[];
  counts = [0, 0, 0, 0];
  caps: number[];
  uniforms = { uTime: { value: 0 } };
  near = new THREE.Vector3(); // posizione della camera: chi è vicino ha il modello ricco
  nearDist = 15;
  private obj = new THREE.Object3D();
  private P: People;
  private c: Record<string, number>;
  private dur: number[];

  constructor(people: People, cap: number, hiCap = 140) {
    this.P = people;
    this.c = people.clip;
    this.dur = people.clips.map((c) => c.dur);
    const femCap = Math.ceil(cap * 0.3);
    this.caps = [cap, hiCap, femCap, Math.ceil(hiCap * 0.5)];
    const u = this.uniforms;
    const shared = {
      uTime: u.uTime,
      uBones: { value: people.bones },
      uClip: { value: people.clipTable },
      uTeamA: { value: TEAMS.map((t) => v3(t.a)) },
      uTeamB: { value: TEAMS.map((t) => v3(t.b, t.b === 0xffffff ? 0.82 : 1)) },
      uSkin: { value: SKIN.map((c) => v3(c)) },
      uHair: { value: HAIR.map((c) => v3(c)) },
      uPants: { value: PANTS.map((c) => v3(c)) },
    };
    const nc = people.clips.length;
    const makeMat = (body: number) => {
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, shared, { uBodyRow: { value: body * people.bodyRows } });
        sh.vertexShader = BONES_GLSL(nc) + COLOR_GLSL + sh.vertexShader;
        sh.vertexShader = sh.vertexShader
          .replace(
            "#include <beginnormal_vertex>",
            `${SKIN_CHUNK}
vec3 objectNormal = mat3(sk) * normal;
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`,
          )
          .replace(
            "#include <begin_vertex>",
            `vec3 transformed = (sk * vec4(position, 1.0)).xyz;
int ti = int(aAnim.y + 0.5);
vec3 A = uTeamA[ti];
vec3 Bc = uTeamB[ti];
vec3 skc = uSkin[int(aLook.x + 0.5)];
float of = aLook.y;
vec3 dark = vec3(0.035, 0.04, 0.055);
float bl = dot(Bc, vec3(0.333));
vec3 hood = bl > 0.6 ? vec3(0.5, 0.52, 0.56) : (bl < 0.08 ? vec3(0.09, 0.09, 0.11) : Bc * 0.85);
// maglia a righe verticali (vestito 1): in metri del modello
float stripe = mod(floor(position.x * 14.0 + 40.5), 2.0);
vec3 torso = of < 0.5 ? A : of < 1.5 ? (stripe < 1.0 ? A : Bc) : of < 2.5 ? dark : of < 3.5 ? hood : vec3(0.02);
vec3 sleeve = of < 1.5 ? A : of < 2.5 ? dark : of < 3.5 ? hood : vec3(0.02);
vec3 forearm = of < 1.5 || of > 3.5 ? skc : sleeve;
vec3 pantsC = of > 3.5 ? vec3(0.02) : uPants[int(aLook.z + 0.5)];
vec3 hairC = uHair[int(aLook.w + 0.5)];
int z = int(aZone + 0.5);
vec3 col = skc;
float rough = 0.55;
if (z == 1) { col = torso; rough = of > 1.5 && of < 2.5 ? 0.42 : 0.85; }
else if (z == 2) { col = sleeve; rough = 0.85; }
else if (z == 3) { col = forearm; rough = of < 1.5 || of > 3.5 ? 0.55 : 0.85; }
else if (z == 4) { col = pantsC; rough = 0.92; }
else if (z == 5) { col = of > 3.5 || aLook.z > 0.5 ? vec3(0.03) : vec3(0.86); rough = 0.5; }
else if (z == 6) { col = hairC; rough = 0.8; }
else if (z == 7) { col = vec3(0.92); rough = 0.15; }
else if (z == 8) { col = vec3(0.05, 0.035, 0.03); rough = 0.1; }
else if (z == 9) { col = hairC * 0.75; rough = 0.9; }
else if (z == 10) { col = mod(floor(position.y * 30.0), 2.0) < 1.0 ? A : Bc; rough = 0.95; }
else if (z == 11) { col = aAnim.w > 0.5 ? A : Bc; rough = 0.95; }
else if (z == 12) { col = aAnim.w > 0.5 ? Bc : A; rough = 0.95; }
else if (z == 13) { col = vec3(0.8); rough = 0.7; }
else if (z == 15) { col = vec3(0.95, 0.06, 0.1); rough = 0.35; }
// rivali: un filo più rossi in faccia
if (z == 0) col = mix(col, vec3(0.9, 0.35, 0.3), aAnim.w * 0.2);
vFlash = aAnim.z;
vCol = mix(col, vec3(1.0), aAnim.z * 0.6);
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
      mat.customProgramCacheKey = () => `people-${body}`;
      return mat;
    };
    // ombre con la stessa posa
    const makeDepth = (body: number) => {
      const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      d.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, shared, { uBodyRow: { value: body * people.bodyRows } });
        sh.vertexShader = BONES_GLSL(nc) + COLOR_GLSL + sh.vertexShader;
        sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", `${SKIN_CHUNK}\nvec3 transformed = (sk * vec4(position, 1.0)).xyz;`);
      };
      d.customProgramCacheKey = () => `people-depth-${body}`;
      return d;
    };

    this.meshes = [];
    this.attrs = [];
    for (let body = 0; body < 2; body++) {
      const mat = makeMat(body);
      const depth = makeDepth(body);
      for (let lod = 0; lod < 2; lod++) {
        const k = body * 2 + lod;
        const base = people.geos[body][lod];
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
        g.setIndex(base.index);
        g.boundingSphere = base.boundingSphere;
        const capK = this.caps[k];
        const mk = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(capK * n), n).setUsage(THREE.DynamicDrawUsage);
        const at = { clip: mk(4), anim: mk(4), look: mk(4), mask: mk(1) };
        g.setAttribute("aClip", at.clip);
        g.setAttribute("aAnim", at.anim);
        g.setAttribute("aLook", at.look);
        g.setAttribute("aMask", at.mask);
        const m = new THREE.InstancedMesh(g, mat, capK);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.castShadow = true;
        m.receiveShadow = lod === 1;
        m.customDepthMaterial = depth;
        m.frustumCulled = false;
        m.count = 0;
        this.meshes.push(m);
        this.attrs.push(at);
      }
    }
  }

  get lowMeshes() {
    return [this.meshes[0], this.meshes[2]];
  }

  begin() {
    this.counts.fill(0);
  }

  private slot(x: number, y: number, z: number, body: number, forceHi = false): [number, number] {
    const dx = x - this.near.x;
    const dy = y - this.near.y;
    const dz = z - this.near.z;
    let lod = forceHi || dx * dx + dy * dy + dz * dz < this.nearDist * this.nearDist ? 1 : 0;
    let k = body * 2 + lod;
    if (lod === 1 && this.counts[k] >= this.caps[k] && !forceHi) k = body * 2;
    if (this.counts[k] >= this.caps[k]) return [-1, -1];
    return [k, this.counts[k]++];
  }

  private body(h: number) {
    return (h >>> 20) % 10 < 2 ? 1 : 0; // 1 su 5 è una ragazza
  }

  // yaw 0 = guarda avanti (-z). look: byte casuale da cui escono pelle, capelli, vestiti, posa, corpo.
  push(x: number, y: number, z: number, yaw: number, s: number, ph: number, run: number, cheer: number, team: number, look: number, flash = 0, anger = 0) {
    const h = hash(look);
    const body = this.body(h);
    const [k, i] = this.slot(x, y, z, body);
    if (k < 0) return;
    const build = 0.95 + ((h >>> 8) & 15) * 0.008; // spalle più o meno larghe
    const tall = 0.94 + ((h >>> 12) & 15) * 0.008;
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
    this.setLook(k, i, look, h, body, team, flash, anger);
    this.setMotion(k, i, h, ph, run, cheer, anger);
  }

  // tifoso che vola via: rotazione libera, si sbraccia
  pushTumble(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number, ph: number, team: number, look: number, flash = 0) {
    const h = hash(look);
    const body = this.body(h);
    const [k, i] = this.slot(x, y, z, body);
    if (k < 0) return;
    const o = this.obj;
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.setScalar(s);
    o.updateMatrix();
    o.matrix.toArray(this.meshes[k].instanceMatrix.array as Float32Array, i * 16);
    this.setLook(k, i, look, h, body, team, flash, 0);
    this.setClips(k, i, this.c.Hit_Chest, 0.5 + 0.4 * Math.sin(ph * 0.7), this.c.Jump_Loop, frac(ph * 0.05), 0.5);
  }

  // l'arbitro (o chi serve): matrice libera, clip scelte da fuori, sempre col modello ricco
  pushRef(matrix: THREE.Matrix4, clipA: string, tA: number, clipB: string, tB: number, blend: number, flash: number) {
    const [k, i] = this.slot(0, 0, 0, 0, true);
    if (k < 0) return;
    matrix.toArray(this.meshes[k].instanceMatrix.array as Float32Array, i * 16);
    const at = this.attrs[k];
    const l = at.look.array as Float32Array;
    const a = at.anim.array as Float32Array;
    const j = i * 4;
    l[j] = 1;
    l[j + 1] = REF_OUTFIT;
    l[j + 2] = 1;
    l[j + 3] = 0;
    a[j] = 0;
    a[j + 1] = 0;
    a[j + 2] = flash;
    a[j + 3] = 0;
    (at.mask.array as Float32Array)[i] = bit(V.BUZZED, V.CARD);
    this.setClips(k, i, this.c[clipA], tA, this.c[clipB], tB, blend);
  }

  private setLook(k: number, i: number, look: number, h: number, body: number, team: number, flash: number, anger: number) {
    const at = this.attrs[k];
    const l = at.look.array as Float32Array;
    const a = at.anim.array as Float32Array;
    const j = i * 4;
    const skin = look & 3;
    l[j] = skin;
    l[j + 1] = (h >>> 2) & 3; // maglia, maglia a righe, bomber, felpa
    l[j + 2] = (h >>> 4) % 3; // jeans, neri, tuta
    l[j + 3] = skin >= 2 ? (h & 1 ? 0 : 3) : (h >>> 16) & 3; // pelle scura: capelli scuri
    a[j + 1] = team;
    a[j + 2] = flash;
    a[j + 3] = anger;
    const styles = body ? HAIR_F : HAIR_M;
    let mask = styles[(look >>> 2) % styles.length];
    // i rivali portano tutti la cuffia nel loro colore: dall'alto si distinguono
    if (anger > 0.5) mask = (mask & bit(V.BEARD)) | BEANIE;
    (at.mask.array as Float32Array)[i] = mask | SCARF;
  }

  private setMotion(k: number, i: number, h: number, ph: number, run: number, cheer: number, anger: number) {
    const C = this.c;
    const t = this.uniforms.uTime.value;
    const pose = (h >>> 6) & 3;
    const cheerClip = [C.Cheer_Up, C.Cheer_Fist, C.Cheer_Clap, C.Dance_Loop][pose];
    const cheerT = frac(t / this.dur[cheerClip] + (h & 255) / 255);
    let a: number;
    let ta: number;
    if (run > 0.5) {
      if (anger > 0.5) {
        // rivali in rissa: pugni
        a = h & 1 ? C.Punch_Jab : C.Punch_Cross;
        ta = frac(ph / (Math.PI * 2));
      } else {
        a = C.Jog_Fwd_Loop;
        ta = frac(ph / (Math.PI * 2));
      }
    } else {
      a = C.Idle_Loop;
      ta = frac(t / this.dur[a] + ph * 0.1);
    }
    this.setClips(k, i, a, ta, cheerClip, cheerT, Math.min(1, cheer));
  }

  private setClips(k: number, i: number, a: number, ta: number, b: number, tb: number, blend: number) {
    const cl = this.attrs[k].clip.array as Float32Array;
    const j = i * 4;
    cl[j] = a;
    cl[j + 1] = ta;
    cl[j + 2] = b;
    cl[j + 3] = tb;
    (this.attrs[k].anim.array as Float32Array)[j] = blend;
  }

  end() {
    this.meshes.forEach((m, k) => {
      const n = this.counts[k];
      m.count = n;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n * 16);
      m.instanceMatrix.needsUpdate = true;
      const at = this.attrs[k];
      for (const [b, w] of [
        [at.clip, 4],
        [at.anim, 4],
        [at.look, 4],
        [at.mask, 1],
      ] as const) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, n * w);
        b.needsUpdate = true;
      }
    });
  }
}

const frac = (x: number) => x - Math.floor(x);

function hash(x: number) {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
