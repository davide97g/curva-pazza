import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { makeLevel, Run, autopilot, HALF, MAX, STEP_D, STEP_H, STEPS, opResult, isGood, sym, FRONT, type Ev, type LevelDef } from "./level";
import { Fans, TEAMS } from "./fans";
import { B as HB } from "./human";
import { Fx } from "./fx";
import { sky, pitch, stands, floodlights, track, gateView, obstacleView, updateObstacle, referee, FONT, type Crowd, type Track, type GateView, type ObsView, type Ref } from "./stadium";
import { initAudio, toggleMute, isMuted, sfx, musicOn, setCrowd, roar, beat } from "./audio";
import * as scores from "./scores";

const qs = new URLSearchParams(location.search);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const BOT = qs.has("bot");
const FREEZE = qs.has("freeze");
const hasPad = matchMedia("(pointer: coarse)").matches || qs.has("touch");

// ---------- renderer ----------
const canvas = $<HTMLCanvasElement>("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: qs.has("shot"), powerPreference: "high-performance" });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const FOG = 0x1a1238;
scene.background = new THREE.Color(FOG);
scene.fog = new THREE.Fog(FOG, 70, 260);
const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 900);
{
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.3;
}
const hemi = new THREE.HemisphereLight(0x9fb4ff, 0x2a1d3a, 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2de, 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(hasPad ? 1024 : 2048, hasPad ? 1024 : 2048);
const sc = sun.shadow.camera;
sc.left = -22;
sc.right = 22;
sc.top = 22;
sc.bottom = -22;
sc.near = 1;
sc.far = 90;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight(0x8a7bff, 1.4); // controluce viola dalla curva in fondo
scene.add(rim, rim.target);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 1.0);
if (!qs.has("nobloom")) composer.addPass(bloom);
composer.addPass(new OutputPass());

function resize() {
  const w = canvas.clientWidth || innerWidth;
  const h = canvas.clientHeight || innerHeight;
  const pr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.2e6 / (w * h)));
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  const bs = hasPad ? 0.25 : 0.5;
  bloom.resolution.set(w * pr * bs, h * pr * bs);
  camera.aspect = w / h;
  baseFov = camera.aspect < 0.75 ? 64 : camera.aspect < 1.1 ? 56 : 48;
  camera.updateProjectionMatrix();
}
let baseFov = 50;

// ---------- mondo fisso ----------
scene.add(sky(), pitch(), floodlights());
const fans = new Fans(MAX + 1100 + 500);
scene.add(...fans.meshes);
if (hasPad) fans.meshes[0].castShadow = false; // telefoni: ombre solo dai vicini
const fx = new Fx(scene);

// ---------- stato ----------
type State = "title" | "play" | "done" | "over" | "pause";
let state: State = "title";
let team = 0;
try {
  team = Math.max(0, Math.min(TEAMS.length - 1, Number(localStorage.getItem("cp-team")) || 0));
} catch {
  /* niente */
}
if (qs.has("team")) team = Number(qs.get("team")) % TEAMS.length;
let levelNum = Number(qs.get("level")) || 1;
let total = 0;
let best = 0;
try {
  best = Number(localStorage.getItem("cp-best")) || 0;
} catch {
  /* niente */
}
let lv!: LevelDef;
let run!: Run;
let attract = true; // folla del titolo guidata dal bot, muta
let crowd: Crowd | null = null;
let trk: Track | null = null;
let gates: GateView[] = [];
let obs: ObsView[] = [];
let ref: Ref | null = null;
let titleRef: Ref | null = null;
let levelGroup = new THREE.Group();
scene.add(levelGroup);
let milestones = new Set<number>();
let slowUntil = 0;
let trauma = 0;
let fovKick = 0;
let hypeLevel = 0.3;
let lastPeak = 0;
let peakRun = 0;
let bossFall = 0;
let bossSlamAnim = 0;
let bossHitFlash = 0;

type Rag = { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rz: number; wx: number; wy: number; wz: number; life: number; team: number; look: number };
const rags: Rag[] = [];

const teamColor = (t: number) => new THREE.Color(TEAMS[t].a);
function applyTeamCss() {
  const r = document.documentElement.style;
  r.setProperty("--team", "#" + TEAMS[team].a.toString(16).padStart(6, "0"));
  r.setProperty("--team2", "#" + TEAMS[team].b.toString(16).padStart(6, "0"));
  $("team-name").textContent = TEAMS[team].name;
}

// ---------- livello ----------
function buildLevel(num: number, start = 1, isAttract = false) {
  scene.remove(levelGroup);
  trk?.dispose();
  levelGroup = new THREE.Group();
  scene.add(levelGroup);
  lv = makeLevel(num, team, TEAMS.length);
  const n0 = Number(qs.get("n")) || start;
  run = new Run(lv, team, n0, num * 13 + (isAttract ? 7 : 1));
  attract = isAttract;
  trk = track(lv, team);
  levelGroup.add(trk.obj);
  if (crowd) scene.remove(crowd.obj);
  crowd = stands(team, lv.enemyTeam);
  scene.add(crowd.obj);
  gates = lv.gates.map(gateView);
  for (const g of gates) levelGroup.add(g.grp);
  obs = lv.obstacles.map(obstacleView);
  for (const o of obs) levelGroup.add(o.grp);
  ref = null;
  if (lv.boss) {
    ref = referee();
    ref.grp.position.set(0, 0, -(lv.boss.d + 0.5));
    levelGroup.add(ref.grp);
  }
  bossFall = 0;
  rags.length = 0;
  fx.clear();
  milestones = new Set();
  lastPeak = run.n;
  peakRun = Math.max(peakRun, run.n);
  camPos.set(0, 9, 14);
  camLook.set(0, 0.5, -8);
  clearLabels();
  $("lvl").textContent = `LIVELLO ${num}`;
  if (BOT && !isAttract) run.start();
  $("start-hint").hidden = isAttract || BOT || state !== "play";
}

