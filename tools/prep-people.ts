// Prepara i tifosi dai modelli Quaternius (CC0): Universal Base Characters + Universal Animation Library.
//
//   bun tools/prep-people.ts [cartella dei pack]     (default ~/Downloads/quaternius, zip scompattati in chars/ e anim/)
//
// Uscita in public/people/ (people.json + people.bin), per i due corpi (uomo, donna):
//   - due mesh (hi, lo) con corpo, occhi, sopracciglia, tutte le acconciature, sciarpa e cuffia generate qui. Ogni
//     vertice ha una zona (pelle, maglia, pantaloni, scarpe…: i vestiti sono colori per zona, li sceglie lo shader) e
//     un pezzo opzionale (capelli, barba, cuffia) che lo shader mostra o nasconde per tifoso;
//   - le animazioni già cotte: per ogni clip, 30 pose al secondo, una matrice 3x4 per osso (le dita seguono la mano),
//     in half float. Il gioco le mette in una texture e le legge nel vertex shader (migliaia di tifosi istanziati).
// Le texture dei modelli non servono.
import { MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { readFileSync, mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { homedir } from "os";

const SRC = process.argv[2] ?? join(homedir(), "Downloads/quaternius");
const CH = join(SRC, "chars/Universal Base Characters[Standard]");
const BODY_DIR = join(CH, "Base Characters/Godot - UE");
const HAIR_DIR = join(CH, "Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)");
const ANIM = join(SRC, "anim/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb");
const OUT = join(import.meta.dir, "../public/people");

export const CLIPS = ["Idle_Loop", "Jog_Fwd_Loop", "Dance_Loop", "Jump_Loop", "Punch_Cross", "Punch_Jab", "Hit_Chest", "Death01"];

// clip costruite qui: una clip di base (gambe, respiro) con le braccia puntate a mano. Le direzioni sono nello spazio
// del modello (y su, +z davanti); R = lato destro del personaggio, L = sinistro (segni presi dallo scheletro).
type Aim = (bone: string, child: string, dir: [number, number, number]) => void;
// roll: gira l'osso sul suo asse finché il cartellino (piatto, faccia +z nel bind) guarda nella direzione data
type Roll = (bone: string, child: string, face: [number, number, number]) => void;
type Synth = { name: string; base: string; dur: number; loop: boolean; fn: (u: number, aim: Aim, R: number, roll: Roll) => number };
const TAU = Math.PI * 2;
const SYNTH: Synth[] = [
  {
    // pogo con le braccia al cielo
    name: "Cheer_Up",
    base: "Idle_Loop",
    dur: 0.62,
    loop: true,
    fn: (u, aim, R) => {
      const j = Math.pow(Math.sin(Math.PI * u), 1.4);
      const w = 0.32 + 0.12 * Math.sin(TAU * u);
      aim("upperarm_r", "lowerarm_r", [R * w, 1, 0.08]);
      aim("lowerarm_r", "hand_r", [R * (w - 0.12), 1, 0.25 - 0.15 * j]);
      aim("upperarm_l", "lowerarm_l", [-R * w, 1, 0.08]);
      aim("lowerarm_l", "hand_l", [-R * (w - 0.12), 1, 0.25 - 0.15 * j]);
      return 0.11 * j;
    },
  },
  {
    // pugno che pompa, l'altra mano sul fianco
    name: "Cheer_Fist",
    base: "Idle_Loop",
    dur: 0.56,
    loop: true,
    fn: (u, aim, R) => {
      const p = 0.5 + 0.5 * Math.cos(TAU * u);
      aim("upperarm_r", "lowerarm_r", [R * 0.2, 1, 0.25]);
      aim("lowerarm_r", "hand_r", [R * (0.1 - 0.5 * (1 - p)), 0.3 + 0.7 * p, 0.25 + 0.4 * (1 - p)]);
      aim("upperarm_l", "lowerarm_l", [-R * 0.55, -0.8, -0.1]);
      aim("lowerarm_l", "hand_l", [R * 0.5, -0.35, 0.35]);
      return 0.03 * p;
    },
  },
  {
    // applausi sopra la testa
    name: "Cheer_Clap",
    base: "Idle_Loop",
    dur: 0.44,
    loop: true,
    fn: (u, aim, R) => {
      const c = Math.abs(Math.sin(Math.PI * u));
      aim("upperarm_r", "lowerarm_r", [R * 0.45, 1, 0.3]);
      aim("lowerarm_r", "hand_r", [-R * (0.15 + 0.35 * (1 - c)) * -1, 0.9, 0.35]);
      aim("upperarm_l", "lowerarm_l", [-R * 0.45, 1, 0.3]);
      aim("lowerarm_l", "hand_l", [R * (0.15 + 0.35 * (1 - c)) * -1, 0.9, 0.35]);
      // gli avambracci si chiudono verso il centro: mani che si toccano
      aim("lowerarm_r", "hand_r", [-R * (0.55 * (1 - c) - 0.05), 0.85, 0.3]);
      aim("lowerarm_l", "hand_l", [R * (0.55 * (1 - c) - 0.05), 0.85, 0.3]);
      return 0.02 * c;
    },
  },
  {
    // arbitro: cartellino rosso in alto con la destra, la sinistra indica avanti
    name: "Ref_Card",
    base: "Idle_Loop",
    dur: 2.5,
    loop: true,
    fn: (u, aim, R, roll) => {
      const s = Math.sin(TAU * u * 2);
      // destra tesa in alto col cartellino girato verso chi guarda
      aim("upperarm_r", "lowerarm_r", [R * 0.18, 1, 0.1 + 0.04 * s]);
      aim("lowerarm_r", "hand_r", [R * 0.1, 1, 0.14 + 0.04 * s]);
      aim("hand_r", "middle_01_r", [R * 0.08, 1, 0.12]);
      roll("hand_r", "middle_01_r", [0, 0.1, 1]);
      // sinistra sul fianco: gomito in fuori, mano sull'anca
      aim("upperarm_l", "lowerarm_l", [-R * 0.62, -0.75, -0.2]);
      aim("lowerarm_l", "hand_l", [R * 0.45, -0.55, 0.35]);
      return 0;
    },
  },
  {
    // arbitro: sbatte giù il cartellino
    name: "Ref_Slam",
    base: "Idle_Loop",
    dur: 0.7,
    loop: false,
    fn: (u, aim, R, roll) => {
      const k = u < 0.3 ? u / 0.3 : 1;
      const e = 1 - Math.pow(1 - k, 3);
      const up: [number, number, number] = [R * 0.12, 1, -0.1];
      const dn: [number, number, number] = [R * 0.2, -0.45, 1];
      const d = up.map((x, i) => x + (dn[i] - x) * e) as [number, number, number];
      aim("upperarm_r", "lowerarm_r", d);
      aim("lowerarm_r", "hand_r", [d[0], d[1] - 0.2 * e, d[2]]);
      aim("hand_r", "middle_01_r", [d[0], d[1] - 0.2 * e, d[2]]);
      roll("hand_r", "middle_01_r", [0, 0.6, 1]);
      aim("upperarm_l", "lowerarm_l", [-R * 0.45, -0.85, -0.12]);
      aim("lowerarm_l", "hand_l", [R * 0.55, -0.25, 0.3]);
      return 0;
    },
  },
];


// zone (le stesse costanti stanno in src/people.ts)
const Z = { SKIN: 0, TORSO: 1, SLEEVE: 2, FOREARM: 3, PANTS: 4, SHOE: 5, HAIR: 6, EYE: 7, IRIS: 8, BROW: 9, SCARF: 10, CAP: 11, POMPOM: 12, SOLE: 13, HAND: 14, CARD: 15 };

// ---------- lettura gltf grezza ----------
type G = { json: any; bin: Uint8Array; dir: string };
function load(file: string): G {
  const json = JSON.parse(readFileSync(file, "utf8"));
  const dir = dirname(file);
  const bin = new Uint8Array(readFileSync(join(dir, json.buffers[0].uri)));
  return { json, bin, dir };
}
const COMP: Record<number, [any, number]> = { 5126: [Float32Array, 4], 5121: [Uint8Array, 1], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4] };
const NC: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function acc(g: G, i: number): Float32Array {
  const a = g.json.accessors[i];
  const bv = g.json.bufferViews[a.bufferView];
  const [T, bytes] = COMP[a.componentType];
  const nc = NC[a.type];
  const stride = bv.byteStride || bytes * nc;
  const base = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const dv = new DataView(g.bin.buffer, g.bin.byteOffset);
  const out = new Float32Array(a.count * nc);
  const max = T === Uint8Array ? 255 : T === Uint16Array ? 65535 : 1;
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < nc; c++) {
      const o = base + k * stride + c * bytes;
      let v = T === Float32Array ? dv.getFloat32(o, true) : T === Uint8Array ? dv.getUint8(o) : T === Uint16Array ? dv.getUint16(o, true) : dv.getUint32(o, true);
      if (a.normalized) v /= max;
      out[k * nc + c] = v;
    }
  return out;
}

