import * as THREE from "three";
import { HALF, STEP_D, STEP_H, STEPS, STAIR_HALF, stepMult, sym, type LevelDef, type Gate, type Obstacle } from "./level";
import { TEAMS } from "./fans";

// Stadio di notte: cielo, prato, spalti pieni (cartoncini animati nello shader), torri dei fari,
// pista con i LED a bordo, porte di vetro, ostacoli, gradoni finali e l'arbitro gigante.

export const FONT = '"Lilita One", system-ui, sans-serif';
const LEN = 720; // lunghezza dello stadio (il livello più lungo sta dentro)

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const css = (hex: number) => "#" + hex.toString(16).padStart(6, "0");

// ---------- cielo ----------
export function sky(): THREE.Object3D {
  const g = new THREE.SphereGeometry(500, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {},
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        float y = vP.y;
        vec3 top = vec3(0.012, 0.016, 0.06);
        vec3 mid = vec3(0.05, 0.04, 0.16);
        vec3 hor = vec3(0.32, 0.12, 0.30);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.18, y));
        c = mix(c, top, smoothstep(0.18, 0.7, y));
        // stelle
        vec2 g = floor(vec2(atan(vP.z, vP.x) * 180.0, y * 160.0));
        float s = step(0.996, h(g)) * smoothstep(0.1, 0.4, y);
        c += vec3(s) * 0.9;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const s = new THREE.Mesh(g, m);
  s.renderOrder = -10;
  return s;
}

// ---------- prato e pista d'atletica ----------
export function pitch(): THREE.Object3D {
  const grp = new THREE.Group();
  const tex = canvasTex(64, 512, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? "#2f8f3a" : "#3aa647";
      c.fillRect(0, i * 64, 64, 64);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, LEN / 48);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(34, LEN), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  g.rotation.x = -Math.PI / 2;
  g.position.set(0, -0.8, -LEN / 2 + 60);
  g.receiveShadow = true;
  grp.add(g);
  // righe bianche del campo ai lati
  const lineM = new THREE.MeshBasicMaterial({ color: 0xe8f0e0 });
  for (const s of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.25, LEN), lineM);
    l.rotation.x = -Math.PI / 2;
    l.position.set(s * 15.5, -0.79, -LEN / 2 + 60);
    grp.add(l);
  }
  // pista d'atletica rossa fino agli spalti
  const tr = new THREE.Mesh(new THREE.PlaneGeometry(12, LEN), new THREE.MeshStandardMaterial({ color: 0xa8382c, roughness: 0.85 }));
  for (const s of [-1, 1]) {
    const m = tr.clone();
    m.rotation.x = -Math.PI / 2;
    m.position.set(s * 23, -0.8, -LEN / 2 + 60);
    m.receiveShadow = true;
    grp.add(m);
  }
  return grp;
}