// ---------- eventi ----------
const tmpC = new THREE.Color();
function handle(e: Ev) {
  const loud = !attract;
  switch (e.t) {
    case "gate": {
      const gv = gates.find((g) => g.gate === e.gate);
      const o = e.gate.opts[e.side];
      revealQuiz(e.gate, e.side);
      if (gv) {
        gv.t = 0;
        // ora si scopre: le due porte prendono il loro colore vero
        gv.panels.forEach((p, i) => {
          const m = p.material as THREE.MeshStandardMaterial;
          const c = isGood(e.gate.opts[i]) ? 0x2ee88a : 0xff2d55;
          m.color.setHex(c);
          m.emissive.setHex(c);
        });
      }
      const good = e.after > e.before;
      const z = -e.d;
      const ex = (e.side === 0 ? -1 : 1) * (HALF / 2);
      if (good) {
        fx.confettiBurst(ex, 2.6, z, Math.min(140, 30 + (e.after - e.before)), [TEAMS[team].a, TEAMS[team].b, 0xffd23a, 0xff5fa8], 1);
        fx.ring(e.x, 0.3, z, tmpC.set(0x6fd8ff), 30, 9);
        if (loud) {
          sfx.good(o.op === "x");
          hype(opResult(o) + "!", o.op === "x" && o.v >= 3 ? "mega" : o.op === "x" ? "" : "blue");
          if (o.expr && !/^\d+$/.test(o.expr)) hype(`${o.expr} = ${Math.abs(o.v)}`, "hype-small");
          flash(false);
          if (o.op === "x") {
            fovKick = 9;
            trauma = Math.max(trauma, 0.25);
            if (e.after >= 80) slowUntil = performance.now() + 380;
          }
        }
      } else {
        fx.ring(e.x, 0.3, z, tmpC.set(0xff2d55), 30, 9);
        if (loud) {
          sfx.bad();
          hype(opResult(o), "bad");
          if (o.expr && !/^\d+$/.test(o.expr)) hype(`${o.expr} = ${o.v}`, "hype-small");
          flash(true);
          trauma = Math.max(trauma, 0.45);
        }
      }
      bumpCount();
      break;
    }
    case "spawn": {
      const i = e.i;
      if (Math.random() < 0.35) fx.pop(run.x[i], 0.7, -run.d[i], tmpC.set(TEAMS[team].a), 0.8);
      if (loud) sfx.pop();
      break;
    }
    case "die": {
      rags.push({
        x: e.x,
        y: 0.05,
        z: -e.d,
        vx: e.vx,
        vy: e.vy,
        vz: -e.vd,
        rx: 0,
        ry: Math.random() * 6,
        rz: 0,
        wx: (Math.random() - 0.5) * 18,
        wy: (Math.random() - 0.5) * 8,
        wz: (Math.random() - 0.5) * 18,
        life: 1.8,
        team: e.team,
        look: e.look,
      });
      if (rags.length > 480) rags.splice(0, rags.length - 480);
      if (Math.random() < 0.4) fx.pop(e.x, 0.6, -e.d, tmpC.set(TEAMS[e.team].a), 0.7);
      if (loud && e.why === "obs") {
        sfx.die();
        trauma = Math.max(trauma, 0.12);
      }
      if (e.why !== "fight") bumpCount();
      break;
    }
    case "clash":
      fx.clash(e.x, 0.8, -e.d);
      if (loud) {
        sfx.punch();
        trauma = Math.min(0.55, trauma + 0.03);
      }
      bumpCount();
      break;
    case "fight":
      if (loud) {
        hype("ALL'ATTACCO!", "bad");
        sfx.horn();
        roar(1);
      }
      hypeLevel = 1;
      break;
    case "beaten":
      fx.confettiBurst(run.cx, 2, -(run.cd + 4), 80, [TEAMS[team].a, TEAMS[team].b, 0xffd23a], 1.1);
      if (loud) {
        hype(e.e.start >= 60 ? "SPAZZATI VIA!" : "VIA DI QUA!", e.e.start >= 60 ? "mega" : "");
        roar(1.4);
        if (e.e.start >= 60) slowUntil = performance.now() + 450;
      }
      break;
    case "boss":
      if (loud) {
        sfx.whistle(2);
        hype("C'È L'ARBITRO!", "bad");
      }
      break;
    case "bossHit":
      if (bossHitFlash <= 0 && Math.random() < 0.3) bossHitFlash = 1;
      if (loud) sfx.punch();
      fx.clash((Math.random() - 0.5) * 2.5, 1 + Math.random() * 3, -(lv.boss!.d - 0.4));
      break;
    case "slam":
      bossSlamAnim = 1;
      setTimeout(() => {
        if (!lv.boss) return;
        fx.ring(0, 0.3, -(lv.boss.d - 2.5), tmpC.set(0xff2d55), 40, 12);
        if (!attract) {
          sfx.slam();
          flash(true);
        }
        trauma = Math.max(trauma, 0.7);
      }, 230);
      if (loud) hype("ROSSO!", "bad");
      break;
    case "bossDead":
      bossFall = 0.001;
      if (loud) {
        sfx.whistle(3);
        sfx.boom();
        hype("ARBITRO VENDUTO!", "mega");
        roar(2);
        slowUntil = performance.now() + 900;
        trauma = 0.8;
      }
      for (let k = 0; k < 4; k++) setTimeout(() => fx.firework((Math.random() - 0.5) * 16, 14 + Math.random() * 6, -(lv.boss!.d + 6), teamColor(team)), k * 180);
      fx.confettiBurst(0, 6, -lv.boss!.d, 160, [TEAMS[team].a, TEAMS[team].b, 0xffd23a, 0xffffff], 1.4);
      break;
    case "stairs":
      if (loud) {
        hype("SUI GRADONI!", "blue");
        roar(1);
      }
      break;
    case "seat": {
      if (loud) sfx.step(e.step);
      const y = (e.step + 1) * STEP_H;
      fx.ring(0, y + 0.1, -(run.stairStart + e.step * STEP_D + STEP_D / 2), tmpC.set(e.step > 20 ? 0xffd23a : TEAMS[team].a), 18, 6);
      break;
    }
    case "won": {
      const top = run.stairStart + e.step * STEP_D;
      const y = (e.step + 1) * STEP_H;
      for (let k = 0; k < 7; k++)
        setTimeout(() => {
          fx.firework((Math.random() - 0.5) * 22, y + 12 + Math.random() * 8, -(top + 6 + Math.random() * 8), tmpC.setHSL(Math.random(), 0.9, 0.6).clone());
          if (!attract) sfx.firework();
        }, k * 260);
      fx.confettiBurst(0, y + 3, -top, 220, [TEAMS[team].a, TEAMS[team].b, 0xffd23a, 0xff5fa8, 0xffffff], 1.3);
      if (loud) {
        sfx.fanfare();
        sfx.whistle(3);
        hype("×" + String(e.mult).replace(".", ",") + "!", "mega");
        setTimeout(() => showDone(e.n, e.mult, e.score), 1700);
      } else setTimeout(() => attract && state === "title" && buildLevel(1 + Math.floor(Math.random() * 6), 40, true), 2600);
      break;
    }
    case "lost":
      if (loud) {
        sfx.lose();
        hype("SCIOLTI!", "bad");
        setTimeout(() => showOver(e.why), 1500);
      } else setTimeout(() => attract && state === "title" && buildLevel(1 + Math.floor(Math.random() * 6), 40, true), 1500);
      break;
  }
}