type Piece = { pos: number[]; nor: number[]; jnt: number[]; wgt: number[]; zone: number[]; vari: number; idx: number[]; keep: number; keepLo: number };

function jointNames(g: G) {
  return g.json.skins[0].joints.map((n: number) => g.json.nodes[n].name as string);
}
function ibms(g: G) {
  const a = acc(g, g.json.skins[0].inverseBindMatrices);
  const names = jointNames(g);
  const m = new Map<string, THREE.Matrix4>();
  names.forEach((n: string, i: number) => m.set(n, new THREE.Matrix4().fromArray(a, i * 16)));
  return m;
}

// primitiva → pezzo nello spazio di bind del corpo, con le ossa del corpo
function extract(g: G, meshName: string, names: string[], xf: THREE.Matrix4 | null): Omit<Piece, "zone" | "vari" | "keep" | "keepLo"> {
  const mesh = g.json.meshes.find((m: any) => m.name === meshName);
  const p = mesh.primitives[0];
  const pos = Array.from(acc(g, p.attributes.POSITION));
  const nor = Array.from(acc(g, p.attributes.NORMAL));
  const jr = acc(g, p.attributes.JOINTS_0);
  const wgt = Array.from(acc(g, p.attributes.WEIGHTS_0));
  const idx = Array.from(acc(g, p.indices));
  const local = jointNames(g);
  const jnt = Array.from(jr, (j) => {
    const k = names.indexOf(local[j]);
    if (k < 0) throw new Error(`osso ${local[j]} non nel corpo`);
    return k;
  });
  if (xf) {
    const nm = new THREE.Matrix3().getNormalMatrix(xf);
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      v.fromArray(pos, i).applyMatrix4(xf).toArray(pos, i);
      v.fromArray(nor, i).applyMatrix3(nm).normalize().toArray(nor, i);
    }
  }
  return { pos, nor, jnt, wgt, idx };
}

