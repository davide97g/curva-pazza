import * as THREE from "three";

// Persona fatta in codice, con uno scheletro rigido: ogni pezzo appartiene a un osso (bacino, busto, testa,
// coscia, stinco, braccio, avambraccio). Lo usano gli ultras (geometria unica, animata nello shader) e l'arbitro
// (gerarchia di gruppi, animata in JS). Guarda verso -z, piedi a y = 0, alto circa 1,3.

export const B = { ROOT: 0, CHEST: 1, HEAD: 2, THIGH_L: 3, SHIN_L: 4, THIGH_R: 5, SHIN_R: 6, UARM_L: 7, FARM_L: 8, UARM_R: 9, FARM_R: 10 } as const;
export const PARENT = [-1, 0, 1, 0, 3, 0, 5, 1, 7, 1, 9];
export const PIVOT: [number, number, number][] = [
  [0, 0.62, 0], // bacino
  [0, 0.7, 0], // busto
  [0, 1.06, 0], // testa (collo)
  [-0.088, 0.6, 0], // anca sx
  [-0.088, 0.34, 0], // ginocchio sx
  [0.088, 0.6, 0],
  [0.088, 0.34, 0],
  [-0.19, 0.955, 0], // spalla sx
  [-0.205, 0.74, 0], // gomito sx
  [0.19, 0.955, 0],
  [0.205, 0.74, 0],
];

export const R = {
  SKIN: 0,
  TORSO: 1,
  TRIM: 2,
  PANTS: 3,
  SHOE: 4,
  SOLE: 5,
  HAIR: 6,
  EYE_W: 7,
  EYE_D: 8,
  SCARF: 9,
  SLEEVE_U: 10,
  SLEEVE_L: 11,
  CAP_A: 12,
  CAP_B: 13,
  MOUTH: 14,
  BROW: 15,
  POMPOM: 16,
  SOCK: 17,
  CARD: 18,
  METAL: 19,
} as const;

export type Part = { geo: THREE.BufferGeometry; bone: number; role: number; vari: number };

type Q = { s: number }; // qualità: moltiplica i segmenti

function lathe(pts: [number, number][], seg: number) {
  return new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );
}
const seg = (q: Q, n: number) => Math.max(4, Math.round(n * q.s));

// capsula da a a b (punti nello spazio), raggio r0 in a e r1 in b
function limb(q: Q, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg(q, 10), 1, true);
  const cap0 = new THREE.SphereGeometry(r0, seg(q, 10), seg(q, 6));
  cap0.translate(0, -len / 2, 0);
  const cap1 = new THREE.SphereGeometry(r1, seg(q, 10), seg(q, 6));
  cap1.translate(0, len / 2, 0);
  const out = merge([g, cap0, cap1]);
  const dir = new THREE.Vector3().subVectors(b, a).normalize();
  out.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
  out.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return out;
}