// ---------- hype, flash, contatore ----------
function hype(text: string, kind = "") {
  const host = $("hypes");
  const el = document.createElement("div");
  el.className = "hype " + kind;
  el.textContent = text;
  host.appendChild(el);
  while (host.children.length > 3) host.firstChild!.remove();
  setTimeout(() => el.remove(), 1600);
}
function flash(red: boolean) {
  const el = $("flash");
  el.classList.toggle("red", red);
  el.classList.remove("go");
  void el.offsetWidth;
  el.classList.add("go");
}
let bumpAt = 0;
function bumpCount() {
  const now = performance.now();
  if (now - bumpAt < 120) return;
  bumpAt = now;
  const el = meLabel;
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
}
function checkMilestones() {
  if (attract) return;
  const marks: [number, string, string][] = [
    [50, "CORO!", "blue"],
    [120, "CURVA PIENA!", ""],
    [250, "MAREA!", "mega"],
    [500, "INVASIONE DI CAMPO!", "mega"],
    [999, "TUTTO LO STADIO!", "mega"],
  ];
  for (const [n, t, k] of marks) {
    if (run.n >= n && lastPeak < n && !milestones.has(n)) {
      milestones.add(n);
      setTimeout(() => hype(t, k), 500);
      roar(1.2);
    }
  }
  lastPeak = Math.max(lastPeak, run.n);
}

// ---------- etichette sopra le folle ----------
const labels = $("labels");
const meLabel = document.createElement("div");
meLabel.className = "cnt me";
labels.appendChild(meLabel);
const pool: HTMLDivElement[] = [];
let bossLabel: HTMLDivElement | null = null;
function clearLabels() {
  for (const p of pool) p.hidden = true;
  if (bossLabel) bossLabel.hidden = true;
}
const proj = new THREE.Vector3();
function place(el: HTMLElement, x: number, y: number, z: number): boolean {
  proj.set(x, y, z).project(camera);
  if (proj.z > 1 || proj.x < -1.2 || proj.x > 1.2 || proj.y < -1.2 || proj.y > 1.2) {
    el.hidden = true;
    return false;
  }
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  el.hidden = false;
  el.style.transform = `translate(${((proj.x + 1) / 2) * w}px, ${((1 - proj.y) / 2) * h}px) translate(-50%, -100%)`;
  return true;
}
let shownN = -1;
function updateLabels() {
  // la nostra folla
  if (state === "title") meLabel.hidden = true;
  else if (run.n > 0 && run.mode !== "won" && run.mode !== "stairs") {
    const k = Math.sqrt(run.n);
    place(meLabel, run.cx, 2 + Math.min(1.4, k * 0.06), -(run.cd - FRONT[Math.max(1, run.n)] * 0.25));
  } else if (run.mode === "stairs" || run.mode === "won") {
    const s = Math.max(0, run.topStep);
    place(meLabel, 0, (s + 1) * STEP_H + 2, -(run.stairStart + s * STEP_D));
  } else meLabel.hidden = true;
  if (shownN !== run.n) {
    shownN = run.n;
    meLabel.textContent = String(run.n);
  }
  meLabel.style.background = "";
  // nemici
  let pi = 0;
  for (const e of lv.enemies) {
    if (e.beaten || e.n <= 0) continue;
    if (e.d - run.cd > 80 || e.d < run.cd - 8) continue;
    let el = pool[pi];
    if (!el) {
      el = document.createElement("div");
      el.className = "cnt";
      labels.appendChild(el);
      pool.push(el);
    }
    pi++;
    el.style.background = "#" + TEAMS[e.team].a.toString(16).padStart(6, "0");
    el.style.color = TEAMS[e.team].a === 0xffd400 || TEAMS[e.team].a === 0xffc21a ? "#0d0f1f" : "#fff";
    if (el.textContent !== String(e.n)) el.textContent = String(e.n);
    place(el, 0, 2 + Math.min(1.2, Math.sqrt(e.n) * 0.06), -(e.d + FRONT[Math.max(1, e.n)] * 0.5));
  }
  for (; pi < pool.length; pi++) pool[pi].hidden = true;
  // arbitro
  const b = lv.boss;
  if (b && !b.dead && ref && b.d - run.cd < 90) {
    if (!bossLabel) {
      bossLabel = document.createElement("div");
      bossLabel.className = "cnt boss";
      bossLabel.innerHTML = `<b>ARBITRO</b><span class="v"></span><span class="bar"><i></i></span>`;
      labels.appendChild(bossLabel);
    }
    (bossLabel.querySelector(".v") as HTMLElement).textContent = String(b.hp);
    (bossLabel.querySelector(".bar i") as HTMLElement).style.width = `${(b.hp / b.max) * 100}%`;
    place(bossLabel, 0, 8.6, -b.d);
  } else if (bossLabel) bossLabel.hidden = true;
}