function dominant(pc: { jnt: number[]; wgt: number[] }, i: number) {
  let best = 0;
  for (let c = 1; c < 4; c++) if (pc.wgt[i * 4 + c] > pc.wgt[i * 4 + best]) best = c;
  return pc.jnt[i * 4 + best];
}

// ---------- geometrie generate (sciarpa, cuffia) ----------
function fromThree(geo: THREE.BufferGeometry, joint: number, zone: number, vari: number): Piece {
  const g = geo.index ? geo : geo;
  const pos = Array.from(g.attributes.position.array as Float32Array);
  const nor = Array.from(g.attributes.normal.array as Float32Array);
  const n = pos.length / 3;
  const idx = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i);
  return { pos, nor, jnt: Array(n * 4).fill(0).map((_, i) => (i % 4 === 0 ? joint : 0)), wgt: Array(n * 4).fill(0).map((_, i) => (i % 4 === 0 ? 1 : 0)), zone: Array(n).fill(zone), vari, idx, keep: 1, keepLo: 0.5 };
}

// ---------- saldatura, semplificazione ----------
function weld(pc: Piece): Piece {
  const map = new Map<string, number>();
  const out: Piece = { ...pc, pos: [], nor: [], jnt: [], wgt: [], zone: [], idx: [] };
  const remap: number[] = [];
  const n = pc.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const key = `${pc.pos[i * 3].toFixed(5)},${pc.pos[i * 3 + 1].toFixed(5)},${pc.pos[i * 3 + 2].toFixed(5)}`;
    let k = map.get(key);
    if (k === undefined) {
      k = out.pos.length / 3;
      map.set(key, k);
      out.pos.push(pc.pos[i * 3], pc.pos[i * 3 + 1], pc.pos[i * 3 + 2]);
      out.nor.push(pc.nor[i * 3], pc.nor[i * 3 + 1], pc.nor[i * 3 + 2]);
      for (let c = 0; c < 4; c++) {
        out.jnt.push(pc.jnt[i * 4 + c]);
        out.wgt.push(pc.wgt[i * 4 + c]);
      }
      out.zone.push(pc.zone[i]);
    } else {
      // normale media sui vertici doppi (cuciture UV)
      for (let c = 0; c < 3; c++) out.nor[k * 3 + c] += pc.nor[i * 3 + c];
    }
    remap[i] = k;
  }
  for (let i = 0; i < out.nor.length; i += 3) {
    const l = Math.hypot(out.nor[i], out.nor[i + 1], out.nor[i + 2]) || 1;
    out.nor[i] /= l;
    out.nor[i + 1] /= l;
    out.nor[i + 2] /= l;
  }
  out.idx = pc.idx.map((i) => remap[i]);
  return out;
}

