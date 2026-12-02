// Audio tutto generato con Web Audio: grancassa da curva, coro (voci "oh" con formanti) che si allarga quando la
// folla cresce, ottoni, boato del pubblico, fischio dell'arbitro. Melodia originale.

let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let sfxBus: GainNode;
let roarG: GainNode;
let roarF: BiquadFilterNode;
let noiseBuf: AudioBuffer;
let muted = false;
try {
  muted = localStorage.getItem("cp-muted") === "1";
} catch {
  /* niente */
}

export const BPM = 128;
const SPB = 60 / BPM;
let level = 0; // 0 solo tamburi, 1 coro, 2 ottoni e piatti, 3 tutto
let crowdN = 1;
let playing = false;
let t0 = 0;
let nextBeat = 0;
let timer = 0;

export function initAudio() {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) nav.audioSession.type = "playback"; // iPhone: suona anche col silenzioso
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  comp.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(comp);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.32;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.6;
  sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // boato continuo del pubblico
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  roarF = ctx.createBiquadFilter();
  roarF.type = "bandpass";
  roarF.frequency.value = 700;
  roarF.Q.value = 0.6;
  roarG = ctx.createGain();
  roarG.gain.value = 0.02;
  src.connect(roarF).connect(roarG).connect(master);
  src.start();
  const s = ctx.createBufferSource();
  s.buffer = ctx.createBuffer(1, 1, 22050);
  s.connect(ctx.destination);
  s.start();
  if (playing) startClock();
}

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem("cp-muted", muted ? "1" : "0");
  } catch {
    /* niente */
  }
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.02);
  return muted;
}
export const isMuted = () => muted;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function tone(bus: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, attack = 0.006) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(bus: AudioNode, t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q = 0.7) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}

// ---------- strumenti ----------
function kick(t: number, v = 1) {
  tone(musicBus, "sine", 140, 42, t, 0.32, 0.95 * v);
  noise(musicBus, t, 0.03, 0.25 * v, "lowpass", 2000);
}
function bassDrum(t: number, v = 1) {
  // grancassa della curva: più lunga e rimbombante
  tone(musicBus, "sine", 95, 48, t, 0.55, 0.8 * v);
  tone(musicBus, "triangle", 190, 70, t, 0.12, 0.25 * v);
  noise(musicBus, t, 0.08, 0.2 * v, "lowpass", 600);
}
function snare(t: number, v = 1) {
  noise(musicBus, t, 0.16, 0.45 * v, "highpass", 1500);
  tone(musicBus, "triangle", 220, 160, t, 0.08, 0.2 * v);
}
function hat(t: number, v = 1) {
  noise(musicBus, t, 0.04, 0.16 * v, "highpass", 8000);
}
function clap(t: number) {
  for (let k = 0; k < 3; k++) noise(musicBus, t + k * 0.012, 0.09, 0.3, "bandpass", 1600, 1.2);
}

// voce "oh" del coro: tante seghe stonate tra loro, filtrate con le formanti della O
function voices(midi: number, t: number, dur: number, n: number, vol: number) {
  if (!ctx) return;
  const f1 = ctx.createBiquadFilter();
  f1.type = "bandpass";
  f1.frequency.value = 480;
  f1.Q.value = 3;
  const f2 = ctx.createBiquadFilter();
  f2.type = "bandpass";
  f2.frequency.value = 850;
  f2.Q.value = 4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.05);
  g.gain.setTargetAtTime(vol * 0.7, t + 0.08, 0.1);
  g.gain.setTargetAtTime(0.0001, t + dur * 0.85, 0.05);
  const mix = ctx.createGain();
  mix.gain.value = 1;
  mix.connect(f1).connect(g);
  mix.connect(f2).connect(g);
  g.connect(musicBus);
  for (let k = 0; k < n; k++) {
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    const oct = k % 3 === 2 ? 12 : k % 5 === 4 ? -12 : 0;
    o.frequency.value = hz(midi + oct) * (1 + (Math.random() - 0.5) * 0.022);
    o.detune.setValueAtTime(-40 + Math.random() * 20, t);
    o.detune.linearRampToValueAtTime(0, t + 0.06);
    const og = ctx.createGain();
    og.gain.value = 1 / Math.sqrt(n);
    o.connect(og).connect(mix);
    o.start(t);
    o.stop(t + dur + 0.3);
  }
}
function brass(midis: number[], t: number, dur: number, vol: number) {
  if (!ctx) return;
  const f = ctx.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(400, t);
  f.frequency.linearRampToValueAtTime(2600, t + 0.05);
  f.frequency.setTargetAtTime(900, t + 0.08, 0.12);
  f.Q.value = 2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.02);
  g.gain.setTargetAtTime(0.0001, t + dur, 0.06);
  f.connect(g).connect(musicBus);
  for (const m of midis)
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz(m);
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.4);
    }
}

