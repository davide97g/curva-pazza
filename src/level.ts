import { expr } from "./mathgen";
// Logica pura della corsa, senza grafica: gira anche in `bun run sim`.
// Asse: x di lato (±HALF), d = distanza lungo la pista (cresce andando avanti). Nel mondo 3D z = -d.

export const HALF = 4.5; // mezza larghezza della pista
export const SPACING = 0.46; // distanza tra due ultras nella folla
export const SPEED = 8; // m/s
export const MAX = 999;
export const STEP_D = 1.15; // gradoni: profondità
export const STEP_H = 0.55; // gradoni: alzata
export const STEPS = 30;
export const STAIR_HALF = 7;

export type Op = "+" | "-" | "x" | "/";
export type GateOpt = { op: Op; v: number; expr?: string }; // expr: il conto mostrato sulla porta (vale v)
export type Gate = { d: number; opts: [GateOpt, GateOpt]; used: number }; // used: -1 no, 0 sinistra, 1 destra
export type ObsKind = "spin" | "slide" | "ball";
export type Obstacle = {
  kind: ObsKind;
  d: number;
  x: number; // spin: perno, slide: ampiezza, ball: corsia
  len: number; // spin: braccio, slide: larghezza transenna, ball: raggio
  w: number; // velocità angolare / pulsazione / velocità palla
  phase: number;
  // stato
  ang: number;
  bx: number;
  bd: number;
  live: boolean;
  gone: boolean;
  cap: number; // quanti ne può buttare giù al massimo (fissato quando la folla arriva)
  killed: number;
};
export type Enemy = {
  d: number;
  n: number;
  start: number;
  team: number;
  x: Float32Array;
  dd: Float32Array;
  ph: Float32Array;
  look: Uint8Array;
  beaten: boolean;
};
export type Boss = { d: number; hp: number; max: number; slamT: number; dead: boolean; hitAcc: number; anger: number };
export type LevelDef = {
  num: number;
  gates: Gate[];
  obstacles: Obstacle[];
  enemies: Enemy[];
  boss: Boss | null;
  finish: number;
  enemyTeam: number;
  expected: number;
};

export type Ev =
  | { t: "gate"; gate: Gate; side: number; op: Op; v: number; before: number; after: number; x: number; d: number }
  | { t: "spawn"; i: number }
  | { t: "die"; x: number; d: number; vx: number; vd: number; vy: number; team: number; look: number; why: "obs" | "gate" | "fight" | "boss" }
  | { t: "clash"; x: number; d: number }
  | { t: "fight"; e: Enemy }
  | { t: "beaten"; e: Enemy; left: number }
  | { t: "boss" }
  | { t: "bossHit"; hp: number }
  | { t: "slam"; killed: number }
  | { t: "bossDead" }
  | { t: "stairs" }
  | { t: "seat"; step: number }
  | { t: "won"; step: number; mult: number; n: number; score: number }
  | { t: "lost"; why: string };

// ---------- caso con seme ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- posti nella folla: reticolo esagonale dentro la pista, ordinato per distanza dal centro ----------
// Con pochi ultras è un cerchio; quando la pista non basta più in larghezza la folla si allunga.
export const SX = new Float32Array(MAX);
export const SD = new Float32Array(MAX);
export const EXT_X = new Float32Array(MAX + 1); // mezza larghezza dei primi n posti
export const FRONT = new Float32Array(MAX + 1); // quanto sporgono in avanti i primi n posti
{
  const lim = HALF - 0.3;
  const row = SPACING * 0.866;
  const pts: [number, number][] = [];
  for (let r = -90; r <= 90; r++) {
    const off = r & 1 ? SPACING / 2 : 0;
    for (let c = -14; c <= 14; c++) {
      const x = c * SPACING + off;
      if (Math.abs(x) <= lim) pts.push([x, r * row]);
    }
  }
  // un filo di peso sul davanti: la folla cresce un po' più all'indietro che in avanti
  pts.sort((a, b) => a[0] * a[0] + a[1] * a[1] * (a[1] > 0 ? 1.15 : 1) - (b[0] * b[0] + b[1] * b[1] * (b[1] > 0 ? 1.15 : 1)));
  let ex = 0;
  let fr = 0;
  for (let i = 0; i < MAX; i++) {
    SX[i] = pts[i][0];
    SD[i] = pts[i][1];
    ex = Math.max(ex, Math.abs(SX[i]));
    fr = Math.max(fr, SD[i]);
    EXT_X[i + 1] = ex;
    FRONT[i + 1] = fr;
  }
}