function simplify(pc: Piece, ratio: number): Piece {
  if (ratio >= 0.999) return pc;
  const idx = new Uint32Array(pc.idx);
  const target = Math.max(3, Math.floor((idx.length / 3) * ratio) * 3);
  const [ni, err] = MeshoptSimplifier.simplify(idx, new Float32Array(pc.pos), 3, target, 0.08, []);
  if (process.env.DEBUG) console.log("   simplify", idx.length / 3, "->", ni.length / 3, "target", target / 3, "err", err.toFixed(4), "zone0", pc.zone[0], "verts", pc.pos.length / 3);
  // tiene solo i vertici usati
  const used = new Map<number, number>();
  const out: Piece = { ...pc, pos: [], nor: [], jnt: [], wgt: [], zone: [], idx: [] };
  for (const i of ni) {
    let k = used.get(i);
    if (k === undefined) {
      k = used.size;
      used.set(i, k);
      out.pos.push(pc.pos[i * 3], pc.pos[i * 3 + 1], pc.pos[i * 3 + 2]);
      out.nor.push(pc.nor[i * 3], pc.nor[i * 3 + 1], pc.nor[i * 3 + 2]);
      for (let c = 0; c < 4; c++) {
        out.jnt.push(pc.jnt[i * 4 + c]);
        out.wgt.push(pc.wgt[i * 4 + c]);
      }
      out.zone.push(pc.zone[i]);
    }
    out.idx.push(k);
  }
  return out;
}