// coro originale in La minore: 4 battute, una nota per battito (- = pausa, numero negativo = tenuta)
const CHANT = [57, 57, 60, 64, 62, 62, 60, 57, 55, 55, 57, 60, 64, 62, 60, -1];
const CHANT_B = [64, 64, 67, 69, 67, 64, 62, 64, 60, 60, 62, 64, 62, 60, 57, -1];
const BASS = [45, 45, 41, 41, 43, 43, 45, 45];
const STABS = [
  [57, 60, 64],
  [53, 57, 60],
  [55, 59, 62],
  [57, 60, 64],
];

function scheduleBeat(b: number, t: number) {
  const inBar = b % 4;
  const bar = Math.floor(b / 4);
  const phrase = Math.floor(b / 16) % 2;
  const L = level;
  // tamburi da curva: BUM . BUM BUM | BUM . BUM .
  bassDrum(t, 1);
  if (inBar === 2 || (inBar === 3 && bar % 2 === 0)) bassDrum(t + SPB * 0.5, 0.7);
  if (L >= 1 && (inBar === 1 || inBar === 3)) snare(t, 0.8);
  if (L >= 2) {
    hat(t + SPB * 0.5, 1);
    hat(t, 0.5);
    if (inBar === 0) kick(t, 0.8);
  }
  if (L >= 3) {
    if (inBar === 1 || inBar === 3) clap(t);
    tone(musicBus, "sawtooth", hz(BASS[bar % 8] - 12), hz(BASS[bar % 8] - 12), t, SPB * 0.9, 0.12);
  }
  // coro
  if (L >= 1) {
    const mel = phrase ? CHANT_B : CHANT;
    const m = mel[b % 16];
    if (m > 0) {
      const nv = Math.min(9, 2 + Math.floor(Math.log2(crowdN + 1)));
      voices(m, t, SPB * 0.95, nv, 0.05 + Math.min(0.1, crowdN / 4000));
    }
  }
  if (L >= 2 && (inBar === 1 || inBar === 3)) brass(STABS[bar % 4], t + SPB * 0.5, SPB * 0.32, 0.055);
}

function startClock() {
  if (!ctx) return;
  t0 = ctx.currentTime + 0.08;
  nextBeat = 0;
  clearInterval(timer);
  timer = window.setInterval(() => {
    if (!ctx || !playing) return;
    while (t0 + nextBeat * SPB < ctx.currentTime + 0.15) {
      scheduleBeat(nextBeat, t0 + nextBeat * SPB);
      nextBeat++;
    }
  }, 30);
}

export function musicOn() {
  playing = true;
  if (ctx) startClock();
}
export function musicOff() {
  playing = false;
  clearInterval(timer);
}

// fase del battito 0..1 (per luci e salti a tempo)
export function beat(): number {
  if (!ctx || !playing) return 0;
  const p = (ctx.currentTime - t0) / SPB;
  return p < 0 ? 0 : p % 1;
}

export function setCrowd(n: number, intensity: number) {
  crowdN = n;
  level = n >= 300 ? 3 : n >= 80 ? 2 : n >= 12 ? 1 : 0;
  if (!ctx) return;
  roarG.gain.setTargetAtTime(0.015 + Math.min(0.09, Math.sqrt(n) * 0.003) + intensity * 0.08, ctx.currentTime, 0.4);
  roarF.frequency.setTargetAtTime(600 + intensity * 500, ctx.currentTime, 0.3);
}

// boato improvviso del pubblico
export function roar(amount = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(sfxBus, t, 1.6 * amount + 0.4, 0.22 * amount, "bandpass", 900, 0.5);
  noise(sfxBus, t + 0.05, 1.2 * amount, 0.12 * amount, "bandpass", 1800, 0.8);
}

const now = () => (ctx ? ctx.currentTime : 0);
let lastPop = 0;
let lastPunch = 0;
let lastDie = 0;

