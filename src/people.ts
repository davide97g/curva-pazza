import * as THREE from "three";

// Persone vere (Quaternius, CC0) preparate da tools/prep-people.ts: geometrie dei due corpi in due dettagli e
// animazioni già cotte (matrici 3x4 per osso, 30 pose al secondo) che il vertex shader legge da una texture.

// zone dei vertici (le stesse di tools/prep-people.ts)
export const Z = { SKIN: 0, TORSO: 1, SLEEVE: 2, FOREARM: 3, PANTS: 4, SHOE: 5, HAIR: 6, EYE: 7, IRIS: 8, BROW: 9, SCARF: 10, CAP: 11, POMPOM: 12, SOLE: 13, HAND: 14, CARD: 15 };
// pezzi opzionali (bit della maschera per istanza)
export const V = { BUZZED: 1, PARTED: 2, LONG: 3, BEARD: 4, BUNS: 5, BUZZED_F: 6, BEANIE: 7, CARD: 8, SCARF: 9 };

type Lod = { n: number; tris: number; pos: number; nor: number; jnt: number; wgt: number; zone: number; vari: number; idx: number };
type Meta = {
  fps: number;
  height: number;
  clips: { name: string; dur: number; n: number; row: number; loop: boolean }[];
  bodies: { name: string; hi: Lod; lo: Lod; bones: { count: number; rows: number; at: number; names: string[] } }[];
};

export type People = {
  geos: THREE.BufferGeometry[][]; // [corpo][0 lo, 1 hi]
  bones: THREE.DataTexture; // tutte le pose, i corpi uno sotto l'altro
  boneCount: number;
  bodyRows: number;
  clip: Record<string, number>;
  clipTable: THREE.Vector2[]; // (riga di partenza, pose)
  clips: Meta["clips"];
};

let ready: Promise<People> | null = null;
export function loadPeople(base = "./people/"): Promise<People> {
  ready ??= (async () => {
    const [meta, buf] = await Promise.all([
      fetch(base + "people.json").then((r) => r.json() as Promise<Meta>),
      fetch(base + "people.bin").then((r) => r.arrayBuffer()),
    ]);
    const geo = (l: Lod) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(buf, l.pos, l.n * 3), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, l.nor, l.n * 3), 3, true));
      g.setAttribute("aJ", new THREE.BufferAttribute(new Uint8Array(buf, l.jnt, l.n * 4), 4));
      g.setAttribute("aW", new THREE.BufferAttribute(new Uint8Array(buf, l.wgt, l.n * 4), 4, true));
      g.setAttribute("aZone", new THREE.BufferAttribute(new Uint8Array(buf, l.zone, l.n), 1));
      g.setAttribute("aVari", new THREE.BufferAttribute(new Uint8Array(buf, l.vari, l.n), 1));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, l.idx, l.tris * 3), 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.2);
      return g;
    };
    const b0 = meta.bodies[0].bones;
    const rows = b0.rows;
    const w = b0.count * 3;
    const data = new Uint16Array(w * 4 * rows * meta.bodies.length);
    meta.bodies.forEach((b, k) => data.set(new Uint16Array(buf, b.bones.at, w * 4 * rows), k * w * 4 * rows));
    const tex = new THREE.DataTexture(data, w, rows * meta.bodies.length, THREE.RGBAFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    const clip: Record<string, number> = {};
    meta.clips.forEach((c, i) => (clip[c.name] = i));
    return {
      geos: meta.bodies.map((b) => [geo(b.lo), geo(b.hi)]),
      bones: tex,
      boneCount: b0.count,
      bodyRows: rows,
      clip,
      clipTable: meta.clips.map((c) => new THREE.Vector2(c.row, c.n)),
      clips: meta.clips,
    };
  })();
  return ready;
}

// skinning dalle pose cotte: due clip (A, B) mescolate da blend, ognuna interpolata tra due pose
export const BONES_GLSL = (nClips: number) => /* glsl */ `
attribute vec4 aJ;
attribute vec4 aW;
attribute float aZone;
attribute float aVari;
uniform highp sampler2D uBones;
uniform float uBodyRow;
uniform vec2 uClip[${nClips}];
mat4 boneAt(int j, int row) {
  ivec2 c = ivec2(j * 3, row);
  vec4 a = texelFetch(uBones, c, 0);
  vec4 b = texelFetch(uBones, c + ivec2(1, 0), 0);
  vec4 d = texelFetch(uBones, c + ivec2(2, 0), 0);
  return mat4(a.x, b.x, d.x, 0.0, a.y, b.y, d.y, 0.0, a.z, b.z, d.z, 0.0, a.w, b.w, d.w, 1.0);
}
mat4 poseMat(float clip, float t) {
  vec2 ci = uClip[int(clip + 0.5)];
  float f = clamp(t, 0.0, 1.0) * ci.y;
  float f0 = min(floor(f), ci.y - 1.0);
  float fr = f - f0;
  int r0 = int(uBodyRow + ci.x + f0);
  mat4 m = mat4(0.0);
  for (int k = 0; k < 4; k++) {
    float w = aW[k];
    if (w > 0.0) {
      int j = int(aJ[k] + 0.5);
      m += w * ((1.0 - fr) * boneAt(j, r0) + fr * boneAt(j, r0 + 1));
    }
  }
  return m;
}
// pezzo opzionale nascosto per questa istanza?
bool hiddenPiece(float mask) {
  int v = int(aVari + 0.5);
  return v > 0 && ((int(mask + 0.5) >> v) & 1) == 0;
}
`;