export function applyOp(n: number, o: GateOpt) {
  if (o.op === "+") return Math.max(0, Math.min(MAX, n + o.v));
  if (o.op === "-") return Math.max(0, n - o.v);
  if (o.op === "x") return Math.min(MAX, n * o.v);
  return Math.floor(n / o.v);
}
export const sym = (o: GateOpt) => (o.op === "+" ? "+" : o.op === "-" ? "−" : o.op === "x" ? "×" : "÷");
// sulla porta: il conto, tra parentesi se è un'operazione
export const opLabel = (o: GateOpt) => sym(o) + (!o.expr || /^\d+$/.test(o.expr) ? String(o.v) : `(${o.expr})`);
// dopo il passaggio: il risultato
export const opResult = (o: GateOpt) => (o.op === "+" && o.v < 0 ? "−" + -o.v : sym(o) + o.v);
export const isGood = (o: GateOpt) => (o.op === "+" && o.v > 0) || o.op === "x";
export const stepCap = (i: number) => 4 + i;
export const stepMult = (i: number) => Math.round((1 + i * 0.25) * 100) / 100;
export const stairY = (d: number, start: number) => {
  if (d < start) return 0;
  const i = Math.min(STEPS, Math.floor((d - start) / STEP_D) + 1);
  return i * STEP_H;
};

function nice(v: number) {
  if (v < 10) return Math.max(1, Math.round(v));
  if (v < 40) return Math.round(v / 5) * 5;
  if (v < 200) return Math.round(v / 10) * 10;
  return Math.round(v / 50) * 50;
}