// ---------- disegno degli omini ----------
const FLARES = [0, 9, 23, 41, 67, 101, 151, 211, 307, 421];
let flareAcc = 0;
function drawFans(dt: number, clock: number) {
  fans.near.copy(camera.position);
  fans.begin();
  const r = run;
  const mode = r.mode;
  const running = mode === "run" || mode === "fight" || mode === "boss";
  for (let i = 0; i < r.n; i++) {
    const age = r.t - r.born[i];
    let s = 1;
    let fl = 0;
    if (age < 0.3) {
      if (age < 0) continue;
      const a = age / 0.3;
      s = 1 + 2.7 * Math.pow(a - 1, 3) + 1.7 * Math.pow(a - 1, 2); // easeOutBack
      fl = 1 - a;
    }
    let yaw = 0;
    let cheer = 0;
    let runAmt = running ? 1 : 0;
    const seated = mode === "won" || (mode === "stairs" && Math.abs(r.d[i] - r.sd[i]) < 0.05);
    if (seated) {
      yaw = Math.PI;
      cheer = 1;
      runAmt = 0;
    } else if (state === "title") cheer = 1; // vetrina: tutti a tifare verso la camera
    else if (mode === "ready" || mode === "lost") cheer = 0.35;
    else if (mode === "stairs") runAmt = 1;
    if (running && FLARES.includes(i)) cheer = 0.6;
    yaw += Math.sin(r.ph[i] * 0.5 + i) * 0.08 * runAmt;
    fans.push(r.x[i], r.y[i], -r.d[i], yaw, s, r.ph[i], runAmt, cheer, team, r.look[i], fl, 0);
  }
  // fumogeni in mano a qualcuno
  flareAcc += dt;
  if (flareAcc > 0.09 && r.n > 0 && mode !== "lost") {
    flareAcc = 0;
    tmpC.set(TEAMS[team].a);
    for (const i of FLARES) if (i < r.n) fx.flare(r.x[i] + 0.3, r.y[i] + 1.45, -r.d[i], tmpC);
  }
  // nemici in vista
  for (const e of lv.enemies) {
    if (e.n <= 0 || e.d - r.cd > 140 || e.d < r.cd - 20) continue;
    const fighting = e === r.foe;
    // i rivali portano tutti la cuffia nel loro colore: dall'alto si distinguono dalla nostra curva
    for (let i = 0; i < e.n; i++) fans.push(e.x[i], 0, -e.dd[i], Math.PI, 1, e.ph[i], fighting ? 1 : 0, fighting ? 0 : 0.75, e.team, e.look[i] | 0x1c, 0, 1);
  }
  // quelli che volano via
  for (let k = rags.length - 1; k >= 0; k--) {
    const g = rags[k];
    g.life -= dt;
    if (g.life <= 0) {
      rags.splice(k, 1);
      continue;
    }
    g.vy -= 22 * dt;
    g.x += g.vx * dt;
    g.y += g.vy * dt;
    g.z += g.vz * dt;
    g.rx += g.wx * dt;
    g.ry += g.wy * dt;
    g.rz += g.wz * dt;
    const onTrack = Math.abs(g.x) < HALF;
    const floor = onTrack ? 0 : -0.8;
    if (g.y < floor) {
      g.y = floor;
      g.vy = Math.abs(g.vy) * 0.35;
      g.vx *= 0.6;
      g.vz *= 0.6;
      g.wx *= 0.5;
      g.wz *= 0.5;
    }
    const s = Math.min(1, g.life * 2.2);
    fans.pushTumble(g.x, g.y, g.z, g.rx, g.ry, g.rz, s, clock * 20, g.team, g.look, 0);
  }
  fans.end();
}

