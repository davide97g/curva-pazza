// Espressioni per le porte: dato un valore intero e un livello di difficoltà (0 banale … 5 tosta), costruisce un
// conto che dà esattamente quel valore. Si scrive con ×, −, :, potenze in apice e parentesi.

const SUP: Record<number, string> = { 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸" };
const M = "−";

type R = () => number;
const ri = (r: R, a: number, b: number) => a + Math.floor(r() * (b - a + 1));

// a ± c scritto bene (c può essere negativo o zero)
function tail(c: number) {
  if (c === 0) return "";
  return c > 0 ? `+${c}` : `${M}${-c}`;
}
function factors(n: number, lo: number, hi: number): [number, number][] {
  const out: [number, number][] = [];
  for (let a = lo; a <= hi; a++) if (n % a === 0 && n / a >= lo && n / a <= hi) out.push([a, n / a]);
  return out;
}

type Tpl = (v: number, r: R) => string | null;

const T0: Tpl[] = [
  (v, r) => (v >= 2 ? (() => { const a = ri(r, 1, v - 1); return `${a}+${v - a}`; })() : null),
  (v, r) => { const b = ri(r, 1, 6); return `${v + b}${M}${b}`; },
];
const T1: Tpl[] = [
  (v, r) => { const f = factors(v, 2, 10); if (!f.length) return null; const [a, b] = f[Math.floor(r() * f.length)]; return `${a}×${b}`; },
  (v, r) => (v >= 6 ? (() => { const a = ri(r, 1, v - 4); const b = ri(r, 1, v - a - 1); return `${a}+${b}+${v - a - b}`; })() : null),
  (v, r) => { const b = ri(r, 3, 15); return `${v + b}${M}${b}`; },
];
const T2: Tpl[] = [
  (v, r) => { const a = ri(r, 3, 12); const b = ri(r, 3, 12); const c = v - a * b; return Math.abs(c) <= 30 && c !== 0 ? `${a}×${b}${tail(c)}` : null; },
  (v, r) => { const f = factors(v + ri(r, 1, 9), 3, 12); if (!f.length) return null; const [a, b] = f[Math.floor(r() * f.length)]; return `${a}×${b}${tail(v - a * b)}`; },
  (v, r) => { const c = ri(r, 2, 9); return `${v * c}:${c}`; },
];
const T3: Tpl[] = [
  (v, r) => { const a = ri(r, 3, 15); const c = v - a * a; return Math.abs(c) <= 25 && c !== 0 ? `${a}²${tail(c)}` : null; },
  (v, r) => { const f = factors(v, 2, 30).filter(([c]) => c <= 9); if (!f.length) return null; const [c, s] = f[Math.floor(r() * f.length)]; if (s < 3) return null; const a = ri(r, Math.max(1, Math.floor(s * 0.25)), Math.max(1, Math.ceil(s * 0.6))); return `(${a}+${s - a})×${c}`; },
  (v, r) => { const a = ri(r, 4, 12); const b = ri(r, 4, 12); const c = ri(r, 2, 6); const d = a * b - v; if (d <= 0 || d % c) return null; const e = d / c; return e >= 2 && e <= 12 ? `${a}×${b}${M}${c}×${e}` : null; },
];
const T4: Tpl[] = [
  (v, r) => { const b = ri(r, 2, 5); const k = b === 2 ? ri(r, 3, 8) : b === 3 ? ri(r, 2, 5) : ri(r, 2, 3); const p = Math.pow(b, k); const c = v - p; return Math.abs(c) <= 40 && c !== 0 ? `${b}${SUP[k]}${tail(c)}` : null; },
  (v, r) => { const c = ri(r, 3, 9); const s = Math.round((v + ri(r, 1, 12)) / c); if (s < 3) return null; const d = s * c - v; if (d <= 0) return null; const a = ri(r, Math.max(1, Math.floor(s * 0.25)), Math.max(1, Math.ceil(s * 0.6))); return `(${a}+${s - a})×${c}${M}${d}`; },
  (v, r) => { const a = ri(r, 5, 16); const b = ri(r, 2, a - 1); const d = a * a - b * b - v; return d === 0 ? `${a}²${M}${b}²` : Math.abs(d) <= 20 ? `${a}²${M}${b}²${tail(-d)}` : null; },
];
const T5: Tpl[] = [
  (v, r) => { const b = ri(r, 2, 4); const k = b === 2 ? ri(r, 5, 8) : b === 3 ? ri(r, 3, 5) : 3; const p = Math.pow(b, k); const d = p - v; if (d <= 1) return null; const f = factors(d, 2, 12); if (!f.length) return null; const [x, y] = f[Math.floor(r() * f.length)]; return `${b}${SUP[k]}${M}${x}×${y}`; },
  (v, r) => { const c = ri(r, 2, 6); const extra = ri(r, 2, 15); const base = (v - extra) * c; if (base <= 0) return null; const f = factors(base, 3, 30); if (!f.length) return null; const [a, b] = f[Math.floor(r() * f.length)]; return `${a}×${b}:${c}+${extra}`; },
  (v, r) => { const a = ri(r, 3, 12); const b = ri(r, 2, 9); const c = v - a * a - b * b; return Math.abs(c) <= 25 && c !== 0 ? `${a}²+${b}²${tail(c)}` : null; },
];
const TIERS = [T0, T1, T2, T3, T4, T5];

export function expr(v: number, tier: number, r: R): string {
  if (v < 0) {
    // valore negativo (tranello): a − b×c, oppure a − b
    for (let i = 0; i < 30; i++) {
      const a = ri(r, 2, 12);
      const f = factors(a - v, 2, 12);
      if (tier >= 3 && f.length) {
        const [b, c] = f[Math.floor(r() * f.length)];
        return `${a}${M}${b}×${c}`;
      }
      if (a - v > 0) return `${a}${M}${a - v}`;
    }
  }
  // conti leggibili in corsa: entro ~11 caratteri se si riesce, altrimenti il più corto trovato
  const maxLen = tier >= 4 ? 11 : 10;
  let best: string | null = null;
  for (let t = Math.min(5, tier); t >= 0; t--) {
    const pool = TIERS[t];
    for (let i = 0; i < 60; i++) {
      const s = pool[Math.floor(r() * pool.length)](v, r);
      if (!s || !check(s, v)) continue;
      if (s.length <= maxLen) return s;
      if (!best || s.length < best.length) best = s;
    }
    if (best) return best;
  }
  return String(v);
}

// controllo: l'espressione deve dare proprio v (evita errori nei modelli)
export function evaluate(s: string): number {
  const js = s
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/:/g, "/")
    .replace(/(\d+)([²³⁴⁵⁶⁷⁸])/g, (_, b, p) => `(${b}**${"²³⁴⁵⁶⁷⁸".indexOf(p) + 2})`);
  return Function(`return (${js})`)() as number;
}
function check(s: string, v: number) {
  try {
    return evaluate(s) === v;
  } catch {
    return false;
  }
}