// ---------- generazione del livello ----------
export function makeLevel(num: number, team: number, teams: number): LevelDef {
  const r = rng(num * 7919 + 1301);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
  const ri = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const hard = Math.min(1, (num - 1) / 10);
  let e = 1; // ultras attesi giocando bene
  let d = 20;
  const gates: Gate[] = [];
  const obstacles: Obstacle[] = [];
  const enemies: Enemy[] = [];
  const blocks = Math.min(7 + num, 15);
  let last = "";

  const goodOpt = (e: number): GateOpt => {
    const opts: GateOpt[] = [{ op: "+", v: nice(e * (0.4 + r() * 0.7) + 3 + r() * 6) }];
    if (e < 300) opts.push({ op: "x", v: 2 });
    if (e < 90) opts.push({ op: "x", v: 3 });
    if (e < 30) opts.push({ op: "x", v: 3 }, { op: "x", v: 2 });
    if (e < 20 && r() < 0.4) opts.push({ op: "x", v: 4 });
    return pick(opts);
  };
  const badOpt = (e: number): GateOpt => {
    const opts: GateOpt[] = [{ op: "-", v: Math.max(2, nice(e * (0.3 + r() * 0.35))) }];
    if (e >= 6) opts.push({ op: "/", v: 2 });
    if (e >= 20) opts.push({ op: "/", v: 3 });
    return pick(opts);
  };

  let sinceEnemy = 2;
  let gi = 0;
  for (let b = 0; b < blocks; b++) {
    let kind: string;
    if (b < 2) kind = "gate";
    else {
      const w = r();
      kind = w < 0.42 ? "gate" : w < 0.7 ? "obs" : "enemy";
      if (kind === last && kind !== "gate") kind = "gate";
      // un nemico solo dopo almeno due porte, e solo con una curva che valga la pena
      if (kind === "enemy" && (e < 12 || sinceEnemy < 2)) kind = "gate";
    }
    last = kind;
    sinceEnemy = kind === "enemy" ? 0 : kind === "gate" ? sinceEnemy + 1 : sinceEnemy;
    if (kind === "gate") {
      // difficoltà dei conti: le prime due porte della partita banali, poi sale con le porte e coi livelli
      let tier = num === 1 && gi < 2 ? 0 : Math.min(5, Math.floor(1 + (num - 1) * 0.6 + Math.max(0, gi - 2) / 3));
      if (num > 1 && gi < 2) tier = Math.max(1, tier - 1);
      gi++;
      let a = goodOpt(e);
      let bOpt: GateOpt;
      const w = r();
      if (tier === 0 || b === 0) bOpt = goodOpt(e);
      else if (w < 0.5) {
        // due porte buone con risultati vicini: bisogna fare il conto
        const v = Math.max(4, Math.round(e * (0.4 + r() * 0.7) + 3 + r() * 6));
        const dlt = Math.max(1, Math.round(v * (0.05 + r() * 0.2)));
        a = { op: "+", v };
        bOpt = { op: "+", v: r() < 0.5 || v - dlt < 2 ? v + dlt : v - dlt };
      } else if (w < 0.72 && e < 300 && e >= 4) {
        // + contro ×: dipende da quanti siete adesso
        const x = e < 60 && r() < 0.5 ? 3 : 2;
        a = { op: "x", v: x };
        bOpt = { op: "+", v: Math.max(3, Math.round(e * (x - 1) * (0.75 + r() * 0.5))) };
      } else if (tier >= 4 && r() < 0.4) {
        // tranello: sembra un più, ma il conto è negativo
        bOpt = { op: "+", v: -ri(2, 14) };
      } else bOpt = badOpt(e);
      if (bOpt.op === a.op && bOpt.v === a.v) bOpt.v = a.op === "x" ? a.v + 1 : a.v + 5;
      a.expr = expr(a.v, tier, r);
      bOpt.expr = expr(bOpt.v, tier, r);
      const opts: [GateOpt, GateOpt] = r() < 0.5 ? [a, bOpt] : [bOpt, a];
      gates.push({ d, opts, used: -1 });
      d += tier * 1.6; // conti difficili: un attimo in più per pensarci
      e = Math.max(applyOp(e, opts[0]), applyOp(e, opts[1]));
    } else if (kind === "obs") {
      const k = pick<ObsKind>(num < 2 ? ["slide", "spin"] : ["spin", "slide", "ball"]);
      const o: Obstacle = { kind: k, d, x: 0, len: 0, w: 0, phase: r() * Math.PI * 2, ang: 0, bx: 0, bd: 0, live: false, gone: false, cap: -1, killed: 0 };
      if (k === "spin") {
        o.x = 0;
        o.len = HALF - 0.2;
        o.w = (1.5 + hard * 1.2) * (r() < 0.5 ? -1 : 1);
      } else if (k === "slide") {
        o.len = 4.2 + hard * 1.2;
        o.x = HALF - o.len / 2;
        o.w = 1.6 + hard * 1.4;
      } else {
        o.x = (r() < 0.5 ? -1 : 1) * (1 + r() * 2.2);
        o.len = 1.5 + hard * 0.4;
        o.w = 10 + hard * 5;
      }
      obstacles.push(o);
      e = Math.max(1, Math.round(e * 0.78)); // pessimista: l'ostacolo può prendersi fino a un terzo
    } else {
      const m = Math.max(3, Math.round(e * (0.25 + 0.25 * hard + r() * 0.1)));
      const en = makeEnemy(d + 2, m, (team + 1 + Math.floor(r() * (teams - 1))) % teams, r);
      enemies.push(en);
      e = Math.max(1, e - m);
    }
    d += 24 + r() * 8 - hard * 2;
  }
  let boss: Boss | null = null;
  if (num % 3 === 0) {
    const hp = Math.max(10, Math.round(e * (0.3 + hard * 0.2)));
    boss = { d: d + 6, hp, max: hp, slamT: 1.6, dead: false, hitAcc: 0, anger: 0 };
    e -= hp;
    d += 22;
  }
  const enemyTeam = enemies[0]?.team ?? (team + 1) % teams;
  return { num, gates, obstacles, enemies, boss, finish: d + 12, enemyTeam, expected: e };
}

function makeEnemy(d: number, n: number, team: number, r: () => number): Enemy {
  const e: Enemy = { d, n, start: n, team, x: new Float32Array(n), dd: new Float32Array(n), ph: new Float32Array(n), look: new Uint8Array(n), beaten: false };
  for (let i = 0; i < n; i++) {
    e.x[i] = SX[i];
    e.dd[i] = d - SD[i]; // guardano verso di noi: il loro davanti è verso d minori
    e.ph[i] = r() * 10;
    e.look[i] = Math.floor(r() * 256);
  }
  return e;
}

// ---------- la corsa ----------
export type Mode = "ready" | "run" | "fight" | "boss" | "stairs" | "won" | "lost";