// ---------- spalti: gradinate + tifosi a cartoncino che saltano ----------
export type Crowd = { obj: THREE.Object3D; uniforms: { uTime: { value: number }; uHype: { value: number } } };
export function stands(homeTeam: number, awayTeam: number): Crowd {
  const grp = new THREE.Group();
  const ROWS = 16;
  const RD = 1.25;
  const RH = 0.62;
  const X0 = 29.5;
  const concrete = new THREE.MeshStandardMaterial({ color: 0x3a3f52, roughness: 0.85 });
  const stepGeo = new THREE.BoxGeometry(RD, RH, LEN);
  for (const s of [-1, 1]) {
    for (let r = 0; r < ROWS; r++) {
      const b = new THREE.Mesh(stepGeo, concrete);
      b.scale.y = r + 1;
      b.position.set(s * (X0 + r * RD), -0.8 + ((r + 1) * RH) / 2, -LEN / 2 + 60);
      grp.add(b);
    }
    // muro di fondo con la fascia del tetto
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 14, LEN), new THREE.MeshStandardMaterial({ color: 0x1b1e2c, roughness: 0.9 }));
    wall.position.set(s * (X0 + ROWS * RD + 0.5), -0.8 + 7, -LEN / 2 + 60);
    grp.add(wall);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14, 0.6, LEN), new THREE.MeshStandardMaterial({ color: 0x151826, roughness: 0.8 }));
    roof.position.set(s * (X0 + ROWS * RD - 4), 13.5, -LEN / 2 + 60);
    grp.add(roof);
    // striscia di luci sotto il tetto
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, LEN), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.4) }));
    strip.position.set(s * (X0 + ROWS * RD - 10.8), 13.1, -LEN / 2 + 60);
    grp.add(strip);
    // cartellone pubblicitario basso, davanti agli spalti
    const adv = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, LEN), new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0x1a2a6a, emissiveIntensity: 1 }));
    adv.position.set(s * (X0 - 2.2), -0.3, -LEN / 2 + 60);
    grp.add(adv);
  }

  // tifosi: un quadratino ciascuno, il disegno (testa + busto, braccia su) lo fa lo shader
  const COLS = Math.floor(LEN / 0.62);
  const per = ROWS * COLS;
  const n = per * 2;
  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(0.78, 1.2);
  base.translate(0, 0.6, 0);
  geo.index = base.index;
  geo.attributes.position = base.attributes.position;
  geo.attributes.uv = base.attributes.uv;
  const off = new Float32Array(n * 4); // x, y, z, lato
  const col = new Float32Array(n * 3);
  const A = [new THREE.Color(TEAMS[homeTeam].a), new THREE.Color(TEAMS[homeTeam].b)];
  const B = [new THREE.Color(TEAMS[awayTeam].a), new THREE.Color(TEAMS[awayTeam].b)];
  const rnd = (i: number) => Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1;
  let k = 0;
  for (const s of [-1, 1]) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = k;
        const z = 60 - c * 0.62 - (r % 2) * 0.31;
        off[i * 4] = s * (X0 + r * RD - 0.2);
        off[i * 4 + 1] = -0.8 + (r + 1) * RH;
        off[i * 4 + 2] = z;
        off[i * 4 + 3] = s;
        // a blocchi: coreografia a strisce sui due colori, qualche maglia a caso
        const pal = s < 0 ? A : B;
        const band = Math.floor((60 - z) / 9 + r / 5) % 2;
        const cc = rnd(i) < 0.12 ? new THREE.Color().setHSL(rnd(i + 3), 0.6, 0.55) : pal[band];
        col[i * 3] = cc.r;
        col[i * 3 + 1] = cc.g;
        col[i * 3 + 2] = cc.b;
        k++;
      }
    }
  }
  geo.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 4));
  geo.setAttribute("aCol", new THREE.InstancedBufferAttribute(col, 3));
  geo.instanceCount = n;
  const uniforms = { uTime: { value: 0 }, uHype: { value: 0.3 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsLib.fog, ...uniforms },
    fog: true,
    side: THREE.DoubleSide,
    vertexShader: `attribute vec4 aOff; attribute vec3 aCol;
      uniform float uTime; uniform float uHype;
      varying vec2 vUv; varying vec3 vCol; varying float vFlash; varying float vUp;
      #include <fog_pars_vertex>
      float h(float x){ return fract(sin(x * 91.345) * 47453.5453); }
      void main(){
        float id = float(gl_InstanceID);
        float ph = h(id) * 6.283;
        float jump = max(0.0, sin(uTime * (6.0 + h(id + 1.0) * 3.0) + ph)) * (0.08 + uHype * 0.32);
        vUp = step(0.55 - uHype * 0.5, h(id + 7.0));
        // il cartoncino guarda la pista
        vec3 p = vec3(0.0, position.y + jump, position.x * -aOff.w);
        vec4 mvPosition = modelViewMatrix * vec4(aOff.xyz + p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        vUv = uv; vCol = aCol;
        // flash delle foto
        float slot = floor(uTime * 7.0 + h(id + 2.0) * 50.0);
        vFlash = step(0.9985, h(id * 1.37 + slot));
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vCol; varying float vFlash; varying float vUp;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec2 p = vUv * vec2(0.62, 0.95); // disegno in unità del cartoncino originale
        float head = length(p - vec2(0.31, 0.72)) - 0.13;
        vec2 q = p - vec2(0.31, 0.3);
        float body = length(max(abs(q) - vec2(0.13, 0.18), 0.0)) - 0.08;
        // braccia alzate (sciarpa tesa) per una parte del pubblico
        vec2 a = p - vec2(0.31, 0.62);
        float arms = vUp > 0.5 ? length(max(abs(a) - vec2(0.27, 0.035), 0.0)) - 0.02 : 1.0;
        float d = min(min(head, body), arms);
        if (d > 0.0) discard;
        vec3 c = head < 0.0 ? vec3(0.95, 0.75, 0.6) : vCol;
        if (arms < 0.0 && body > 0.0 && head > 0.0) c = vCol * 1.1;
        c *= 0.8;
        c += vFlash * vec3(6.0);
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  grp.add(mesh);
  return { obj: grp, uniforms };
}

// ---------- torri dei fari ----------
export function floodlights(): THREE.Object3D {
  const grp = new THREE.Group();
  const glowTex = canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(255,245,220,0.55)");
    g.addColorStop(1, "rgba(255,240,200,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const glowM = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff4dd, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
  const poleM = new THREE.MeshStandardMaterial({ color: 0x2a2e3e, roughness: 0.6, metalness: 0.4 });
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.8, 4.2) });
  const frameM = new THREE.MeshStandardMaterial({ color: 0x1a1d29, roughness: 0.5 });
  const beamTex = canvasTex(4, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "rgba(255,250,230,0.0)");
    g.addColorStop(0.15, "rgba(255,250,230,0.10)");
    g.addColorStop(1, "rgba(255,250,230,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 128);
  });
  const beamM = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  for (let z = 30; z > -LEN + 60; z -= 90) {
    for (const s of [-1, 1]) {
      const t = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 40, 8), poleM);
      pole.position.y = 19;
      t.add(pole);
      const panel = new THREE.Group();
      const fr = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 0.6), frameM);
      panel.add(fr);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 3; j++) {
          const l = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.1, 0.2), lampM);
          l.position.set(-3.3 + i * 2.2, -1.4 + j * 1.4, 0.35);
          panel.add(l);
        }
      const glow = new THREE.Sprite(glowM);
      glow.scale.set(30, 22, 1);
      glow.position.z = 1.5;
      panel.add(glow);
      panel.position.y = 40;
      panel.rotation.y = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      panel.rotation.x = 0;
      panel.rotateX(0.5);
      t.add(panel);
      // cono di luce che scende verso il campo
      const beam = new THREE.Mesh(new THREE.ConeGeometry(14, 46, 24, 1, true), beamM);
      beam.position.set(-s * 14, 22, 0);
      beam.rotation.z = -s * 0.62;
      t.add(beam);
      t.position.set(s * 52, -0.8, z);
      grp.add(t);
    }
  }
  return grp;
}

// ---------- pista del livello ----------
export function ledTexture(team: number) {
  const t = canvasTex(2048, 64, (c) => {
    c.fillStyle = "#05060c";
    c.fillRect(0, 0, 2048, 64);
    const words = ["CURVA PAZZA", "★", "NON MOLLARE MAI", "★", "TUTTI IN PIEDI", "★", "SALTA CON NOI", "★", "FORZA " + TEAMS[team].name.toUpperCase(), "★"];
    c.font = `44px ${FONT}`;
    c.textBaseline = "middle";
    let x = 20;
    let i = 0;
    while (x < 2048) {
      const w = words[i % words.length];
      c.fillStyle = i % 4 === 0 ? css(TEAMS[team].a) : i % 2 ? "#ffd23a" : "#ffffff";
      c.fillText(w, x, 34);
      x += c.measureText(w).width + 36;
      i++;
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export type Track = { obj: THREE.Object3D; led: THREE.Texture; dispose: () => void };
export function track(lv: LevelDef, team: number): Track {
  const grp = new THREE.Group();
  const len = lv.finish + 40;
  const z0 = 30;
  const lane = canvasTex(256, 256, (c) => {
    c.fillStyle = "#26304f";
    c.fillRect(0, 0, 256, 256);
    // grana
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    c.fillStyle = "#b9c1dc";
    c.fillRect(0, 0, 10, 256);
    c.fillRect(246, 0, 10, 256);
    c.fillStyle = "rgba(233,238,252,0.55)";
    c.fillRect(124, 20, 8, 100);
    c.fillRect(124, 148, 8, 100);
  });
  lane.wrapS = lane.wrapT = THREE.RepeatWrapping;
  lane.repeat.set(1, len / 9);
  const top = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.8, len), [
    new THREE.MeshStandardMaterial({ color: 0x1b2238 }),
    new THREE.MeshStandardMaterial({ color: 0x1b2238 }),
    new THREE.MeshStandardMaterial({ map: lane, roughness: 0.55, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x1b2238 }),
    new THREE.MeshStandardMaterial({ color: 0x1b2238 }),
    new THREE.MeshStandardMaterial({ color: 0x1b2238 }),
  ]);
  top.position.set(0, -0.4, z0 - len / 2);
  top.receiveShadow = true;
  grp.add(top);
  // bordi LED
  const led = ledTexture(team);
  led.repeat.set(len / 22, 1);
  const ledM = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 1.6, roughness: 0.4 });
  const capM = new THREE.MeshStandardMaterial({ color: 0x0d1020, roughness: 0.4, metalness: 0.5 });
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, len), capM);
    w.position.set(s * (HALF + 0.11), 0.25, z0 - len / 2);
    grp.add(w);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.4), ledM);
    p.rotation.y = (s * Math.PI) / 2;
    p.position.set(s * (HALF + 0.23), 0.25, z0 - len / 2);
    grp.add(p);
    const p2 = p.clone();
    p2.rotation.y = (-s * Math.PI) / 2;
    p2.position.x = s * (HALF - 0.005);
    p2.scale.y = 0.6;
    p2.position.y = 0.32;
    grp.add(p2);
  }
  // linea di partenza e traguardo a scacchi
  const checker = canvasTex(256, 32, (c) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 2; j++) {
        c.fillStyle = (i + j) % 2 ? "#111" : "#fff";
        c.fillRect(i * 16, j * 16, 16, 16);
      }
  });
  const fin = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 1.2), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.5 }));
  fin.rotation.x = -Math.PI / 2;
  fin.position.set(0, 0.012, -lv.finish);
  grp.add(fin);
  // arco del traguardo
  const arch = finishArch(team);
  arch.position.z = -lv.finish;
  grp.add(arch);
  grp.add(stairs(lv, team));
  return {
    obj: grp,
    led,
    dispose: () =>
      grp.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      }),
  };
}

function finishArch(team: number) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: TEAMS[team].a, roughness: 0.3 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 5, 12), m);
    p.position.set(s * (HALF + 0.4), 2.5, 0);
    g.add(p);
  }
  const banner = canvasTex(1024, 160, (c) => {
    c.fillStyle = css(TEAMS[team].a);
    c.fillRect(0, 0, 1024, 160);
    c.fillStyle = "#fff";
    c.font = `110px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("TRAGUARDO", 512, 86);
  });
  const b = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 + 1.2, 1.3, 0.3), [m, m, m, m, new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.35 }), m]);
  b.position.y = 5;
  g.add(b);
  return g;
}