// ---------- un corpo ----------
function body(file: string, meshes: { name: string; kind: "body" | "eyes" | "brows" }[], hairs: { file: string; vari: number; zone?: number }[]) {
  const g = load(join(BODY_DIR, file));
  const names: string[] = jointNames(g);
  const ib = ibms(g);
  const J = (n: string) => names.indexOf(n);
  const bindPos = (n: string) => new THREE.Vector3().applyMatrix4(ib.get(n)!.clone().invert());
  const pieces: Piece[] = [];
  const waist = bindPos("pelvis").y + 0.06;
  for (const m of meshes) {
    const e = extract(g, m.name, names, null);
    const n = e.pos.length / 3;
    const zone: number[] = [];
    if (m.kind === "body") {
      for (let i = 0; i < n; i++) {
        const nm = names[dominant(e, i)];
        const y = e.pos[i * 3 + 1];
        let z = Z.SKIN;
        if (/^spine|^clavicle/.test(nm)) z = Z.TORSO;
        else if (nm === "pelvis") z = y > waist ? Z.TORSO : Z.PANTS;
        else if (/^upperarm/.test(nm)) z = Z.SLEEVE;
        else if (/^lowerarm/.test(nm)) z = Z.FOREARM;
        else if (/^hand|^index|^middle|^ring|^pinky|^thumb/.test(nm)) z = Z.HAND;
        else if (/^thigh|^calf/.test(nm)) z = Z.PANTS;
        else if (/^foot|^ball/.test(nm)) z = y < 0.025 ? Z.SOLE : Z.SHOE;
        zone.push(z);
      }
    } else if (m.kind === "eyes") {
      // due bulbi: iride dove la superficie guarda avanti
      const cen = [new THREE.Vector3(), new THREE.Vector3()];
      const cnt = [0, 0];
      for (let i = 0; i < n; i++) {
        const s = e.pos[i * 3] < 0 ? 0 : 1;
        cen[s].add(new THREE.Vector3().fromArray(e.pos, i * 3));
        cnt[s]++;
      }
      cen.forEach((c, s) => c.divideScalar(cnt[s] || 1));
      for (let i = 0; i < n; i++) {
        const s = e.pos[i * 3] < 0 ? 0 : 1;
        const d = new THREE.Vector3().fromArray(e.pos, i * 3).sub(cen[s]).normalize();
        zone.push(d.z > 0.9 ? Z.IRIS : Z.EYE);
      }
    } else for (let i = 0; i < n; i++) zone.push(Z.BROW);
    const keep = m.kind === "body" ? 0.5 : 0.6;
    const keepLo = m.kind === "body" ? 0.09 : 0;
    pieces.push({ ...e, zone, vari: 0, keep, keepLo });
  }
  // capelli: stesso osso Head, riportati nel bind del corpo
  const head = ib.get("Head")!;
  for (const h of hairs) {
    const hg = load(join(HAIR_DIR, h.file));
    const hm = hg.json.meshes[0].name;
    const xf = head.clone().invert().multiply(ibms(hg).get("Head")!);
    const e = extract(hg, hm, names, xf);
    pieces.push({ ...e, zone: Array(e.pos.length / 3).fill(h.zone ?? Z.HAIR), vari: h.vari, keep: 0.6, keepLo: 0.16 });
  }
  // misure dal corpo: scatola della testa (sopra la nuca) e del collo
  const all = pieces.find((p) => p.zone.includes(Z.TORSO))!;
  const hc = bindPos("Head");
  const nk = bindPos("neck_01");
  const hb = new THREE.Box3();
  const neck: THREE.Vector3[] = [];
  const nAll = all.pos.length / 3;
  for (let i = 0; i < nAll; i++) {
    const nm = names[dominant(all, i)];
    const v = new THREE.Vector3().fromArray(all.pos, i * 3);
    if (nm === "Head" && v.y > hc.y + 0.04) hb.expandByPoint(v);
    if (nm === "neck_01" && v.y > nk.y + 0.015 && v.y < nk.y + 0.07) neck.push(v);
  }
  const headTop = hb.max.y;
  const hcen = hb.getCenter(new THREE.Vector3());
  const hsz = hb.getSize(new THREE.Vector3());
  const ncen = neck.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(neck.length || 1);
  const nd = neck.map((v) => Math.hypot(v.x - ncen.x, v.z - ncen.z)).sort((x, y) => x - y);
  const neckR = nd[Math.floor(nd.length * 0.6)] ?? 0.06;
  // girocollo: la maglia copre le spalle, scopre solo il collo
  for (let i = 0; i < nAll; i++) {
    if (all.zone[i] !== Z.TORSO) continue;
    const x = all.pos[i * 3];
    const y = all.pos[i * 3 + 1];
    const z = all.pos[i * 3 + 2];
    if (y > nk.y - 0.015 && Math.hypot(x - ncen.x, z - ncen.z) < neckR + 0.012) all.zone[i] = Z.SKIN;
  }
  if (process.env.DEBUG) console.log("misure", { hcen: hcen.toArray().map((x) => +x.toFixed(3)), hsz: hsz.toArray().map((x) => +x.toFixed(3)), ncen: ncen.toArray().map((x) => +x.toFixed(3)), neckR });
  // sciarpa (vari 9): anello stretto al collo + due code davanti, segue il petto
  const sp3 = J("spine_03");
  const ringR = neckR + 0.022;
  const ring = new THREE.TorusGeometry(ringR, 0.026, 6, 20).rotateX(Math.PI / 2).scale(1, 1.3, 1.08);
  ring.translate(ncen.x, nk.y + 0.005, ncen.z + 0.004);
  pieces.push(fromThree(ring, sp3, Z.SCARF, 9));
  const front = ncen.z + ringR * 1.08 + 0.02;
  const tailL = new THREE.BoxGeometry(0.06, 0.24, 0.016, 1, 4, 1).rotateZ(0.08).rotateX(-0.12);
  tailL.translate(ncen.x - 0.045, nk.y - 0.12, front + 0.01);
  const tailR = new THREE.BoxGeometry(0.06, 0.2, 0.016, 1, 4, 1).rotateZ(-0.06).rotateX(-0.12);
  tailR.translate(ncen.x + 0.035, nk.y - 0.1, front);
  pieces.push(fromThree(tailL, sp3, Z.SCARF, 9));
  pieces.push(fromThree(tailR, sp3, Z.SCARF, 9));
  // cuffia (vari 7) col risvolto e il pompon: copre la metà alta della testa
  const rx = hsz.x / 2 + 0.014;
  const rz = hsz.z / 2 + 0.016;
  const capY = headTop - hsz.y * 0.5;
  const dome = headTop + 0.03 - capY;
  const cap = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(rx, dome, rz).translate(hcen.x, capY, hcen.z - 0.006);
  const capRim = new THREE.CylinderGeometry(1.06, 1.07, 0.05, 20, 1, true).scale(rx, 1, rz).translate(hcen.x, capY + 0.012, hcen.z - 0.006);
  const pom = new THREE.IcosahedronGeometry(0.038, 1).translate(hcen.x, headTop + 0.05, hcen.z - 0.012);
  const hd = J("Head");
  pieces.push(fromThree(cap, hd, Z.CAP, 7));
  pieces.push(fromThree(capRim, hd, Z.CAP, 7));
  pieces.push(fromThree(pom, hd, Z.POMPOM, 7));
  // cartellino rosso dell'arbitro (vari 8), oltre la punta delle dita della destra
  const hr = bindPos("hand_r");
  const dir = Math.sign(hr.x - bindPos("lowerarm_r").x);
  // piatto, faccia +z: le pose dell'arbitro girano la mano perché guardi la camera
  for (const [sy, sz] of [[0.075, 0.012]]) {
    const card = new THREE.BoxGeometry(0.11, sy, sz).translate(hr.x + dir * 0.2, hr.y + 0.01, hr.z + 0.02);
    pieces.push({ ...fromThree(card, J("hand_r"), Z.CARD, 8), keepLo: 1 });
  }

  const welded = pieces.map((p) => (p.zone.length && p.keep < 1 ? weld(p) : p));
  const lod = (lo: boolean) => welded.filter((p) => !lo || p.keepLo > 0 || p.vari > 0).map((p) => simplify(p, lo ? (p.keepLo || 0.5) : p.keep));
  return { g, names, ib, hi: lod(false), lo: lod(true), height: headTop };
}