export class Run {
  lv: LevelDef;
  mode: Mode = "ready";
  t = 0;
  n = 1;
  cx = 0;
  cd = 0;
  targetX = 0;
  x = new Float32Array(MAX);
  d = new Float32Array(MAX);
  y = new Float32Array(MAX);
  ph = new Float32Array(MAX);
  born = new Float32Array(MAX);
  look = new Uint8Array(MAX);
  seat = new Int16Array(MAX);
  sx = new Float32Array(MAX);
  sd = new Float32Array(MAX);
  team: number;
  events: Ev[] = [];
  foe: Enemy | null = null;
  killAcc = 0;
  stairStart = 0;
  stairT = 0;
  topStep = -1;
  seatedShown = -1;
  peak = 1;
  private r: () => number;

  constructor(lv: LevelDef, team: number, start = 1, seed = 1) {
    this.lv = lv;
    this.team = team;
    this.r = rng(seed * 31 + lv.num);
    this.n = 0;
    for (let i = 0; i < Math.min(MAX, start); i++) this.add(SX[i], SD[i], -10);
  }

  private add(x: number, d: number, born: number) {
    if (this.n >= MAX) return;
    const i = this.n++;
    this.x[i] = x;
    this.d[i] = d;
    this.y[i] = 0;
    this.ph[i] = this.r() * 10;
    this.born[i] = born;
    this.look[i] = Math.floor(this.r() * 256);
    this.seat[i] = -1;
  }
  // toglie l'ultras i: l'ultimo prende il suo posto (chi sta fuori riempie il buco)
  private remove(i: number, why: "obs" | "gate" | "fight" | "boss", vx: number, vd: number, vy: number) {
    this.events.push({ t: "die", x: this.x[i], d: this.d[i], vx, vd, vy, team: this.team, look: this.look[i], why });
    const j = --this.n;
    if (i !== j) {
      this.x[i] = this.x[j];
      this.d[i] = this.d[j];
      this.y[i] = this.y[j];
      this.ph[i] = this.ph[j];
      this.born[i] = this.born[j];
      this.look[i] = this.look[j];
      this.seat[i] = this.seat[j];
    }
  }

  start() {
    if (this.mode === "ready") this.mode = "run";
  }

  get front() {
    return this.cd + FRONT[Math.max(1, this.n)];
  }

  step(dt: number) {
    if (this.mode === "won" || this.mode === "lost" || this.mode === "ready") {
      this.t += dt;
      this.idle(dt);
      return;
    }
    this.t += dt;
    const lv = this.lv;
    if (this.mode === "run") {
      this.cd += SPEED * dt;
      const ext = EXT_X[Math.max(1, this.n)];
      const tx = Math.max(-HALF + 0.3 + ext, Math.min(HALF - 0.3 - ext, this.targetX));
      const mv = 16 * dt;
      this.cx += Math.max(-mv, Math.min(mv, tx - this.cx));
      // porte: decide il centro della folla
      for (const g of lv.gates) {
        if (g.used >= 0 || this.cd < g.d) continue;
        const side = this.cx < 0 ? 0 : 1;
        g.used = side;
        const o = g.opts[side];
        const before = this.n;
        const after = applyOp(before, o);
        this.events.push({ t: "gate", gate: g, side, op: o.op, v: o.v, before, after, x: this.cx, d: g.d });
        if (after > before) {
          for (let k = before; k < after; k++) {
            this.add(this.cx + (this.r() - 0.5) * 3, this.cd + (this.r() - 0.3) * 2.5, this.t + (k - before) * Math.min(0.004, 0.6 / (after - before)));
            this.events.push({ t: "spawn", i: this.n - 1 });
          }
        } else {
          for (let k = before - 1; k >= after; k--) this.remove(k, "gate", (this.r() - 0.5) * 4, (this.r() - 0.5) * 4, 4 + this.r() * 4);
        }
        if (this.n <= 0) return this.lose("Porta sbagliata: curva sciolta.");
        this.peak = Math.max(this.peak, this.n);
      }
      // nemici
      for (const e of lv.enemies) {
        if (e.beaten || e.n <= 0) continue;
        const eFront = e.d - FRONT[Math.max(1, e.n)];
        if (this.front >= eFront - 0.9) {
          this.mode = "fight";
          this.foe = e;
          this.killAcc = 0;
          this.events.push({ t: "fight", e });
          break;
        }
      }
      if (lv.boss && !lv.boss.dead && this.front >= lv.boss.d - 3.2) {
        this.mode = "boss";
        this.killAcc = 0;
        this.events.push({ t: "boss" });
      }
      if (this.cd >= lv.finish) this.enterStairs();
    }
    this.obstacles(dt);
    if (this.mode === "fight") this.fight(dt);
    else if (this.mode === "boss") this.bossFight(dt);
    if (this.mode === "stairs") this.stairs(dt);
    else this.flock(dt);
    if (this.n <= 0 && (this.mode as Mode) !== "lost") this.lose(this.mode === "boss" ? "L'arbitro vi ha sciolti tutti." : "Curva sciolta.");
    this.idleEnemies(dt);
  }