// gradoni finali: ogni gradino ha il suo moltiplicatore
function stairs(lv: LevelDef, team: number): THREE.Object3D {
  const g = new THREE.Group();
  const start = lv.finish + 6;
  const W = STAIR_HALF * 2 + 0.6;
  const cols = [new THREE.Color(TEAMS[team].a), new THREE.Color(0xc4c8da)];
  // runway che allarga la pista fino ai gradoni
  const pad = new THREE.Mesh(new THREE.BoxGeometry(W, 0.8, 7), new THREE.MeshStandardMaterial({ color: 0x26304f, roughness: 0.6 }));
  pad.position.set(0, -0.4, -(lv.finish + 2.6));
  pad.receiveShadow = true;
  g.add(pad);
  const labels = canvasTex(256, 64 * STEPS, (c) => {
    c.font = `46px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let i = 0; i < STEPS; i++) {
      c.fillStyle = i % 2 ? "#26304f" : "#ffffff";
      c.fillText("×" + stepMult(i).toString().replace(".", ","), 128, (STEPS - 1 - i) * 64 + 34);
    }
  });
  for (let i = 0; i < STEPS; i++) {
    const h = (i + 1) * STEP_H;
    const m = new THREE.MeshStandardMaterial({ color: cols[i % 2], roughness: 0.4 });
    const step = new THREE.Mesh(new THREE.BoxGeometry(W, h + 0.8, STEP_D), m);
    step.position.set(0, (h - 0.8) / 2, -(start + i * STEP_D + STEP_D / 2));
    step.receiveShadow = true;
    step.castShadow = false;
    g.add(step);
    // targhetta del moltiplicatore sull'alzata
    const t = labels.clone();
    t.needsUpdate = true;
    t.repeat.set(1, 1 / STEPS);
    t.offset.set(0, i / STEPS);
    const lm = new THREE.MeshBasicMaterial({ map: t, transparent: true, color: i > 20 ? 0xffd23a : 0xffffff });
    const l = new THREE.Mesh(new THREE.PlaneGeometry(1.6, STEP_H * 0.85), lm);
    l.position.set(0, h - STEP_H / 2, -(start + i * STEP_D) + 0.01);
    g.add(l);
  }
  // terrazza in cima e muro con lo striscione
  const topH = STEPS * STEP_H;
  const terr = new THREE.Mesh(new THREE.BoxGeometry(W, topH + 0.8, 16), new THREE.MeshStandardMaterial({ color: 0x2b3150 }));
  terr.position.set(0, (topH - 0.8) / 2, -(start + STEPS * STEP_D + 8));
  g.add(terr);
  const sTex = canvasTex(1024, 256, (c) => {
    c.fillStyle = "#0c0e1a";
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = css(TEAMS[team].a);
    c.fillRect(0, 0, 1024, 24);
    c.fillRect(0, 232, 1024, 24);
    c.font = `150px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#fff";
    c.fillText("CURVA PAZZA", 512, 136);
  });
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 10, (W + 10) / 4),
    new THREE.MeshStandardMaterial({ map: sTex, emissive: 0xffffff, emissiveMap: sTex, emissiveIntensity: 0.55 }),
  );
  wall.position.set(0, topH + (W + 10) / 8 + 0.5, -(start + STEPS * STEP_D + 14));
  g.add(wall);
  return g;
}