export function merge(gs: THREE.BufferGeometry[]) {
  // tutte indicizzate, stessi attributi (position, normal)
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g0 of gs) {
    const g = g0.index ? g0 : g0.toNonIndexed();
    const p = g.attributes.position;
    const n = g.attributes.normal ?? (g.computeVertexNormals(), g.attributes.normal);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(i + base);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function humanParts(quality: number, kind: "fan" | "ref"): Part[] {
  const q: Q = { s: quality };
  const P: Part[] = [];
  const add = (geo: THREE.BufferGeometry, bone: number, role: number, vari = 0) => P.push({ geo, bone, role, vari });
  const ref = kind === "ref";
  const lite = quality < 0.5; // da lontano: niente dettagli del viso, pollici, bordi
  const addD = (geo: THREE.BufferGeometry, bone: number, role: number, vari = 0) => {
    if (!lite) add(geo, bone, role, vari);
  };

  // ---- bacino (pantaloni / pantaloncini) ----
  add(lathe([[0.001, 0.52], [0.1, 0.53], [0.135, 0.58], [0.14, 0.64], [0.128, 0.7]], seg(q, 14)).scale(1.08, 1, 0.78), B.ROOT, R.PANTS);
  // cintura o elastico
  addD(new THREE.TorusGeometry(0.129, 0.012, seg(q, 4), seg(q, 16)).rotateX(Math.PI / 2).scale(1.08, 1, 0.78).translate(0, 0.695, 0), B.ROOT, ref ? R.PANTS : R.SOLE);

  // ---- busto: vita, petto, spalle tonde verso il collo ----
  add(
    lathe(
      [
        [0.122, 0.66],
        [0.118, 0.72],
        [0.132, 0.8],
        [0.15, 0.88],
        [0.158, 0.93],
        [0.15, 0.975],
        [0.115, 1.005],
        [0.06, 1.025],
        [0.001, 1.03],
      ],
      seg(q, 16),
    ).scale(1.16, 1, 0.74),
    B.CHEST,
    R.TORSO,
  );
  // bordo maglia in basso e colletto
  addD(new THREE.TorusGeometry(0.123, 0.011, seg(q, 4), seg(q, 16)).rotateX(Math.PI / 2).scale(1.16, 1, 0.74).translate(0, 0.665, 0), B.CHEST, R.TRIM);
  addD(new THREE.TorusGeometry(0.052, 0.014, seg(q, 4), seg(q, 14)).rotateX(Math.PI / 2).translate(0, 1.03, 0.004), B.CHEST, R.TRIM);
  // collo
  add(new THREE.CylinderGeometry(0.04, 0.046, 0.1, seg(q, 10)).translate(0, 1.07, 0.006), B.HEAD, R.SKIN);

  // ---- testa ----
  const HY = 1.175;
  add(new THREE.SphereGeometry(0.104, seg(q, 18), seg(q, 14)).scale(0.93, 1.06, 1).translate(0, HY, 0), B.HEAD, R.SKIN);
  // mascella e mento
  addD(new THREE.SphereGeometry(0.078, seg(q, 14), seg(q, 10)).scale(1, 0.78, 0.95).translate(0, HY - 0.052, -0.022), B.HEAD, R.SKIN);
  // naso, orecchie
  addD(new THREE.SphereGeometry(0.017, seg(q, 8), seg(q, 6)).scale(0.9, 1.25, 1.3).translate(0, HY - 0.008, -0.103), B.HEAD, R.SKIN);
  for (const s of [-1, 1]) {
    addD(new THREE.SphereGeometry(0.024, seg(q, 8), seg(q, 6)).scale(0.45, 1, 0.75).translate(s * 0.097, HY, 0.004), B.HEAD, R.SKIN);
    // occhi: bianco, pupilla, sopracciglio arrabbiato
    add(new THREE.SphereGeometry(0.019, seg(q, 10), seg(q, 8)).scale(1.15, 0.85, 0.5).translate(s * 0.036, HY + 0.018, -0.089), B.HEAD, R.EYE_W);
    addD(new THREE.SphereGeometry(0.0105, seg(q, 8), seg(q, 6)).scale(1, 1, 0.5).translate(s * 0.035, HY + 0.017, -0.097), B.HEAD, R.EYE_D);
    const brow = new THREE.BoxGeometry(0.042, 0.011, 0.012).rotateZ(s * (ref ? 0.45 : 0.28)).translate(s * 0.037, HY + 0.046, -0.094);
    addD(brow, B.HEAD, R.BROW);
  }
  // bocca aperta: urlano
  addD(new THREE.SphereGeometry(0.024, seg(q, 10), seg(q, 8)).scale(1.15, ref ? 0.35 : 0.8, 0.45).translate(0, HY - 0.052, -0.088), B.HEAD, R.MOUTH);

  if (ref) {
    // pelato con corona di capelli, baffoni, fischietto al collo
    add(new THREE.SphereGeometry(0.107, seg(q, 18), seg(q, 8), Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.3, Math.PI * 0.24).scale(0.94, 1.06, 1.01).translate(0, HY, 0.004), B.HEAD, R.HAIR);
    for (const s of [-1, 1]) {
      const m = limb(q, V(s * 0.006, HY - 0.03, -0.098), V(s * 0.05, HY - 0.05, -0.085), 0.013, 0.008);
      add(m, B.HEAD, R.HAIR);
    }
    add(new THREE.TorusGeometry(0.075, 0.004, 4, seg(q, 16), Math.PI).rotateX(-Math.PI / 2 + 0.25).rotateZ(Math.PI).translate(0, 1.0, -0.06), B.CHEST, R.SOLE);
    add(new THREE.CapsuleGeometry(0.016, 0.03, 4, 8).rotateX(Math.PI / 2).translate(0, 0.93, -0.115), B.CHEST, R.METAL);
    // stemma sul petto
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.01, seg(q, 10)).rotateX(Math.PI / 2).translate(-0.07, 0.9, -0.113), B.CHEST, R.CARD);
  } else {
    // ---- capelli e cappelli (varianti 1..5) ----
    // calotta inclinata all'indietro: copre testa e nuca, lascia libera la fronte
    const hairCap = (r: number, th: number) => new THREE.SphereGeometry(r, seg(q, 18), seg(q, 10), 0, Math.PI * 2, 0, th).rotateX(0.62).scale(0.95, 1.06, 1.02).translate(0, HY + 0.006, 0.01);
    add(hairCap(0.109, Math.PI * 0.52), B.HEAD, R.HAIR, 1); // corti
    add(hairCap(0.106, Math.PI * 0.44), B.HEAD, R.HAIR, 2); // rasati
    add(new THREE.SphereGeometry(0.113, seg(q, 18), seg(q, 10), 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(0.28).scale(0.97, 1.12, 1.02).translate(0, HY + 0.022, 0.006), B.HEAD, R.CAP_B, 3); // cuffia
    add(new THREE.TorusGeometry(0.107, 0.019, seg(q, 6), seg(q, 18)).rotateX(Math.PI / 2 + 0.28).scale(0.97, 1, 1.02).translate(0, HY + 0.03, 0.006), B.HEAD, R.CAP_B, 3);
    add(new THREE.SphereGeometry(0.032, seg(q, 10), seg(q, 8)).translate(0, HY + 0.135, 0.004), B.HEAD, R.POMPOM, 3);
    add(new THREE.SphereGeometry(0.111, seg(q, 18), seg(q, 10), 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(0.2).scale(0.96, 0.92, 1.02).translate(0, HY + 0.03, 0.006), B.HEAD, R.CAP_A, 4); // cappellino al contrario
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.008, seg(q, 14), 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.1).translate(0, HY + 0.035, 0.085), B.HEAD, R.CAP_A, 4);
    add(hairCap(0.111, Math.PI * 0.56), B.HEAD, R.HAIR, 5); // lunghi con coda
    add(limb(q, V(0, HY + 0.03, 0.1), V(0, HY - 0.12, 0.15), 0.035, 0.022), B.HEAD, R.HAIR, 5);

    // ---- sciarpa a righe: giro al collo e due frange davanti ----
    add(new THREE.TorusGeometry(0.075, 0.03, seg(q, 6), seg(q, 16)).rotateX(Math.PI / 2).scale(1.08, 1, 1).translate(0, 1.02, 0.004), B.CHEST, R.SCARF);
    for (const s of [-1, 1]) {
      const tail = new THREE.BoxGeometry(0.055, 0.2, 0.016, 1, seg(q, 4), 1).translate(0, -0.1, 0).rotateX(0.12).rotateZ(s * 0.05).translate(s * 0.042, 1.0, -0.085 - (s > 0 ? 0.004 : 0));
      add(tail, B.CHEST, R.SCARF);
    }
  }

  // ---- braccia: manica, avambraccio, mano ----
  for (const s of [-1, 1]) {
    const sh = V(s * 0.19, 0.955, 0);
    const el = V(s * 0.205, 0.74, 0.005);
    const wr = V(s * 0.205, 0.555, -0.005);
    // spalla tonda
    addD(new THREE.SphereGeometry(0.056, seg(q, 10), seg(q, 8)).translate(s * 0.182, 0.948, 0), s < 0 ? B.UARM_L : B.UARM_R, R.SLEEVE_U);
    add(limb(q, sh, el, 0.05, 0.041), s < 0 ? B.UARM_L : B.UARM_R, R.SLEEVE_U);
    add(limb(q, el, wr, 0.039, 0.031), s < 0 ? B.FARM_L : B.FARM_R, R.SLEEVE_L);
    // mano: palmo e pollice
    add(new THREE.SphereGeometry(0.036, seg(q, 10), seg(q, 8)).scale(0.8, 1.15, 0.95).translate(s * 0.205, 0.515, -0.006), s < 0 ? B.FARM_L : B.FARM_R, R.SKIN);
    addD(limb(q, V(s * 0.195, 0.535, -0.025), V(s * 0.2, 0.5, -0.038), 0.012, 0.01), s < 0 ? B.FARM_L : B.FARM_R, R.SKIN);
  }

  // ---- gambe ----
  for (const s of [-1, 1]) {
    const hip = V(s * 0.088, 0.6, 0);
    const kn = V(s * 0.09, 0.34, -0.005);
    const an = V(s * 0.09, 0.085, 0.005);
    const th = s < 0 ? B.THIGH_L : B.THIGH_R;
    const sn = s < 0 ? B.SHIN_L : B.SHIN_R;
    if (ref) {
      // pantaloncini neri, gamba nuda, calzettoni con la riga
      add(limb(q, hip, V(s * 0.09, 0.47, -0.002), 0.07, 0.066), th, R.PANTS);
      add(limb(q, V(s * 0.09, 0.47, 0), kn, 0.058, 0.047), th, R.SKIN);
      add(limb(q, kn, V(s * 0.09, 0.3, 0), 0.046, 0.044), sn, R.SKIN);
      add(limb(q, V(s * 0.09, 0.3, 0), an, 0.047, 0.036), sn, R.SOCK);
      add(new THREE.TorusGeometry(0.046, 0.008, 4, seg(q, 12)).rotateX(Math.PI / 2).translate(s * 0.09, 0.285, 0), sn, R.TRIM);
    } else {
      add(limb(q, hip, kn, 0.066, 0.05), th, R.PANTS);
      add(limb(q, kn, an, 0.05, 0.04), sn, R.PANTS);
    }
    // scarpa: tomaia tonda e suola
    add(new THREE.SphereGeometry(0.052, seg(q, 12), seg(q, 8)).scale(0.85, 0.66, 1.75).translate(s * 0.09, 0.045, -0.04), sn, R.SHOE);
    addD(new THREE.BoxGeometry(0.084, 0.02, 0.18).translate(s * 0.09, 0.012, -0.04), sn, R.SOLE);
  }

  // il busto della maglia copre le spalle: le maniche dell'arbitro corte
  return P;
}