  private flock(dt: number) {
    const k = 1 - Math.exp(-dt * (this.mode === "run" ? 11 : 5));
    const foe = this.foe;
    const boss = this.mode === "boss" ? this.lv.boss : null;
    const lim = HALF - 0.22;
    for (let i = 0; i < this.n; i++) {
      let tx = this.cx + SX[i];
      let td = this.cd + SD[i];
      if (foe) {
        // in mischia: tutti in avanti verso la linea di contatto
        const contact = (this.front + (foe.d - FRONT[Math.max(1, foe.n)])) / 2;
        td = Math.min(td + 2.2, contact - 0.15 + Math.sin(this.t * 9 + i) * 0.15);
        tx += Math.sin(this.t * 7 + i * 1.7) * 0.18;
      } else if (boss) {
        const ang = (i * 2.399) % (Math.PI * 1.2) - Math.PI * 0.6;
        const rr = 2.6 + Math.sqrt(i) * 0.12;
        tx = Math.sin(ang) * rr;
        td = Math.min(td + 3, boss.d - Math.cos(ang) * rr);
      }
      this.x[i] += (tx - this.x[i]) * k;
      this.d[i] += (td - this.d[i]) * k;
      if (this.x[i] > lim) this.x[i] = lim;
      if (this.x[i] < -lim) this.x[i] = -lim;
      this.y[i] = 0;
      this.ph[i] += dt * (this.mode === "run" ? 13 : 9);
    }
  }

  private idle(dt: number) {
    for (let i = 0; i < this.n; i++) this.ph[i] += dt * 2;
    this.idleEnemies(dt);
  }
  private idleEnemies(dt: number) {
    for (const e of this.lv.enemies) for (let i = 0; i < e.n; i++) e.ph[i] += dt * (e === this.foe ? 9 : 1.5);
  }

  private fight(dt: number) {
    const e = this.foe!;
    const rate = Math.max(14, Math.min(this.n, e.n) * 1.1);
    this.killAcc += rate * dt;
    // i nemici corrono incontro
    const k = 1 - Math.exp(-dt * 6);
    const contact = (this.front + (e.d - FRONT[Math.max(1, e.n)])) / 2;
    for (let i = 0; i < e.n; i++) {
      const td = Math.max(e.d - SD[i] - 2.2, contact + 0.15 + Math.sin(this.t * 8 + i) * 0.15);
      e.dd[i] += (td - e.dd[i]) * k;
      e.x[i] += (SX[i] + Math.sin(this.t * 6 + i) * 0.2 - e.x[i]) * k;
    }
    while (this.killAcc >= 1 && this.n > 0 && e.n > 0) {
      this.killAcc -= 1;
      // il più avanti dei nostri e il più avanti dei loro
      let a = 0;
      for (let i = 1; i < this.n; i++) if (this.d[i] > this.d[a]) a = i;
      let b = 0;
      for (let i = 1; i < e.n; i++) if (e.dd[i] < e.dd[b]) b = i;
      const mx = (this.x[a] + e.x[b]) / 2;
      const md = (this.d[a] + e.dd[b]) / 2;
      this.events.push({ t: "clash", x: mx, d: md });
      this.remove(a, "fight", (this.r() - 0.5) * 5, -2 - this.r() * 4, 3 + this.r() * 4);
      this.events.push({ t: "die", x: e.x[b], d: e.dd[b], vx: (this.r() - 0.5) * 5, vd: 2 + this.r() * 4, vy: 3 + this.r() * 4, team: e.team, look: e.look[b], why: "fight" });
      const j = --e.n;
      e.x[b] = e.x[j];
      e.dd[b] = e.dd[j];
      e.ph[b] = e.ph[j];
      e.look[b] = e.look[j];
    }
    if (e.n <= 0 && this.n > 0) {
      e.beaten = true;
      this.foe = null;
      this.mode = "run";
      this.events.push({ t: "beaten", e, left: this.n });
    }
  }