// ---------- ossa: le dita seguono la mano ----------
const FINGER = /^(index|middle|ring|pinky|thumb)_/;

// ---------- animazioni ----------
function loadGlb(file: string): G {
  const b = readFileSync(file);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + jl)));
  const bl = dv.getUint32(20 + jl, true);
  return { json, bin: new Uint8Array(b.buffer, b.byteOffset + 28 + jl, bl), dir: dirname(file) };
}
function clips(): THREE.AnimationClip[] {
  const g = loadGlb(ANIM);
  const out: THREE.AnimationClip[] = [];
  for (const name of CLIPS) {
    const a = g.json.animations.find((x: any) => x.name === name);
    if (!a) throw new Error(`clip ${name} mancante`);
    const tracks: THREE.KeyframeTrack[] = [];
    for (const c of a.channels) {
      const node = g.json.nodes[c.target.node].name as string;
      if (FINGER.test(node) && !/_01_/.test(node)) continue;
      const sm = a.samplers[c.sampler];
      const times = acc(g, sm.input);
      const vals = acc(g, sm.output);
      if (c.target.path === "rotation") tracks.push(new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, Array.from(times), Array.from(vals)));
      else if (c.target.path === "translation" && node === "pelvis") tracks.push(new THREE.VectorKeyframeTrack(`${node}.position`, Array.from(times), Array.from(vals)));
    }
    out.push(new THREE.AnimationClip(name, -1, tracks));
  }
  return out;
}

const FPS = 30;
const HEIGHT = 1.25; // altezza in gioco (la testa dei vecchi omini arrivava lì)