// ---------- porte ----------
const gateTexCache = new Map<string, THREE.Texture>();
// porta: segno in un tondo a sinistra, il conto grande accanto (si adatta alla larghezza)
function gateText(sign: string, body: string) {
  const key = sign + "|" + body;
  const hit = gateTexCache.get(key);
  if (hit) return hit;
  const t = canvasTex(512, 256, (c) => {
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.lineJoin = "round";
    // segno
    c.fillStyle = "rgba(10,12,30,0.75)";
    c.beginPath();
    c.arc(62, 128, 50, 0, Math.PI * 2);
    c.fill();
    c.font = `92px ${FONT}`;
    c.fillStyle = "#ffffff";
    c.fillText(sign, 62, 134);
    // conto
    let size = 170;
    c.font = `${size}px ${FONT}`;
    const w = c.measureText(body).width;
    if (w > 370) size = Math.floor((size * 370) / w);
    c.font = `${size}px ${FONT}`;
    c.lineWidth = Math.max(8, size / 10);
    c.strokeStyle = "rgba(10,12,30,0.85)";
    c.strokeText(body, 312, 140);
    c.fillStyle = "#ffffff";
    c.fillText(body, 312, 140);
  });
  gateTexCache.set(key, t);
  return t;
}

export type GateView = { gate: Gate; grp: THREE.Group; panels: THREE.Mesh[]; texts: THREE.Mesh[]; t: number };
export function gateView(g: Gate): GateView {
  const grp = new THREE.Group();
  const panels: THREE.Mesh[] = [];
  const texts: THREE.Mesh[] = [];
  const postM = new THREE.MeshStandardMaterial({ color: 0xe9eefc, roughness: 0.25, metalness: 0.3 });
  for (let s = 0; s < 2; s++) {
    const o = g.opts[s];
    const c = 0x8a5cff; // neutro: buona o cattiva si scopre solo passando
    const pm = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, transparent: true, opacity: 0.5, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide });
    const w = HALF - 0.12;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.5), pm);
    const cx = (s === 0 ? -1 : 1) * (HALF / 2);
    p.position.set(cx, 1.45, 0);
    grp.add(p);
    panels.push(p);
    const tm = new THREE.MeshBasicMaterial({ map: gateText(sym(o), o.expr ?? String(o.v)), transparent: true, depthWrite: false, color: new THREE.Color(1.6, 1.6, 1.6) });
    const tx = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.95, w * 0.475), tm);
    tx.position.set(cx, 1.5, 0.05);
    grp.add(tx);
    texts.push(tx);
    // barra luminosa in cima
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3) }));
    bar.position.set(cx, 2.75, 0);
    grp.add(bar);
  }
  for (const x of [-HALF, 0, HALF]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.9, 10), postM);
    post.position.set(x, 1.45, 0);
    grp.add(post);
  }
  grp.position.z = -g.d;
  return { gate: g, grp, panels, texts, t: -1 };
}