  private bossFight(dt: number) {
    const b = this.lv.boss!;
    b.slamT -= dt;
    b.anger = Math.min(1, b.anger + dt * 0.1);
    // chi arriva sotto l'arbitro picchia e vola via
    const rate = Math.max(9, b.max / 2.4);
    b.hitAcc += rate * dt;
    while (b.hitAcc >= 1 && this.n > 0 && b.hp > 0) {
      b.hitAcc -= 1;
      let a = 0;
      for (let i = 1; i < this.n; i++) if (this.d[i] > this.d[a]) a = i;
      if (b.d - this.d[a] > 4.2) break; // nessuno è ancora arrivato
      b.hp--;
      this.remove(a, "boss", (this.r() - 0.5) * 8, -3 - this.r() * 5, 5 + this.r() * 5);
      this.events.push({ t: "bossHit", hp: b.hp });
    }
    if (b.slamT <= 0 && b.hp > 0) {
      b.slamT = 1.5 - b.anger * 0.5;
      // il cartellino rosso schiaccia i più vicini
      const kill = Math.min(this.n, Math.ceil(this.n * 0.05) + 1 + Math.floor(this.lv.num / 4));
      for (let k = 0; k < kill; k++) {
        let a = 0;
        for (let i = 1; i < this.n; i++) if (this.d[i] > this.d[a]) a = i;
        this.remove(a, "boss", (this.r() - 0.5) * 10, -6 - this.r() * 4, 6 + this.r() * 5);
      }
      this.events.push({ t: "slam", killed: kill });
    }
    if (b.hp <= 0) {
      b.dead = true;
      this.mode = "run";
      this.events.push({ t: "bossDead" });
    }
  }

  private obstacles(dt: number) {
    const lv = this.lv;
    for (const o of lv.obstacles) {
      if (o.gone) continue;
      if (o.kind === "spin") o.ang = o.phase + this.t * o.w;
      else if (o.kind === "slide") o.bx = Math.sin(o.phase + this.t * o.w) * o.x;
      else {
        if (!o.live && this.cd > o.d - 46) {
          o.live = true;
          o.bd = o.d + 30;
          o.bx = o.x;
        }
        if (o.live) {
          o.bd -= o.w * dt;
          o.ang += (o.w * dt) / o.len;
          if (o.bd < this.cd - 40) o.gone = true;
        }
      }
      if (this.mode === "stairs") continue;
      // un ostacolo fa male ma non cancella la curva: tetto alle vittime, deciso quando la folla arriva
      if (o.cap < 0 && this.front > o.d - (o.kind === "ball" ? 4 : o.len + 1)) {
        const frac = o.kind === "spin" ? 0.22 : o.kind === "slide" ? 0.3 : 0.28;
        o.cap = Math.ceil(this.n * frac) + 1;
      }
      if (o.cap >= 0 && o.killed >= o.cap) continue;
      // collisioni con gli ultras vicini
      for (let i = this.n - 1; i >= 0; i--) {
        const x = this.x[i];
        const d = this.d[i];
        let hit = false;
        let vx = 0;
        let vd = 0;
        if (o.kind === "spin") {
          if (Math.abs(d - o.d) > o.len + 0.5) continue;
          const cx = Math.cos(o.ang);
          const sd = Math.sin(o.ang);
          // segmento da -len a +len lungo (cx, sd)
          const px = x - o.x;
          const pd = d - o.d;
          const t = Math.max(-o.len, Math.min(o.len, px * cx + pd * sd));
          const qx = px - cx * t;
          const qd = pd - sd * t;
          if (qx * qx + qd * qd < 0.45 * 0.45) {
            hit = true;
            // spinto di lato dalla sbarra
            const s = Math.sign(o.w) * Math.sign(t || 1);
            vx = -sd * 9 * s;
            vd = cx * 9 * s;
          }
        } else if (o.kind === "slide") {
          if (Math.abs(d - o.d) > 0.55) continue;
          if (Math.abs(x - o.bx) < o.len / 2 + 0.15) {
            hit = true;
            vx = Math.sign(x - o.bx || 1) * 3;
            vd = -5;
          }
        } else if (o.live) {
          const dx = x - o.bx;
          const dd = d - o.bd;
          if (dx * dx + dd * dd < (o.len + 0.2) * (o.len + 0.2)) {
            hit = true;
            vx = Math.sign(dx || 1) * 6;
            vd = -o.w * 0.9;
          }
        }
        if (hit) {
          this.remove(i, "obs", vx, vd, 4 + this.r() * 4);
          if (o.cap >= 0 && ++o.killed >= o.cap) break;
        }
      }
    }
  }