function bake(b: ReturnType<typeof body>, cl: THREE.AnimationClip[]) {
  const g = b.g;
  // scheletro three dai nodi del corpo
  const objs = new Map<number, THREE.Object3D>();
  g.json.nodes.forEach((n: any, i: number) => {
    if (n.mesh !== undefined) return;
    const o = b.names.includes(n.name) ? new THREE.Bone() : new THREE.Object3D();
    o.name = n.name;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    objs.set(i, o);
  });
  const root = new THREE.Group();
  g.json.nodes.forEach((n: any, i: number) => {
    for (const c of n.children ?? []) if (objs.has(c) && objs.has(i)) objs.get(i)!.add(objs.get(c)!);
  });
  for (const i of g.json.scenes[0].nodes) if (objs.has(i)) root.add(objs.get(i)!);
  const byName = new Map<string, THREE.Object3D>();
  root.traverse((o) => byName.set(o.name, o));
  const rest = [...byName.values()].map((o) => [o, o.position.clone(), o.quaternion.clone()] as const);
  const keep = b.names.filter((n) => !FINGER.test(n));
  const s = HEIGHT / b.height;
  const norm = new THREE.Matrix4().makeRotationY(Math.PI).multiply(new THREE.Matrix4().makeScale(s, s, s));
  const mixer = new THREE.AnimationMixer(root);
  const rows: number[] = [];
  const meta: { name: string; dur: number; n: number; row: number; loop: boolean }[] = [];
  const m = new THREE.Matrix4();
  const lift = new THREE.Matrix4();
  const R = Math.sign(byName.get("hand_r")!.getWorldPosition(new THREE.Vector3()).x || -1);
  const qa = new THREE.Quaternion();
  const qp = new THREE.Quaternion();
  const va = new THREE.Vector3();
  const vb = new THREE.Vector3();
  const aim: Aim = (bone, child, dir) => {
    const o = byName.get(bone)!;
    const c = byName.get(child)!;
    o.getWorldPosition(va);
    c.getWorldPosition(vb);
    const cur = vb.sub(va).normalize();
    const want = new THREE.Vector3(...dir).normalize();
    const rot = new THREE.Quaternion().setFromUnitVectors(cur, want);
    o.getWorldQuaternion(qa);
    qa.premultiply(rot);
    o.parent!.getWorldQuaternion(qp);
    o.quaternion.copy(qp.invert().multiply(qa));
    o.updateMatrixWorld(true);
  };
  // normale del cartellino nello spazio locale di ogni osso (nel bind guarda +z)
  const bindQ = new Map<string, THREE.Quaternion>();
  for (const [name, ibm] of b.ib) {
    const q = new THREE.Quaternion();
    ibm.clone().invert().decompose(new THREE.Vector3(), q, new THREE.Vector3());
    bindQ.set(name, q);
  }
  const roll: Roll = (bone, child, face) => {
    const o = byName.get(bone)!;
    o.getWorldPosition(va);
    byName.get(child)!.getWorldPosition(vb);
    const axis = vb.sub(va).normalize();
    o.getWorldQuaternion(qa);
    const localN = new THREE.Vector3(0, 0, 1).applyQuaternion(bindQ.get(bone)!.clone().invert());
    const cur = localN.applyQuaternion(qa).projectOnPlane(axis).normalize();
    const want = new THREE.Vector3(...face).projectOnPlane(axis).normalize();
    const ang = Math.atan2(new THREE.Vector3().crossVectors(cur, want).dot(axis), cur.dot(want));
    qa.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, ang));
    o.parent!.getWorldQuaternion(qp);
    o.quaternion.copy(qp.invert().multiply(qa));
    o.updateMatrixWorld(true);
  };
  const specs = [
    ...cl.map((c) => ({ name: c.name, base: c.name, dur: c.duration, loop: /_Loop$/.test(c.name), fn: null as Synth["fn"] | null })),
    ...SYNTH,
  ];
  for (const sp of specs) {
    const c = cl.find((x) => x.name === sp.base)!;
    for (const [o, p, q] of rest) {
      o.position.copy(p);
      o.quaternion.copy(q);
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    const act = mixer.clipAction(c);
    const baseLoop = /_Loop$/.test(c.name);
    act.setLoop(baseLoop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = true;
    act.play();
    const n = Math.max(1, Math.round(sp.dur * FPS));
    meta.push({ name: sp.name, dur: sp.dur, n, row: rows.length / (keep.length * 12), loop: sp.loop });
    for (let f = 0; f <= n; f++) {
      const t = (f / n) * sp.dur;
      mixer.setTime(sp.fn ? t % c.duration : sp.loop && f === n ? c.duration - 1e-4 : t);
      root.updateMatrixWorld(true);
      const y = sp.fn ? sp.fn(sp.loop && f === n ? 0 : f / n, aim, R, roll) : 0;
      lift.makeTranslation(0, y, 0).multiply(norm);
      for (const name of keep) {
        m.multiplyMatrices(byName.get(name)!.matrixWorld, b.ib.get(name)!).premultiply(lift);
        const e = m.elements; // colonna per colonna: righe 0..2 della 3x4
        for (let r = 0; r < 3; r++) rows.push(e[r], e[r + 4], e[r + 8], e[r + 12]);
      }
    }
  }
  return { rows, meta, keep };
}

// ---------- scrittura ----------
const chunks: Uint8Array[] = [];
let off = 0;
function put(a: ArrayBufferView) {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const at = off;
  chunks.push(u);
  off += u.byteLength;
  const pad = (4 - (off % 4)) % 4;
  if (pad) {
    chunks.push(new Uint8Array(pad));
    off += pad;
  }
  return at;
}

function packLod(parts: Piece[], jmap: number[]) {
  const pos: number[] = [];
  const nor: number[] = [];
  const jnt: number[] = [];
  const wgt: number[] = [];
  const zone: number[] = [];
  const vari: number[] = [];
  const idx: number[] = [];
  for (const p of parts) {
    const o = pos.length / 3;
    pos.push(...p.pos);
    for (const v of p.nor) nor.push(Math.round(Math.max(-1, Math.min(1, v)) * 127));
    for (let i = 0; i < p.wgt.length; i += 4) {
      // dita → mano; pesi in byte che sommano 255
      const js = [0, 1, 2, 3].map((c) => jmap[p.jnt[i + c]]);
      const w = [0, 1, 2, 3].map((c) => p.wgt[i + c]);
      const sum = w[0] + w[1] + w[2] + w[3] || 1;
      const q = w.map((x) => Math.round((x / sum) * 255));
      const big = q.indexOf(Math.max(...q));
      q[big] += 255 - (q[0] + q[1] + q[2] + q[3]);
      jnt.push(...js);
      wgt.push(...q);
    }
    zone.push(...p.zone);
    for (let i = 0; i < p.pos.length / 3; i++) vari.push(p.vari);
    for (const i of p.idx) idx.push(i + o);
  }
  const n = pos.length / 3;
  if (n >= 65536) throw new Error("troppi vertici");
  return {
    n,
    tris: idx.length / 3,
    pos: put(new Float32Array(pos)),
    nor: put(new Int8Array(nor)),
    jnt: put(new Uint8Array(jnt)),
    wgt: put(new Uint8Array(wgt)),
    zone: put(new Uint8Array(zone)),
    vari: put(new Uint8Array(vari)),
    idx: put(new Uint16Array(idx)),
  };
}

await MeshoptSimplifier.ready;
mkdirSync(OUT, { recursive: true });
const cl = clips();
const BODIES = [
  body(
    "Superhero_Male_FullBody.gltf",
    [
      { name: "Sphere.005_Retopology.004", kind: "body" },
      { name: "Face.001", kind: "eyes" },
      { name: "Face", kind: "brows" },
    ],
    [
      { file: "Hair_Buzzed.gltf", vari: 1 },
      { file: "Hair_SimpleParted.gltf", vari: 2 },
      { file: "Hair_Long.gltf", vari: 3 },
      { file: "Hair_Beard.gltf", vari: 4 },
    ],
  ),
  body(
    "Superhero_Female_FullBody.gltf",
    [
      { name: "Superhero_Female", kind: "body" },
      { name: "Eyes", kind: "eyes" },
      { name: "Eyebrows", kind: "brows" },
    ],
    [
      { file: "Hair_Long.gltf", vari: 3 },
      { file: "Hair_Buns.gltf", vari: 5 },
      { file: "Hair_BuzzedFemale.gltf", vari: 6 },
    ],
  ),
];
const out: any = { fps: FPS, height: HEIGHT, clips: [] as any[], bodies: [] as any[] };
for (const [k, b] of BODIES.entries()) {
  const bk = bake(b, cl);
  const jmap = b.names.map((n) => bk.keep.indexOf(FINGER.test(n) ? (n.endsWith("_l") ? "hand_l" : "hand_r") : n));
  const half = new Uint16Array(bk.rows.length);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(bk.rows[i]);
  const bones = { count: bk.keep.length, rows: bk.rows.length / (bk.keep.length * 12), at: put(half), names: bk.keep };
  const hi = packLod(b.hi, jmap);
  const lo = packLod(b.lo, jmap);
  out.bodies.push({ name: ["male", "female"][k], hi, lo, bones });
  out.clips = bk.meta;
  console.log(`  ${["uomo", "donna"][k]}: hi ${hi.tris} triangoli / ${hi.n} vertici, lo ${lo.tris} / ${lo.n}, ${bones.count} ossa × ${bones.rows} pose`);
}
const bin = new Uint8Array(off);
let o2 = 0;
for (const c of chunks) {
  bin.set(c, o2);
  o2 += c.byteLength;
}
writeFileSync(join(OUT, "people.bin"), bin);
writeFileSync(join(OUT, "people.json"), JSON.stringify(out));
console.log(`  people.bin ${(bin.byteLength / 1024).toFixed(0)} KB; clip: ${out.clips.map((c: any) => `${c.name} ${c.dur.toFixed(2)}s`).join(", ")}`);