// ---------- arbitro ----------
function animateRef(dt: number, clock: number) {
  if (!ref || !lv.boss) return;
  const b = lv.boss;
  const bn = ref.bones;
  const fighting = run.mode === "boss";
  const close = b.d - run.cd < 45;
  // respira, poi pesta i piedi quando la folla arriva
  const st = fighting ? Math.sin(clock * 7) : 0;
  bn[HB.ROOT].position.y = 0.62 + Math.abs(st) * 0.025 + Math.sin(clock * 2) * 0.004;
  bn[HB.THIGH_L].rotation.x = Math.max(0, st) * 0.45;
  bn[HB.SHIN_L].rotation.x = -Math.max(0, st) * 0.8;
  bn[HB.THIGH_R].rotation.x = Math.max(0, -st) * 0.45;
  bn[HB.SHIN_R].rotation.x = -Math.max(0, -st) * 0.8;
  bn[HB.CHEST].rotation.x = -0.05 + Math.sin(clock * 2) * 0.02 + (fighting ? 0.12 : 0);
  bn[HB.CHEST].rotation.y = Math.sin(clock * 1.1) * 0.12;
  bn[HB.HEAD].rotation.y = Math.sin(clock * 0.9 + 1) * 0.25;
  bn[HB.HEAD].rotation.x = close ? 0.18 : 0;
  // sinistro: indica la folla (o mani sui fianchi da lontano)
  bn[HB.UARM_L].rotation.set(close ? 1.45 + Math.sin(clock * 5) * 0.12 : 0.25, 0, close ? -0.15 : -0.55);
  bn[HB.FARM_L].rotation.x = close ? 0.05 : 1.7;
  // destro: cartellino rosso alzato, e quando picchia lo sbatte giù
  if (bossSlamAnim > 0) {
    bossSlamAnim = Math.max(0, bossSlamAnim - dt * 1.6);
    const p = 1 - bossSlamAnim;
    bn[HB.UARM_R].rotation.x = p < 0.35 ? 1.2 + (p / 0.35) * 1.9 : 3.1 - ((p - 0.35) / 0.65) * 2.6;
    bn[HB.FARM_R].rotation.x = p < 0.35 ? 0.9 : 0.15;
    bn[HB.CHEST].rotation.x += p < 0.35 ? -0.1 : 0.25;
  } else {
    bn[HB.UARM_R].rotation.set(close ? 2.95 + Math.sin(clock * 3) * 0.08 : 0.25, 0, close ? 0.12 : 0.55);
    bn[HB.FARM_R].rotation.x = close ? 0.1 : 1.7;
  }
  // lampo quando lo colpiscono
  bossHitFlash = Math.max(0, bossHitFlash - dt * 14);
  for (const m of ref.mats) m.emissive.setRGB(bossHitFlash * 0.16, bossHitFlash * 0.03, bossHitFlash * 0.03);
  if (!b.dead) ref.grp.position.x = (Math.random() - 0.5) * bossHitFlash * 0.08;
  if (bossFall > 0) {
    bossFall = Math.min(1, bossFall + dt * 1.2);
    ref.grp.rotation.x = -bossFall * bossFall * 1.55;
    bn[HB.UARM_L].rotation.set(2.6, 0, -0.6);
    bn[HB.UARM_R].rotation.set(2.6, 0, 0.6);
    ref.grp.position.z = -(b.d + 0.5) - bossFall * 2;
    if (bossFall === 1 && ref.grp.position.y > -9) ref.grp.position.y -= dt * 3;
  }
}

function animateTitleRef(clock: number) {
  if (!titleRef || state !== "title") return;
  const bn = titleRef.bones;
  bn[HB.ROOT].position.y = 0.62 + Math.sin(clock * 2) * 0.006;
  bn[HB.CHEST].rotation.set(0.05 + Math.sin(clock * 2) * 0.02, Math.sin(clock * 0.7) * 0.1, 0);
  bn[HB.HEAD].rotation.set(0.12, Math.sin(clock * 0.9) * 0.2, 0);
  // indica la curva col sinistro, cartellino rosso in alto col destro
  bn[HB.UARM_L].rotation.set(1.35 + Math.sin(clock * 4) * 0.08, 0, -0.12);
  bn[HB.FARM_L].rotation.x = 0.05;
  bn[HB.UARM_R].rotation.set(2.9 + Math.sin(clock * 2.6) * 0.1, 0, 0.15);
  bn[HB.FARM_R].rotation.x = 0.15;
}