  private enterStairs() {
    this.mode = "stairs";
    this.stairStart = this.lv.finish + 6;
    this.stairT = 0;
    // posti a sedere: si riempiono dal basso; i primi della lista sono quelli più avanti nella folla
    const order = Array.from({ length: this.n }, (_, i) => i).sort((a, b) => this.d[b] - this.d[a]);
    let step = 0;
    let used = 0;
    for (const i of order) {
      if (step < STEPS - 1 && used >= stepCap(step)) {
        step++;
        used = 0;
      }
      // l'ultimo gradino non si riempie mai: chi avanza si mette in file sulla terrazza in cima
      const slot = used++;
      const last = step === STEPS - 1;
      const w = last ? 28 : stepCap(step);
      const row = last ? Math.floor(slot / 28) : 0;
      const col = last ? slot % 28 : slot;
      this.seat[i] = step;
      this.sx[i] = (col - (w - 1) / 2) * Math.min(0.5, (STAIR_HALF * 2 - 0.6) / w);
      this.sd[i] = this.stairStart + step * STEP_D + STEP_D * 0.5 + row * 0.42;
    }
    this.topStep = this.n ? step : -1;
    this.seatedShown = -1;
    this.events.push({ t: "stairs" });
  }

  private stairs(dt: number) {
    this.stairT += dt;
    let done = true;
    let reached = -1;
    for (let i = 0; i < this.n; i++) {
      const s = this.seat[i];
      // si parte a scaglioni: prima i gradini bassi
      const go = this.stairT > s * 0.035;
      const td = go ? this.sd[i] : this.cd + 1;
      const tx = go ? this.sx[i] : this.x[i];
      const dd = td - this.d[i];
      const sp = 9 * dt;
      this.d[i] += Math.max(-sp, Math.min(sp, dd));
      this.x[i] += (tx - this.x[i]) * (1 - Math.exp(-dt * 5));
      this.y[i] = stairY(this.d[i], this.stairStart);
      this.ph[i] += dt * 12;
      if (Math.abs(this.d[i] - this.sd[i]) > 0.05) done = false;
      else reached = Math.max(reached, s);
    }
    if (reached > this.seatedShown) {
      for (let s = this.seatedShown + 1; s <= reached; s++) this.events.push({ t: "seat", step: s });
      this.seatedShown = reached;
    }
    if (done || this.stairT > 9) {
      const step = Math.max(0, this.topStep);
      const mult = stepMult(step);
      this.mode = "won";
      this.events.push({ t: "won", step, mult, n: this.n, score: Math.round(this.n * mult) });
    }
  }

  private lose(why: string) {
    this.mode = "lost";
    this.events.push({ t: "lost", why });
  }
}

// ---------- autopilota (sim, schermata del titolo, test) ----------
export function autopilot(run: Run): number {
  const lv = run.lv;
  for (const g of lv.gates) {
    if (g.used >= 0 || g.d < run.cd) continue;
    if (g.d - run.cd > 34) break;
    const a = applyOp(run.n, g.opts[0]);
    const b = applyOp(run.n, g.opts[1]);
    return a >= b ? -HALF / 2 : HALF / 2;
  }
  for (const o of lv.obstacles) {
    if (o.gone || o.d < run.cd - 4 || o.d - run.front > 22) continue;
    if (o.kind === "ball") return o.x > 0 ? -HALF : HALF;
    if (o.kind === "slide") {
      const tArr = Math.max(0, (o.d - run.front) / SPEED);
      const bx = Math.sin(o.phase + (run.t + tArr) * o.w) * o.x;
      return bx > 0 ? -HALF : HALF;
    }
  }
  return 0;
}