// ---------- ostacoli ----------
const hazardTex = () =>
  canvasTex(256, 64, (c) => {
    c.fillStyle = "#ffd23a";
    c.fillRect(0, 0, 256, 64);
    c.fillStyle = "#15151a";
    for (let i = -2; i < 12; i++) {
      c.beginPath();
      c.moveTo(i * 32, 64);
      c.lineTo(i * 32 + 16, 64);
      c.lineTo(i * 32 + 48, 0);
      c.lineTo(i * 32 + 32, 0);
      c.fill();
    }
  });

export type ObsView = { o: Obstacle; grp: THREE.Group; mover: THREE.Object3D };
export function obstacleView(o: Obstacle): ObsView {
  const grp = new THREE.Group();
  let mover: THREE.Object3D = grp;
  if (o.kind === "spin") {
    // tornello gigante: perno al centro, sbarra imbottita che gira
    const tex = hazardTex();
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(4, 1);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.4, 20), new THREE.MeshStandardMaterial({ color: 0x20232f, metalness: 0.5, roughness: 0.4 }));
    base.position.y = 0.2;
    grp.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.5, 16), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
    pole.position.y = 0.75;
    grp.add(pole);
    const arm = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, o.len * 2, 6, 14), new THREE.MeshStandardMaterial({ color: 0xff3b3b, roughness: 0.3, emissive: 0x550000 }));
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 0.55;
    bar.castShadow = true;
    arm.add(bar);
    // fasce bianche sulla sbarra
    for (let i = -3; i <= 3; i++) {
      if (!i) continue;
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.22, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
      r.rotation.z = Math.PI / 2;
      r.position.set((i / 3.4) * o.len, 0.55, 0);
      arm.add(r);
    }
    // lampeggianti alle punte
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.2, 0.3) }));
      l.position.set(s * (o.len + 0.2), 0.55, 0);
      arm.add(l);
    }
    grp.add(arm);
    mover = arm;
    grp.position.set(o.x, 0, -o.d);
  } else if (o.kind === "slide") {
    // transenna su ruote che scorre da un lato all'altro
    const tex = hazardTex();
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(o.len / 1.5, 1);
    const b = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(o.len, 0.9, 0.24), [
      new THREE.MeshStandardMaterial({ color: 0x20232f }),
      new THREE.MeshStandardMaterial({ color: 0x20232f }),
      new THREE.MeshStandardMaterial({ color: 0x20232f }),
      new THREE.MeshStandardMaterial({ color: 0x20232f }),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, emissive: 0x332200 }),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }),
    ]);
    panel.position.y = 0.75;
    panel.castShadow = true;
    b.add(panel);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: 0x9aa3b8, metalness: 0.6, roughness: 0.3 }));
      leg.position.set(s * (o.len / 2 - 0.2), 0.25, 0);
      b.add(leg);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.6, 0.2) }));
      lamp.position.set(s * (o.len / 2 - 0.2), 1.3, 0);
      b.add(lamp);
    }
    grp.add(b);
    mover = b;
    // binario
    const rail = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.04, 0.5), new THREE.MeshStandardMaterial({ color: 0x0c0e18, metalness: 0.6, roughness: 0.3 }));
    rail.position.y = 0.02;
    grp.add(rail);
    grp.position.set(0, 0, -o.d);
  } else {
    // pallone gigante che rotola contro la folla
    const tex = canvasTex(512, 256, (c) => {
      c.fillStyle = "#f6f6f2";
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = "#15151a";
      const spots: [number, number, number][] = [
        [64, 128, 30], [192, 70, 26], [192, 190, 26], [320, 128, 30], [448, 70, 26], [448, 190, 26], [0, 128, 30], [512, 128, 30],
        [128, 18, 22], [384, 18, 22], [128, 238, 22], [384, 238, 22],
      ];
      for (const [x, y, r] of spots) {
        c.beginPath();
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
          c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.9);
        }
        c.fill();
      }
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(o.len, 32, 20), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 }));
    ball.castShadow = true;
    grp.add(ball);
    mover = ball;
    grp.visible = false;
  }
  return { o, grp, mover };
}
export function updateObstacle(v: ObsView) {
  const o = v.o;
  if (o.kind === "spin") v.mover.rotation.y = o.ang;
  else if (o.kind === "slide") v.mover.position.x = o.bx;
  else {
    v.grp.visible = o.live && !o.gone;
    v.grp.position.set(o.bx, o.len, -o.bd);
    v.mover.rotation.x = -o.ang;
  }
}