// ---------- camera ----------
const camPos = new THREE.Vector3(0, 9, 14);
const camLook = new THREE.Vector3(0, 0.5, -8);
const wantPos = new THREE.Vector3();
const wantLook = new THREE.Vector3();
let maxSeatD = 0;
function placeCamera(dt: number) {
  const r = run;
  const k = Math.sqrt(Math.max(1, r.n));
  const portrait = camera.aspect < 0.8;
  if (state === "title" && attract) {
    // vetrina: davanti alla curva ferma che tifa, l'arbitro alle spalle
    const a = performance.now() * 0.00018;
    wantPos.set(Math.sin(a) * 1.2, 1.35 + (portrait ? 1.0 : 0), -(r.cd + 4.6 + (portrait ? 3.6 : 0)));
    wantLook.set(Math.sin(a) * 0.3, 1.05 + (portrait ? 0.3 : 0), -(r.cd - 4));
    if (r.mode === "stairs" || r.mode === "won") {
      const s = Math.max(0, r.topStep);
      wantPos.set(9, (s + 1) * STEP_H + 6, -(r.stairStart + s * STEP_D) + 14);
      wantLook.set(0, (s + 1) * STEP_H, -(r.stairStart + s * STEP_D));
    }
  } else if (r.mode === "boss" || (r.mode === "run" && lv.boss && !lv.boss.dead && lv.boss.d - r.cd < 22)) {
    const bd = lv.boss!.d;
    wantPos.set(0, 9 + (portrait ? 4 : 0), -bd + 20 + (portrait ? 8 : 0));
    wantLook.set(0, 3.2, -bd + 1);
  } else if (r.mode === "stairs" || r.mode === "won") {
    // segue chi sale più in alto
    let top = 0;
    for (let i = 0; i < r.n; i++) top = Math.max(top, r.d[i]);
    maxSeatD = Math.max(maxSeatD, top);
    const y = Math.min(STEPS, Math.max(0, (maxSeatD - r.stairStart) / STEP_D)) * STEP_H;
    wantPos.set(7.5, y + 5 + (portrait ? 3 : 0), -maxSeatD + 13 + (portrait ? 6 : 0));
    wantLook.set(0, y + 0.8, -maxSeatD - 1);
  } else {
    const back = 9 + k * 0.33 + (portrait ? 5 + k * 0.15 : 0);
    const up = 6.6 + k * 0.24 + (portrait ? 3.5 : 0);
    wantPos.set(r.cx * 0.35, up, -r.cd + back);
    wantLook.set(r.cx * 0.5, 0.4, -(r.cd + 9 + k * 0.15));
  }
  const f = 1 - Math.exp(-dt * (state === "title" ? 2 : 4.5));
  camPos.lerp(wantPos, f);
  camLook.lerp(wantLook, f);
  trauma = Math.max(0, trauma - dt * 1.4);
  const sh = trauma * trauma * 0.6;
  camera.position.set(camPos.x + (Math.random() - 0.5) * sh, camPos.y + (Math.random() - 0.5) * sh, camPos.z);
  camera.lookAt(camLook.x + (Math.random() - 0.5) * sh * 0.5, camLook.y, camLook.z);
  fovKick *= Math.exp(-dt * 3);
  const fov = baseFov + fovKick;
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  // il faro segue la folla: ombre nitide dove serve
  const cz = -r.cd;
  // nel titolo il faro sta davanti alla curva: facce illuminate
  const front = state === "title" ? -1 : 1;
  sun.position.set(camLook.x + 10, 30, cz + 14 * front);
  sun.target.position.set(camLook.x, 0, cz - 6 * front);
  rim.position.set(0, 12, cz - 60);
  rim.target.position.set(0, 0, cz);
}

// ---------- lavagnetta della prossima porta ----------
const quiz = $("quiz");
const qOpts = Array.from(quiz.querySelectorAll<HTMLElement>(".opt"));
let quizGate: import("./level").Gate | null = null;
let quizReveal = 0;
function updateQuiz(dt: number) {
  if (state !== "play" || attract) {
    quiz.classList.add("off");
    return;
  }
  if (quizReveal > 0) {
    quizReveal -= dt;
    if (quizReveal > 0) return;
    quizGate = null;
  }
  const g = lv.gates.find((x) => x.used < 0 && x.d > run.cd - 0.5);
  const dist = g ? g.d - run.cd : Infinity;
  if (!g || dist > 62 || run.mode === "lost") {
    quiz.classList.add("off");
    return;
  }
  if (g !== quizGate) {
    quizGate = g;
    qOpts.forEach((el, i) => {
      const o = g.opts[i];
      el.className = "opt";
      (el.querySelector(".sg") as HTMLElement).textContent = sym(o);
      (el.querySelector(".ex") as HTMLElement).textContent = o.expr ?? String(o.v);
      (el.querySelector(".eq") as HTMLElement).textContent = "";
    });
  }
  quiz.classList.remove("off");
  const side = run.cx < 0 ? 0 : 1;
  qOpts.forEach((el, i) => {
    el.classList.toggle("here", i === side);
    (el.querySelector(".t") as HTMLElement).style.width = `${Math.max(0, Math.min(1, 1 - dist / 62)) * 100}%`;
  });
}
function revealQuiz(gate: import("./level").Gate, side: number) {
  if (attract || quizGate !== gate) return;
  quizReveal = 0.9;
  qOpts.forEach((el, i) => {
    const o = gate.opts[i];
    el.className = "opt " + (isGood(o) ? "good" : "bad") + (i === side ? " here" : "");
    const simple = !o.expr || /^\d+$/.test(o.expr);
    (el.querySelector(".eq") as HTMLElement).textContent = simple ? "" : "= " + (o.v < 0 ? "−" + -o.v : o.v);
  });
}

// ---------- HUD ----------
let shownScore = -1;
function updateHud() {
  if (shownScore !== total) {
    shownScore = total;
    $("score").textContent = total.toLocaleString("it-IT");
  }
  $("best-hud").textContent = best > 0 ? `Record ${best.toLocaleString("it-IT")}` : " ";
  const p = Math.max(0, Math.min(1, run.cd / lv.finish));
  ($("prog").firstElementChild as HTMLElement).style.width = `${p * 100}%`;
}

// ---------- schermate ----------
function show(id: string | null) {
  for (const s of ["title", "done", "over", "pause"]) $(s).hidden = s !== id;
  if (id) $("start-hint").hidden = true;
  $("hud").style.visibility = id === "title" ? "hidden" : "visible";
}

function toTitle() {
  state = "title";
  show("title");
  applyTeamCss();
  buildLevel(1, 36, true);
  // vetrina: l'arbitro gigante alle spalle della curva, girato verso di noi
  titleRef = referee();
  titleRef.grp.rotation.y = -0.2;
  titleRef.grp.position.set(3.4, 0, 11);
  levelGroup.add(titleRef.grp);
  $("nick-input").setAttribute("value", scores.player().nick ?? "");
  ($("nick-input") as HTMLInputElement).value = scores.player().nick ?? "";
  void fillBoard("board-title-list", 5);
}