export const sfx = {
  good(mult: boolean) {
    const t = now();
    const base = mult ? 72 : 67;
    [0, 4, 7, 12, 16].forEach((s, i) => tone(sfxBus, "square", hz(base + s), hz(base + s), t + i * 0.045, 0.14, 0.11));
    tone(sfxBus, "sine", hz(base + 24), hz(base + 31), t + 0.2, 0.3, 0.1);
    roar(mult ? 1.1 : 0.7);
  },
  bad() {
    const t = now();
    tone(sfxBus, "sawtooth", 330, 110, t, 0.5, 0.16);
    tone(sfxBus, "sawtooth", 247, 82, t + 0.08, 0.55, 0.12);
    noise(sfxBus, t, 0.8, 0.12, "bandpass", 400, 0.6); // "buuu" del pubblico
  },
  pop() {
    const t = now();
    if (t - lastPop < 0.025) return;
    lastPop = t;
    const f = 500 + Math.random() * 500;
    tone(sfxBus, "sine", f, f * 1.8, t, 0.07, 0.05);
  },
  punch() {
    const t = now();
    if (t - lastPunch < 0.045) return;
    lastPunch = t;
    tone(sfxBus, "sine", 120 + Math.random() * 40, 40, t, 0.14, 0.3);
    noise(sfxBus, t, 0.07, 0.25, "lowpass", 1400 + Math.random() * 800);
  },
  die() {
    const t = now();
    if (t - lastDie < 0.05) return;
    lastDie = t;
    const f = 700 + Math.random() * 300;
    tone(sfxBus, "square", f, f * 0.4, t, 0.12, 0.05);
  },
  bonk() {
    const t = now();
    tone(sfxBus, "sine", 200, 60, t, 0.2, 0.25);
    noise(sfxBus, t, 0.1, 0.2, "lowpass", 900);
  },
  whistle(n = 1) {
    if (!ctx) return;
    const t = now();
    for (let k = 0; k < n; k++) {
      const st = t + k * 0.32;
      const dur = n > 1 && k === n - 1 ? 0.7 : 0.24;
      const o = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 2900;
      lfo.frequency.value = 32;
      lg.gain.value = 160;
      lfo.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.13, st + 0.015);
      g.gain.setValueAtTime(0.13, st + dur - 0.03);
      g.gain.linearRampToValueAtTime(0.0001, st + dur);
      o.connect(g).connect(sfxBus);
      o.start(st);
      lfo.start(st);
      o.stop(st + dur + 0.05);
      lfo.stop(st + dur + 0.05);
    }
  },
  slam() {
    const t = now();
    tone(sfxBus, "sine", 80, 30, t, 0.6, 0.6);
    noise(sfxBus, t, 0.4, 0.35, "lowpass", 500);
  },
  horn() {
    // trombetta da stadio
    const t = now();
    for (const f of [466, 470]) tone(sfxBus, "sawtooth", f, f, t, 0.9, 0.06, 0.03);
    noise(sfxBus, t, 0.9, 0.04, "bandpass", 1200, 2);
  },
  step(i: number) {
    const t = now();
    const f = hz(60 + Math.min(i, 30) * 1.0);
    tone(sfxBus, "triangle", f, f * 1.02, t, 0.1, 0.12);
    tone(sfxBus, "square", f * 2, f * 2, t, 0.05, 0.03);
  },
  fanfare() {
    const t = now();
    brass([60, 64, 67], t, 0.18, 0.12);
    brass([62, 65, 69], t + 0.2, 0.18, 0.12);
    brass([64, 67, 72], t + 0.4, 0.7, 0.14);
    roar(1.6);
  },
  lose() {
    const t = now();
    [64, 63, 62].forEach((m, i) => tone(sfxBus, "sawtooth", hz(m), hz(m), t + i * 0.35, 0.32, 0.1));
    tone(sfxBus, "sawtooth", hz(61), hz(55), t + 1.05, 1.1, 0.12);
    noise(sfxBus, t, 1.4, 0.1, "bandpass", 350, 0.5);
  },
  boom() {
    const t = now();
    tone(sfxBus, "sine", 60, 28, t, 0.9, 0.5);
    noise(sfxBus, t, 1.2, 0.25, "lowpass", 300);
  },
  firework() {
    const t = now();
    noise(sfxBus, t, 0.5, 0.18, "highpass", 3000);
    tone(sfxBus, "sine", 110, 40, t, 0.3, 0.2);
  },
  select() {
    const t = now();
    tone(sfxBus, "square", 660, 990, t, 0.08, 0.06);
  },
};