// ---------- l'arbitro gigante ----------
export type Ref = { grp: THREE.Group; armR: THREE.Group; armL: THREE.Group; body: THREE.Group; mats: THREE.MeshStandardMaterial[] };
export function referee(): Ref {
  const grp = new THREE.Group();
  const body = new THREE.Group();
  grp.add(body);
  const mats: THREE.MeshStandardMaterial[] = [];
  const mk = (c: number, r = 0.35) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, emissive: 0x000000 });
    mats.push(m);
    return m;
  };
  const black = mk(0x16161c, 0.3);
  const skin = mk(0xf0b48c, 0.45);
  const white = mk(0xf4f4f6, 0.3);
  const red = mk(0xff1f2d, 0.25);
  const yellow = mk(0xffd400, 0.3);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const me = new THREE.Mesh(geo, m);
    me.position.set(x, y, z);
    me.castShadow = true;
    parent.add(me);
    return me;
  };
  // gambe, calzettoni, scarpe
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.13, 0.35, 4, 10), black, s * 0.17, 0.32, 0);
    add(new THREE.CylinderGeometry(0.135, 0.135, 0.08, 12), white, s * 0.17, 0.42, 0);
    add(new THREE.SphereGeometry(0.16, 12, 8).scale(1, 0.6, 1.5), black, s * 0.17, 0.06, 0.06);
  }
  // pancione con colletto bianco
  add(new THREE.SphereGeometry(0.46, 24, 18).scale(1, 1.05, 0.9), black, 0, 0.98, 0);
  add(new THREE.TorusGeometry(0.2, 0.05, 8, 20).rotateX(Math.PI / 2), white, 0, 1.42, 0);
  // taschino col giallo
  add(new THREE.BoxGeometry(0.14, 0.2, 0.03), yellow, -0.2, 1.12, 0.41).rotation.x = -0.25;
  // testa pelata, baffoni, sopracciglia arrabbiate, occhi
  const head = new THREE.Group();
  head.position.set(0, 1.72, 0);
  body.add(head);
  add(new THREE.SphereGeometry(0.33, 24, 18), skin, 0, 0, 0, head);
  add(new THREE.SphereGeometry(0.338, 20, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.3), mk(0x2b1d14, 0.6), 0, 0, 0, head);
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.06, 10, 8), white, s * 0.12, 0.06, 0.28, head);
    add(new THREE.SphereGeometry(0.032, 8, 6), black, s * 0.12, 0.05, 0.33, head);
    const brow = add(new THREE.BoxGeometry(0.16, 0.045, 0.05), black, s * 0.12, 0.16, 0.3, head);
    brow.rotation.z = s * 0.4;
    const st = add(new THREE.CapsuleGeometry(0.045, 0.12, 4, 8), mk(0x2b1d14, 0.6), s * 0.09, -0.1, 0.3, head);
    st.rotation.z = s * 1.2;
  }
  add(new THREE.SphereGeometry(0.06, 10, 8), mk(0xe08870, 0.4), 0, -0.02, 0.33, head);
  // fischietto
  add(new THREE.CapsuleGeometry(0.035, 0.08, 4, 8).rotateX(Math.PI / 2), mk(0xc0c4cc, 0.15), 0, -0.19, 0.34, head);
  // braccio destro col cartellino rosso
  const armR = new THREE.Group();
  armR.position.set(0.46, 1.32, 0);
  body.add(armR);
  add(new THREE.CapsuleGeometry(0.11, 0.42, 4, 10), black, 0.05, -0.28, 0, armR);
  add(new THREE.SphereGeometry(0.11, 10, 8), skin, 0.06, -0.58, 0, armR);
  const card = add(new THREE.BoxGeometry(0.22, 0.32, 0.03), red, 0.06, -0.8, 0.05, armR);
  card.rotation.x = 0.2;
  const armL = new THREE.Group();
  armL.position.set(-0.46, 1.32, 0);
  body.add(armL);
  add(new THREE.CapsuleGeometry(0.11, 0.42, 4, 10), black, -0.05, -0.28, 0, armL);
  add(new THREE.SphereGeometry(0.11, 10, 8), skin, -0.06, -0.58, 0, armL);
  grp.scale.setScalar(3.6); // il modello guarda già verso +z, cioè verso la folla che arriva
  return { grp, armR, armL, body, mats };
}

export { STEP_D, STEP_H };