function startGame() {
  initAudio();
  musicOn();
  scores.setNick(($("nick-input") as HTMLInputElement).value);
  total = 0;
  peakRun = 0;
  levelNum = Number(qs.get("level")) || 1;
  state = "play";
  show(null);
  buildLevel(levelNum, 1, false);
  sfx.horn();
}

function showDone(n: number, mult: number, pts: number) {
  if (state !== "play") return;
  total += pts;
  state = "done";
  show("done");
  $("done-title").textContent = `LIVELLO ${levelNum} SUPERATO!`;
  $("done-n").textContent = String(n);
  $("done-mult").textContent = String(mult).replace(".", ",");
  $("done-pts").textContent = "+" + pts.toLocaleString("it-IT");
  $("done-total").textContent = `Totale ${total.toLocaleString("it-IT")}`;
  $("next-hint").hidden = hasPad;
  $("score").classList.remove("bump");
  void $("score").offsetWidth;
  $("score").classList.add("bump");
  doneAt = performance.now();
  if (BOT) setTimeout(nextLevel, 1200);
}
let doneAt = 0;
function nextLevel() {
  if (state !== "done") return;
  levelNum++;
  state = "play";
  show(null);
  buildLevel(levelNum, 1, false);
  sfx.horn();
}

async function showOver(why: string) {
  if (state !== "play") return;
  state = "over";
  show("over");
  overAt = performance.now();
  $("why").textContent = why;
  $("final").textContent = total.toLocaleString("it-IT");
  $("final-sub").textContent = `Arrivato al livello ${levelNum} · picco ${peakRun} ultras`;
  const rec = total > best;
  if (rec) {
    best = total;
    try {
      localStorage.setItem("cp-best", String(best));
    } catch {
      /* niente */
    }
  }
  $("final-best").textContent = rec && total > 0 ? "NUOVO RECORD!" : `Record ${best.toLocaleString("it-IT")}`;
  $("final-best").classList.toggle("record", rec && total > 0);
  $("rank").textContent = " ";
  $("retry-hint").hidden = hasPad;
  if (total > 0 && !BOT) {
    const rank = await scores.submit(total, levelNum, peakRun);
    if (rank) $("rank").textContent = `Sei #${rank} in classifica`;
  }
  void fillBoard("board-over", 5);
}
let overAt = 0;

async function fillBoard(id: string, limit: number) {
  const el = $(id);
  const b = await scores.board(limit);
  if (!b) {
    el.innerHTML = `<li class="empty">classifica non raggiungibile</li>`;
    return;
  }
  if (!b.rows.length) {
    el.innerHTML = `<li class="empty">ancora nessuno: sii il primo</li>`;
    return;
  }
  el.innerHTML = b.rows.map((r) => `<li class="${r.me ? "me" : ""}"><span>${r.rank}</span><em>${r.me ? "TU" : "#" + r.tag}</em><b>${r.score.toLocaleString("it-IT")}</b></li>`).join("");
  if (b.me && !b.rows.some((r) => r.me) && b.me.rank)
    el.innerHTML += `<li class="me"><span>${b.me.rank}</span><em>TU</em><b>${b.me.score.toLocaleString("it-IT")}</b></li>`;
}

function togglePause() {
  if (state === "play") {
    state = "pause";
    show("pause");
  } else if (state === "pause") {
    state = "play";
    show(null);
  }
}

// ---------- comandi ----------
const keys = new Set<string>();
let mouseX: number | null = null;
function startIfReady() {
  if (state === "play" && run.mode === "ready") {
    run.start();
    $("start-hint").hidden = true;
  }
}
function steer(dt: number) {
  if (attract || BOT) {
    run.targetX = autopilot(run);
    return;
  }
  let side = 0;
  if (keys.has("ArrowLeft") || keys.has("KeyA")) side -= 1;
  if (keys.has("ArrowRight") || keys.has("KeyD")) side += 1;
  if (side) {
    mouseX = null;
    run.targetX = Math.max(-HALF, Math.min(HALF, run.targetX + side * 11 * dt));
    startIfReady();
    return;
  }
  if (mouseX !== null) {
    const r = canvas.getBoundingClientRect();
    run.targetX = (((mouseX - r.left) / r.width) * 2 - 1) * HALF * 1.3;
  }
}
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).tagName === "INPUT") {
    if (e.key === "Enter") {
      e.preventDefault();
      startGame();
    }
    return;
  }
  if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) {
    keys.add(e.code);
    e.preventDefault();
    if (state === "title" && !e.repeat) changeTeam(e.code === "ArrowLeft" || e.code === "KeyA" ? -1 : 1);
  }
  if (e.code === "KeyM") muteToggle();
  if ((e.code === "KeyP" || e.code === "Escape") && (state === "play" || state === "pause")) togglePause();
  if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
    e.preventDefault();
    if (state === "title") startGame();
    else if (state === "done" && performance.now() - doneAt > 500) nextLevel();
    else if (state === "over" && performance.now() - overAt > 700) startGame();
    else if (state === "pause") togglePause();
    else startIfReady();
  }
});
addEventListener("keyup", (e) => keys.delete(e.code));
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  if (mouseX !== null && Math.abs(e.clientX - mouseX) > 2) startIfReady();
  mouseX = e.clientX;
});
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") {
    mouseX = e.clientX;
    startIfReady();
  }
});
// touch sul campo (anche senza barra): trascinare sposta la curva
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" || !(e.buttons & 1)) return;
  mouseX = e.clientX;
  startIfReady();
});

const padbar = $("padbar");
const slider = $("slider");
const knob = $("knob");
if (hasPad) {
  document.body.classList.add("has-pad");
  padbar.hidden = false;
  $("how").textContent = "Trascina il cursore sotto lo stadio · Scegli le porte giuste";
  $("start-hint").innerHTML = `<span class="hand">👇</span><br />TRASCINA IL CURSORE`;
}
function padMove(e: PointerEvent) {
  const r = slider.getBoundingClientRect();
  const kw = knob.offsetWidth / 2;
  const x = Math.max(r.left + kw, Math.min(r.right - kw, e.clientX));
  const u = (x - r.left - kw) / Math.max(1, r.width - kw * 2); // 0..1
  knob.style.left = `${kw + u * (r.width - kw * 2)}px`;
  if (run && !attract) run.targetX = (u * 2 - 1) * HALF;
  startIfReady();
}
padbar.addEventListener("pointerdown", (e) => {
  initAudio();
  padbar.setPointerCapture(e.pointerId);
  padMove(e);
});
padbar.addEventListener("pointermove", (e) => {
  if (padbar.hasPointerCapture(e.pointerId)) padMove(e);
});
addEventListener("pointerdown", () => initAudio(), { capture: true });

function muteToggle() {
  initAudio();
  const m = toggleMute();
  $("mute").textContent = m ? "AUDIO OFF" : "AUDIO ON";
  $("mute").setAttribute("aria-pressed", String(m));
}
$("mute").textContent = isMuted() ? "AUDIO OFF" : "AUDIO ON";
$("mute").addEventListener("click", (e) => {
  muteToggle();
  (e.currentTarget as HTMLElement).blur();
});
function changeTeam(d: number) {
  team = (team + d + TEAMS.length) % TEAMS.length;
  try {
    localStorage.setItem("cp-team", String(team));
  } catch {
    /* niente */
  }
  initAudio();
  sfx.select();
  applyTeamCss();
  const el = $("team-name");
  el.classList.remove("swap");
  void el.offsetWidth;
  el.classList.add("swap");
  run.team = team;
  // la curva cambia maglia di colpo: pop e coriandoli
  for (let i = 0; i < run.n; i++) run.born[i] = run.t - 0.12 - Math.random() * 0.06;
  fx.confettiBurst(0, 2.5, -run.cd, 140, [TEAMS[team].a, TEAMS[team].b, 0xffd23a], 0.9);
  if (crowd) scene.remove(crowd.obj);
  crowd = stands(team, lv.enemyTeam);
  scene.add(crowd.obj);
}
$("team-prev").addEventListener("click", () => changeTeam(-1));
$("team-next").addEventListener("click", () => changeTeam(1));
$("play").addEventListener("click", startGame);
$("nick").addEventListener("submit", (e) => {
  e.preventDefault();
  startGame();
});
$("next").addEventListener("click", nextLevel);
$("retry").addEventListener("click", startGame);
$("menu").addEventListener("click", () => {
  toTitle();
});
$("resume").addEventListener("click", togglePause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "play") togglePause();
});

// ---------- loop ----------
let last = performance.now();
let clock = 0;
const STEP = 1 / 60;
function simulate(dt: number) {
  steer(dt);
  const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
  for (let k = 0; k < n; k++) {
    run.step(dt / n);
    for (const e of run.events) handle(e);
    run.events.length = 0;
  }
  checkMilestones();
  peakRun = Math.max(peakRun, run.n);
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const dt = now < slowUntil ? realDt * 0.3 : realDt;
  const paused = state === "pause" || FREEZE;
  if (!paused) {
    clock += dt;
    simulate(dt);
  }
  const pdt = paused ? 0 : dt;
  for (const g of gates) {
    if (g.t < 0) continue;
    g.t += pdt;
    const side = g.gate.used;
    g.panels.forEach((p, i) => {
      const m = p.material as THREE.MeshStandardMaterial;
      if (i === side) {
        p.scale.setScalar(1 + g.t * 1.5);
        m.opacity = Math.max(0, 0.5 - g.t * 1.6);
        g.texts[i].visible = g.t < 0.25;
      } else m.opacity = Math.max(0.12, 0.5 - g.t);
    });
  }
  for (const o of obs) updateObstacle(o);
  animateRef(pdt, clock);
  animateTitleRef(clock);
  drawFans(pdt, clock);
  fx.update(pdt);
  fans.uniforms.uTime.value = clock;
  // pubblico: più casino quando la curva è grande o quando succede qualcosa
  const b = beat();
  hypeLevel = Math.max(0.25 + Math.min(0.5, Math.sqrt(run.n) / 40), hypeLevel - pdt * 0.4);
  if (crowd) {
    crowd.uniforms.uTime.value = clock;
    crowd.uniforms.uHype.value = hypeLevel;
  }
  if (trk) trk.led.offset.x = (clock * 0.12) % 1;
  bloom.strength = 0.55 + Math.pow(1 - b, 6) * 0.15 * Math.min(1, run.n / 80);
  if (!attract) setCrowd(run.n, hypeLevel);
  placeCamera(realDt);
  updateLabels();
  updateQuiz(realDt);
  if (state !== "title") updateHud();
  composer.render();
}

addEventListener("resize", resize);
resize();
applyTeamCss();
document.fonts.load(`80px ${FONT}`).finally(() => {
  toTitle();
  if (qs.has("play") || BOT) startGame();
  // ?t=S: salta avanti S secondi (screenshot e test)
  const skip = Number(qs.get("t")) || 0;
  for (let i = 0; i < skip * 60; i++) {
    clock += STEP;
    simulate(STEP);
  }
  requestAnimationFrame(frame);
});

// per i test headless
(window as unknown as { cp: unknown }).cp = {
  get run() {
    return run;
  },
  get state() {
    return state;
  },
  startGame,
};
