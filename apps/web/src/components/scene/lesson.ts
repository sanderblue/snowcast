import { quality, toC, wetBulbC, type Quality } from "@snow/shared";

/**
 * The "How it works" lesson: a teaching model of a backyard snow gun, drawn on two canvases over SVG scenery.
 * The big one is the whole spray: three mist nozzles throw water drops, the nucleator throws ice seeds, a drop starts
 * to freeze when it meets ice, and what lands builds a pile or a puddle. The small one is a close-up of single drops.
 * It shows the idea, not real physics. The hero scene's engine (engine.ts) is a different model, 1,000 sprites in
 * perspective; this one is thousands of flat specks with freezing, so the two share only how they are run.
 */

export const W = 640, H = 440;
/** Height of the close-up in its own units; its width follows the canvas. */
export const MH = 190;
/** Where each mist nozzle joins the mast. */
export const NOZ_Y = [170, 215, 260];

/** Water into the nucleator: none, a trickle (right), or too much. */
export type Mix = "shut" | "right" | "water";
export type Setup = { tempC: number; rh: number; waterOn: boolean; airOn: boolean; mix: Mix };
export type Key = "off" | "rain" | "seedless" | "aironly" | "heavy" | "powder" | "good" | "wet";
/** What a setup produces. `fk` is what a drop freezes into: 1 snow, 2 wet snow, 3 ice pellet. */
export type Outcome = {
  key: Key; q: Quality; wbC: number;
  /** Share of drops that freeze at all, how likely contact with ice starts it, and the age range when the rest give in. */
  frac: number; fk: 1 | 2 | 3; rate: number; t0: number; t1: number;
  /** How long ice takes to cross a drop once it starts (1 = cold and dry). */
  slow: number;
};

export function outcome(s: Setup): Outcome {
  const wbC = wetBulbC(s.tempC, s.rh), q = quality(wbC);
  const mk = (key: Key, frac = 0, fk: 1 | 2 | 3 = 1, rate = 0, t0 = 0, t1 = 0): Outcome =>
    ({ key, q, wbC, frac, fk, rate, t0, t1, slow: key === "good" ? 1.7 : key === "wet" || key === "heavy" ? 3.6 : 1 });
  if (!s.waterOn) return mk("off");
  if (q === 3) return mk("rain");
  // Without seeds a few drops still freeze on their own, more of them in colder air.
  const pel = q === 0 ? 0.35 : 0.15;
  if (!s.airOn) return mk("seedless", pel, 3, 0, 170, 130);
  if (s.mix === "shut") return mk("aironly", pel, 3, 0, 170, 130);
  if (s.mix === "water") return mk("heavy", q === 0 ? 0.6 : 0.45, 2, 0.015, 200, 140);
  if (q === 0) return mk("powder", 1, 1, 0.09, 120, 80);
  if (q === 1) return mk("good", 0.95, 1, 0.05, 160, 100);
  return mk("wet", 0.8, 2, 0.02, 210, 130);
}

if (process.env.NODE_ENV !== "production") {
  const k = (tF: number, over: Partial<Setup> = {}) => outcome({ tempC: toC(tF), rh: 50, waterOn: true, airOn: true, mix: "right", ...over }).key;
  console.assert(
    k(22) === "powder" && k(27) === "good" && k(31) === "wet" && k(40) === "rain" && k(22, { airOn: false }) === "seedless"
      && k(22, { mix: "shut" }) === "aironly" && k(22, { mix: "water" }) === "heavy" && k(22, { waterOn: false }) === "off",
    "lesson outcomes drifted",
  );
}

// Scene geometry, in the SVG's units. G is the ground; the pile and puddle are heights in COLS columns; the ice and
// fog grids are GC-unit cells.
const G = 400, COLS = 128, CW = W / COLS, GC = 16, GW = W / GC, GH = Math.ceil(H / GC);
const NA = (-25 * Math.PI) / 180, SA = (-38 * Math.PI) / 180, TAU = Math.PI * 2;
const TIPS = NOZ_Y.map((y) => [130 + 46 * Math.cos(NA), y + 46 * Math.sin(NA)]);
const SEED = [130 + 43 * Math.cos(SA), 312 + 43 * Math.sin(SA)];

// a: age in steps. k: drag. vt: fall speed. ph: a random phase, so no two move alike.
type Drop = {
  x: number; y: number; vx: number; vy: number; k: number; vt: number; a: number; ph: number;
  /** Age at which it freezes without help (1e9: never), what it freezes into, what it is now (0: liquid), when it began, how long it takes. */
  at: number; fk: number; f: number; ft: number; fd: number;
  /** Size, and which of three depths it is drawn at. */
  z: number; b: number;
};
/** An ice seed from the nucleator, or (`haze`) a speck of mist too fine to count as a drop. */
type Seed = { x: number; y: number; vx: number; vy: number; k: number; vt: number; a: number; life: number; ph: number; haze: boolean };
type Puff = { x: number; y: number; vx: number; vy: number; r: number; gr: number; a: number; life: number; a0: number; white: boolean };
/** Close-up drop. f: how far ice has crossed it (0 to 1). g: how frosted it is. ca: where the seed touched. due: where its seed arrives. */
type BigDrop = { x: number; y: number; r: number; vx: number; ph: number; f: number; g: number; ca: number; rot: number; pel: boolean; due: number; hit: number };
type BigSeed = { x: number; y: number; vx: number; vy: number; ph: number; aimed: boolean };

const mix3 = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;

let fog: HTMLCanvasElement[] | undefined;
/** Soft discs for the cloud, painted once: water blue, ice white, and in between. */
function fogSprites() {
  return (fog ??= ["150,200,255", "240,248,255", "195,226,255"].map((col) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${col},1)`); gr.addColorStop(0.35, `rgba(${col},.4)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }));
}

// The cloud is soft, so it is drawn into a small buffer (FP pixels per cell) and stretched over the scene.
const FP = 6;

export class Lesson {
  drops: Drop[] = []; seeds: Seed[] = []; puffs: Puff[] = [];
  big: BigDrop[] = []; bigSeeds: BigSeed[] = [];
  /** Snow and water depth along the ground. */
  sh = new Float32Array(COLS); wh = new Float32Array(COLS);
  // Per cell: ice that can start a freeze, liquid and frozen drop counts, and the fog that eases toward those counts.
  ice = new Uint16Array(GW * GH); cl = new Uint16Array(GW * GH); ci = new Uint16Array(GW * GH);
  fl = new Float32Array(GW * GH); fi = new Float32Array(GW * GH);
  T = 0; n = 0; tint = 0;
  /** How thin the spray is running (1 = full). Each speck then stands for 1 / thin of them in the pile and the fog. */
  thin = 1;
  /** Width of the close-up in its units, set by whoever sizes its canvas. */
  mw = W;
  /** Device pixels per drawing unit on the main canvas, set by whoever sizes it. Specks smaller than ~3 px are drawn square. */
  px = 2;
  private fogC?: HTMLCanvasElement;
  private fogAge = 0;

  /** Nothing left in the air or on its way: the picture no longer changes until a control does. */
  get quiet() { return !this.drops.length && !this.seeds.length && !this.puffs.length && !this.big.length && !this.bigSeeds.length; }

  clear() {
    this.drops = []; this.seeds = []; this.puffs = []; this.big = []; this.bigSeeds = [];
    for (const a of [this.sh, this.wh, this.ice, this.cl, this.ci, this.fl, this.fi]) a.fill(0);
    this.T = 0; this.n = 0; this.tint = 0; this.fogAge = 0;
  }

  /** Repaints the cloud buffer: one small disc per busy cell, added up. */
  private paintFog() {
    const { fl, fi } = this, spr = fogSprites();
    const f = (this.fogC ??= Object.assign(document.createElement("canvas"), { width: GW * FP, height: GH * FP }));
    const c = f.getContext("2d")!, k = FP / GC;
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, f.width, f.height);
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < fl.length; i++) {
      const l = fl[i], ic = fi[i], tot = (l + ic) / this.thin;
      if (tot < 0.5) continue;
      c.globalAlpha = 0.17 * (1 - Math.exp(-tot / 45));
      c.drawImage(spr[ic > l * 2 ? 1 : ic > l * 0.5 ? 2 : 0], ((i % GW) * GC + GC / 2 - 22) * k, (((i / GW) | 0) * GC + GC / 2 - 22) * k, 44 * k, 44 * k);
    }
    return f;
  }

  /** One sixtieth of a second. `D` thins the spray (1 = full); a view that is off screen is not stepped. */
  step(o: Outcome, s: Setup, D: number, spray = true, close = true) {
    this.T += 1 / 60;
    this.n++;
    if (spray) this.stepSpray(o, s, D);
    if (close) this.stepClose(o, s);
  }

  private stepSpray(o: Outcome, s: Setup, D: number) {
    const R = Math.random, T = this.T, { sh, wh, ice, cl, ci } = this;
    const rain = o.key === "rain", w = 1 / (this.thin = D);
    // Mist: fast at the nozzle, then drag stops it within a second and it hangs as fog.
    if (s.waterOn) for (const [tx, ty] of TIPS) {
      for (let j = 0; j < 10; j++) {
        if (D < 1 && R() > D) continue;
        // One size spectrum: fine drops stop short and float, heavy ones carry further and fall faster.
        const zf = R(), an = NA + (R() + R() - 1) * 0.32, sp = 7.5 + R() * 3.5, vx = Math.cos(an) * sp, vy = Math.sin(an) * sp, sub = R();
        this.drops.push({
          x: tx + vx * sub, y: ty + vy * sub, vx, vy, k: 0.075 - zf * 0.035, vt: rain ? 1.5 + zf * 0.9 : 0.65 + zf * 0.75, a: 0, ph: R() * 6.28,
          at: R() < o.frac ? o.t0 + R() * o.t1 : 1e9, fk: o.fk, f: 0, ft: 0, fd: (8 + 50 * zf) * o.slow, z: 0.35 + zf * 0.65, b: (R() * 3) | 0,
        });
      }
      for (let j = 0; j < 10; j++) {
        if (D < 1 && R() > D) continue;
        const an = NA + (R() + R() - 1) * 0.36, sp = 5 + R() * 6, vx = Math.cos(an) * sp, vy = Math.sin(an) * sp, sub = R();
        this.seeds.push({ x: tx + vx * sub, y: ty + vy * sub, vx, vy, k: 0.06 + R() * 0.04, vt: 0.25 + R() * 0.3, a: 0, life: 50 + R() * 90, ph: R() * 6.28, haze: true });
      }
      this.puffs.push({ x: tx + R() * 5, y: ty - R() * 2.4, vx: Math.cos(NA) * (4 + R() * 3), vy: Math.sin(NA) * (4 + R() * 3) + (R() - 0.5) * 1.2, r: 2.2, gr: 0.3, a: 0, life: 40 + ((R() * 30) | 0), a0: 0.07, white: false });
    }
    // Nucleator: air shreds a trickle of water into seeds. Too much water: it sputters. No air: it dribbles.
    const feed = s.waterOn && s.mix !== "shut", heavy = s.mix === "water";
    const blob = (vx: number, vy: number, vt: number) =>
      this.drops.push({ x: SEED[0], y: SEED[1], vx, vy, k: 0.03, vt, a: 0, ph: 0, at: 1e9, fk: 1, f: 0, ft: 0, fd: 1, z: 1.3, b: 2 });
    if (s.airOn) {
      const cnt = !feed ? 0 : heavy ? (Math.sin(T * 11) > 0.2 ? 6 : 1) : 20;
      for (let j = 0; j < cnt; j++) {
        if (D < 1 && R() > D) continue;
        const an = SA + (R() + R() - 1) * 0.1, sp = 10 + R() * 4, vx = Math.cos(an) * sp, vy = Math.sin(an) * sp, sub = R();
        this.seeds.push({ x: SEED[0] + vx * sub, y: SEED[1] + vy * sub, vx, vy, k: 0.06 + R() * 0.03, vt: 0.04 + R() * 0.14, a: 0, life: 150 + R() * 110, ph: R() * 6.28, haze: false });
      }
      if (feed && heavy) for (let j = 0; j < 2; j++) {
        const an = SA + (R() - 0.5) * 0.5, sp = 1.5 + R() * 2.5;
        blob(Math.cos(an) * sp, Math.sin(an) * sp, 2.3);
      }
      for (let j = 0; j < 2; j++) {
        this.puffs.push({ x: SEED[0], y: SEED[1], vx: Math.cos(SA) * (5 + R() * 4), vy: Math.sin(SA) * (5 + R() * 4), r: 1.6, gr: 0.24, a: 0, life: 70 + ((R() * 30) | 0), a0: !feed ? 0.012 : heavy ? 0.03 : 0.075, white: !rain });
      }
    } else if (feed && this.n % 3 === 0) blob(0.3 + R() * 0.6, 0, 2.4);

    // Where the ice is: seeds, plus drops that have already frozen. Too warm, the "seeds" are only water.
    ice.fill(0); cl.fill(0); ci.fill(0);
    const sd = this.seeds;
    let m = 0;
    for (let i = 0; i < sd.length; i++) {
      const p = sd[i];
      if (++p.a > p.life) continue;
      const wx = 0.3 + 0.24 * Math.sin(0.021 * p.y + 0.9 * T + p.ph * 0.2) + 0.1 * Math.sin(0.05 * p.x - 1.7 * T) + 0.09 * Math.sin(0.11 * p.x + 0.13 * p.y + 3.1 * T + p.ph);
      const wy = p.vt + 0.16 * Math.cos(0.017 * p.x - 0.8 * T + p.ph * 0.2) + 0.09 * Math.cos(0.12 * p.x - 0.1 * p.y + 2.7 * T + p.ph);
      p.vx += (wx - p.vx) * p.k; p.vy += (wy - p.vy) * p.k; p.x += p.vx; p.y += p.vy;
      if (p.x >= W || p.x < 0 || p.y < 0 || p.y >= G) continue;
      if (!p.haze && !rain) ice[((p.y / GC) | 0) * GW + ((p.x / GC) | 0)] += 2;
      sd[m++] = p;
    }
    sd.length = m;

    const d = this.drops;
    m = 0;
    for (let i = 0; i < d.length; i++) {
      const p = d[i];
      p.a++;
      // A slow breeze with eddies in it; snow also flutters.
      const wx = 0.28 + 0.22 * Math.sin(0.021 * p.y + 0.9 * T + p.ph * 0.15) + 0.1 * Math.sin(0.05 * p.x - 1.7 * T) + 0.08 * Math.sin(0.11 * p.x + 0.13 * p.y + 3.1 * T + p.ph) + (p.f === 1 ? 0.22 * Math.sin(p.a * 0.07 + p.ph) : 0);
      const wy = p.vt + 0.14 * Math.cos(0.017 * p.x - 0.8 * T + p.ph * 0.15) + 0.08 * Math.cos(0.12 * p.x - 0.1 * p.y + 2.7 * T + p.ph);
      p.vx += (wx - p.vx) * p.k; p.vy += (wy - p.vy) * p.k; p.x += p.vx; p.y += p.vy;
      if (p.x >= W + 4 || p.x < -4) continue;
      const cx = p.x < 0 ? 0 : p.x >= W ? W - 1 : p.x, c = (cx / CW) | 0;
      if (p.y >= G - sh[c]) {
        // Landed. A drop caught mid-freeze lands part snow, part water; liquid melts a little of the pile.
        if (p.f === 3) { if (sh[c] < 66) sh[c] += 0.01 * w; }
        else if (p.f) {
          const done = Math.min(1, (p.a - p.ft) / p.fd) * (p.f === 1 ? 1 : 0.75);
          if (sh[c] < 66) sh[c] += 0.024 * done * w;
          wh[c] += 0.015 * (1 - done) * w;
        } else { wh[c] += 0.024 * w; if (sh[c] > 0) sh[c] = Math.max(0, sh[c] - 0.005 * w); }
        continue;
      }
      if (p.y >= 0) {
        const gi = ((p.y / GC) | 0) * GW + ((cx / GC) | 0);
        if (!p.f && p.at < 1e9) {
          const near = ice[gi];
          if (p.a >= p.at || (near && R() < o.rate * (near > 10 ? 1 : near / 10))) { p.f = p.fk; p.ft = p.a; p.vt *= p.fk === 3 ? 1.9 : p.fk === 2 ? 1 : 0.75; }
        }
        if (p.f && p.f < 3) { ice[gi]++; ci[gi]++; } else cl[gi]++;
      }
      d[m++] = p;
    }
    d.length = m;

    const pf = this.puffs;
    m = 0;
    for (let i = 0; i < pf.length; i++) {
      const p = pf[i];
      if (++p.a > p.life) continue;
      const k = 0.03 + (p.life % 7) * 0.008;
      p.vx += (0.3 - p.vx) * k; p.vy += (-0.04 - p.vy) * k; p.x += p.vx; p.y += p.vy; p.r += p.gr;
      pf[m++] = p;
    }
    pf.length = m;

    const { fl, fi } = this;
    for (let i = 0; i < fl.length; i++) { fl[i] += (cl[i] - fl[i]) * 0.15; fi[i] += (ci[i] - fi[i]) * 0.15; }
    // The pile slumps like loose snow; water spreads and soaks away; rain melts the pile.
    let pl = sh[0], pw = wh[0];
    for (let i = 1; i < COLS - 1; i++) {
      const cs = sh[i], cw = wh[i];
      sh[i] = (cs + 0.1 * (pl + sh[i + 1] - 2 * cs)) * (rain ? 0.9985 : 1);
      wh[i] = (cw + 0.3 * (pw + wh[i + 1] - 2 * cw)) * 0.996;
      pl = cs; pw = cw;
    }
    // Wet snow and slush leave a greyer pile than powder.
    this.tint += ((o.fk === 1 && !rain ? 0 : 1) - this.tint) * 0.004;
  }

  /** Close-up: a handful of big drops and seeds acting out what the thousands of specks in the spray are doing. */
  private stepClose(o: Outcome, s: Setup) {
    const R = Math.random, { big, bigSeeds, T, mw } = this;
    const seeding = s.airOn && s.waterOn && s.mix !== "shut", warm = o.key === "rain";
    if (s.waterOn && this.n % 96 === 0) {
      big.push({
        x: -26, y: 34 + ((this.n / 96) % 3) * ((MH - 68) / 2) + (R() - 0.5) * 22, r: 10 + R() * 7, vx: 0.95 + R() * 0.3, ph: R() * 6.28, f: 0, g: 0, ca: 0, rot: R() * 6.28, hit: 0,
        pel: o.fk === 3 && R() < o.frac, due: seeding && !warm && R() < o.frac ? 0.16 + R() * 0.26 : 9,
      });
    }
    if (seeding && R() < (s.mix === "water" ? 0.006 : 0.03)) bigSeeds.push({ x: -4, y: 8 + R() * (MH - 16), vx: 2.3 + R() * 1.1, vy: -0.2 + R() * 0.3, ph: R() * 6.28, aimed: false });
    // Colder, drier air: ice crosses a drop faster. Near the limit it stops part-way, so the drop lands part water.
    const cross = o.key === "powder" ? 34 : o.key === "good" ? 60 : 160, most = o.fk === 2 ? 0.6 : 1;
    let m = 0;
    for (const p of bigSeeds) {
      p.x += p.vx;
      if (!p.aimed) p.y += p.vy + 0.35 * Math.sin(p.x * 0.03 + T * 2 + p.ph);
      if (p.x > mw + 10) continue;
      const q = warm ? undefined : big.find((b) => !b.f && (p.x - b.x) ** 2 + (p.y - b.y) ** 2 < (b.r + 1.5) ** 2);
      if (q) { q.f = 0.001; q.ca = Math.atan2(p.y - q.y, p.x - q.x); q.hit = 1; }
      else bigSeeds[m++] = p;
    }
    bigSeeds.length = m;
    m = 0;
    for (const q of big) {
      q.x += q.vx; q.y += 0.12 * Math.sin(T * 1.3 + q.ph); q.rot += 0.004;
      if (q.hit) q.hit++;
      if (q.pel && !q.f && q.x > mw * 0.55) { q.f = 0.001; q.ca = q.ph; }
      // Its seed arrives from behind, a little off-centre.
      if (!q.f && q.x > mw * q.due) { q.due = 9; bigSeeds.push({ x: q.x - 70, y: q.y + (R() - 0.5) * q.r, vx: q.vx + 2.2, vy: 0, ph: q.ph, aimed: true }); }
      if (q.f && q.f < 1 && (q.pel || q.f < most)) q.f = Math.min(q.pel ? 1 : most, q.f + 1 / (q.pel ? 90 : cross));
      else if (q.f >= 1 && !q.pel && q.g < 1) q.g += 1 / 120;
      if (q.x < mw + 60) big[m++] = q;
    }
    big.length = m;
  }

  /** Draws the spray. The context is already scaled so that the canvas is W by H. */
  draw(c: CanvasRenderingContext2D, rain: boolean) {
    const { sh, wh, drops: d, seeds: sd } = this, N = d.length, spr = fogSprites();
    // A speck under ~3 device pixels looks the same as a square of the same area, and a square is far cheaper than a circle.
    const tiny = 1.5 / this.px;
    const dot = (x: number, y: number, r: number) => {
      if (r < tiny) { const h = r * 0.886; c.rect(x - h, y - h, h * 2, h * 2); }
      else { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }
    };
    c.clearRect(0, 0, W, H);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    // Snow pile, then any standing water on top of it.
    const g = c.createLinearGradient(0, G - 60, 0, G);
    g.addColorStop(0, mix3([255, 255, 255], [196, 212, 232], this.tint));
    g.addColorStop(1, mix3([214, 227, 243], [176, 195, 220], this.tint));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(0, G);
    for (let i = 0; i < COLS; i++) c.lineTo((i + 0.5) * CW, G - sh[i]);
    c.lineTo(W, G); c.fill();
    c.fillStyle = "rgba(59,130,246,.8)";
    c.beginPath(); c.moveTo(0, G);
    for (let i = 0; i < COLS; i++) c.lineTo((i + 0.5) * CW, G - sh[i] - Math.min(3.5, wh[i]) * 0.3);
    for (let i = COLS - 1; i >= 0; i--) c.lineTo((i + 0.5) * CW, G - sh[i] + Math.min(3.5, wh[i]) * 0.9);
    c.fill();
    // Everything in the air adds light, so dense spray glows like mist under a yard light.
    c.globalCompositeOperation = "lighter";
    // The cloud: blue where the drops are still water, white where they have frozen. It drifts slowly, so every third frame is enough.
    const fogC = this.fogAge++ % 3 && this.fogC ? this.fogC : this.paintFog();
    c.globalAlpha = 1;
    c.drawImage(fogC, 0, 0, GW * GC, GH * GC);
    for (const p of this.puffs) {
      const t = 1 - p.a / p.life;
      c.globalAlpha = p.a0 * t * t;
      c.drawImage(spr[p.white ? 1 : 0], p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }
    // Haze: mist finer than a pixel around each fan. It thins out by shrinking.
    c.globalAlpha = 0.42; c.fillStyle = "rgb(170,212,255)";
    c.beginPath();
    for (const p of sd) if (p.haze) { const z = 0.14 + 0.42 * (1 - p.a / p.life); c.rect(p.x, p.y, z, z); }
    c.fill();
    // Drops still moving fast are streaks.
    c.globalAlpha = 0.6; c.strokeStyle = "rgb(160,210,255)"; c.lineWidth = 0.5;
    c.beginPath();
    for (const p of d) if (!p.f && p.vx * p.vx + p.vy * p.vy > 6) { c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.22, p.y - p.vy * 0.22); }
    c.stroke();
    // Liquid drops, round. Rain stretches as it falls.
    c.globalAlpha = 0.8; c.fillStyle = "rgb(105,178,255)";
    c.beginPath();
    for (const p of d) {
      if (p.f || p.vx * p.vx + p.vy * p.vy > 6) continue;
      if (rain) c.rect(p.x, p.y, p.z * 0.8, p.z * (1 + p.vy));
      else dot(p.x, p.y, p.z * 0.5);
    }
    c.fill();
    // Freezing takes time: ice crosses a drop in three shades, small drops first.
    const shades = ["rgb(140,205,255)", "rgb(185,228,255)", "rgb(226,244,255)"];
    c.globalAlpha = 0.95;
    for (let b = 0; b < 3; b++) {
      c.fillStyle = shades[b];
      c.beginPath();
      for (let i = 0; i < N; i++) {
        const p = d[i];
        if (!p.f || p.f === 3) continue;
        const done = (p.a - p.ft) / p.fd;
        if (done >= 1 || ((done * 3) | 0) !== b) continue;
        dot(p.x, p.y, p.z * (0.6 + 0.2 * b));
      }
      c.fill();
    }
    // The moment a drop meets ice: a short glint.
    c.globalAlpha = 1; c.fillStyle = "#fff";
    c.beginPath();
    for (const p of d) {
      const t = p.a - p.ft;
      if (!p.f || p.f === 3 || t > 7) continue;
      const L = (1 + p.z * 2.2) * (1 - t / 8);
      c.rect(p.x - L, p.y - 0.1, L * 2, 0.2); c.rect(p.x - 0.1, p.y - L, 0.2, L * 2);
    }
    c.fill();
    // Snow in three depths: far grains are smaller and dimmer, near ones are round and twinkle.
    for (let b = 0; b < 3; b++) {
      c.globalAlpha = 0.42 + b * 0.27;
      c.beginPath();
      for (let i = 0; i < N; i++) {
        const p = d[i];
        if (p.f !== 1 || p.b !== b || p.a - p.ft < p.fd) continue;
        const z = p.z * (0.85 + b * 0.25) * (0.8 + 0.3 * Math.sin(p.a * 0.21 + p.ph));
        if (b === 2) dot(p.x, p.y, z * 0.58); else c.rect(p.x, p.y, z, z);
      }
      c.fill();
    }
    // Wet snow, then grey ice pellets.
    c.globalAlpha = 0.9; c.fillStyle = "rgb(196,222,250)";
    c.beginPath();
    for (const p of d) if (p.f === 2 && p.a - p.ft >= p.fd) dot(p.x, p.y, p.z * 0.75);
    c.fill();
    c.fillStyle = "rgb(150,172,200)";
    c.beginPath();
    for (const p of d) if (p.f === 3) dot(p.x, p.y, p.z * 0.7);
    c.fill();
    // Seed jet: hair-fine streaks at the tip, then specks that twinkle and fade.
    c.globalAlpha = 0.8; c.strokeStyle = rain ? "rgb(140,196,255)" : "#fff"; c.lineWidth = 0.45;
    c.beginPath();
    for (const p of sd) if (!p.haze && p.vx * p.vx + p.vy * p.vy > 4) { c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 0.22, p.y - p.vy * 0.22); }
    c.stroke();
    c.globalAlpha = 0.6; c.fillStyle = rain ? "rgb(140,196,255)" : "rgb(240,248,255)";
    c.beginPath();
    for (const p of sd) {
      if (p.haze || p.vx * p.vx + p.vy * p.vy > 4) continue;
      const z = (0.2 + 0.42 * (1 - p.a / p.life)) * (0.7 + 0.3 * Math.sin(p.a * 0.3 + p.ph));
      c.rect(p.x, p.y, z, z);
    }
    c.fill();
    c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
  }

  /** Draws the close-up. The context is already scaled so that the canvas is `mw` by MH. */
  drawClose(c: CanvasRenderingContext2D, warm: boolean) {
    const T = this.T;
    c.clearRect(0, 0, this.mw, MH);
    c.lineCap = "round";
    if (warm) {
      c.fillStyle = "rgba(120,185,255,.85)";
      c.beginPath();
      for (const p of this.bigSeeds) { c.moveTo(p.x + 1.4, p.y); c.arc(p.x, p.y, 1.4, 0, TAU); }
      c.fill();
    } else {
      c.strokeStyle = "#fff"; c.lineWidth = 0.75;
      c.beginPath();
      for (const p of this.bigSeeds) {
        const r0 = p.x * 0.02 + p.ph;
        for (let j = 0; j < 3; j++) { const ax = Math.cos(r0 + j * 1.0472) * 2.9, ay = Math.sin(r0 + j * 1.0472) * 2.9; c.moveTo(p.x - ax, p.y - ay); c.lineTo(p.x + ax, p.y + ay); }
      }
      c.stroke();
    }
    for (const q of this.big) {
      c.save();
      c.translate(q.x, q.y);
      if (q.f >= 1 && !q.pel) {
        // Frozen through: a hard, frosted grain. Rime points roughen it as it dries.
        const rc = q.r * (1 - 0.08 * q.g), L = rc + q.r * 0.32 * q.g;
        c.strokeStyle = "#fff"; c.lineWidth = 1.5;
        c.beginPath();
        for (let j = 0; j < 12; j++) { const a = q.rot + j * 0.5236, l = j % 2 ? L : rc + (L - rc) * 0.55; c.moveTo(Math.cos(a) * rc * 0.8, Math.sin(a) * rc * 0.8); c.lineTo(Math.cos(a) * l, Math.sin(a) * l); }
        c.stroke();
        const gr = c.createRadialGradient(-rc * 0.3, -rc * 0.3, rc * 0.1, 0, 0, rc);
        gr.addColorStop(0, "#fff"); gr.addColorStop(1, "rgb(214,232,250)");
        c.fillStyle = gr; c.strokeStyle = "rgba(150,195,240,.9)"; c.lineWidth = 0.8;
        c.beginPath();
        for (let j = 0; j < 12; j++) { const a = q.rot + 0.2618 + j * 0.5236; c.lineTo(Math.cos(a) * rc, Math.sin(a) * rc); }
        c.closePath(); c.fill(); c.stroke();
        // Fracture lines left by the freeze.
        const fx = Math.cos(q.ca) * rc * 0.85, fy = Math.sin(q.ca) * rc * 0.85;
        c.strokeStyle = "rgba(150,195,240,.6)"; c.lineWidth = 0.6;
        c.beginPath();
        for (let j = 0; j < 5; j++) { const a = q.ca + Math.PI + (j - 2) * 0.42; c.moveTo(fx, fy); c.lineTo(fx + Math.cos(a) * rc * 1.1, fy + Math.sin(a) * rc * 1.1); }
        c.stroke();
      } else {
        // Liquid drops wobble; once ice has a hold they are stiff.
        const wob = q.f ? 1 : 1 + 0.04 * Math.sin(T * 5 + q.ph);
        c.beginPath(); c.ellipse(0, 0, q.r * wob, q.r / wob, 0, 0, TAU);
        const gr = c.createRadialGradient(-q.r * 0.3, -q.r * 0.35, q.r * 0.1, 0, 0, q.r);
        gr.addColorStop(0, "rgba(190,225,255,.8)"); gr.addColorStop(0.6, "rgba(90,160,245,.55)"); gr.addColorStop(1, "rgba(50,115,225,.7)");
        c.fillStyle = gr; c.fill();
        if (q.f) {
          // Ice spreads from the point the seed touched, with frost needles running ahead of it.
          c.save(); c.clip();
          const px = Math.cos(q.ca) * q.r, py = Math.sin(q.ca) * q.r, reach = 2.1 * q.r * q.f;
          c.fillStyle = q.pel ? "rgba(196,210,230,.97)" : "rgba(246,251,255,.97)";
          c.beginPath(); c.arc(px, py, reach, 0, TAU); c.fill();
          c.strokeStyle = "rgba(150,195,240,.75)"; c.lineWidth = 0.6;
          c.beginPath();
          for (let j = 0; j < 7; j++) { const a = q.ca + Math.PI + (j - 3) * 0.3; c.moveTo(px, py); c.lineTo(px + Math.cos(a) * reach * 1.15, py + Math.sin(a) * reach * 1.15); }
          c.stroke(); c.restore();
        }
        c.strokeStyle = "rgba(175,220,255,.9)"; c.lineWidth = 0.8;
        c.beginPath(); c.arc(0, 0, q.r, 0, TAU); c.stroke();
        c.fillStyle = "rgba(255,255,255,.8)";
        c.beginPath(); c.ellipse(-q.r * 0.38, -q.r * 0.42, q.r * 0.2, q.r * 0.11, -0.6, 0, TAU); c.fill();
      }
      // The moment of contact: a short flash where the seed landed.
      if (q.hit && q.hit < 14) {
        const t = 1 - q.hit / 14, px = Math.cos(q.ca) * q.r, py = Math.sin(q.ca) * q.r, L = 9 * t;
        c.strokeStyle = `rgba(255,255,255,${t.toFixed(2)})`; c.lineWidth = 1;
        c.beginPath(); c.moveTo(px - L, py); c.lineTo(px + L, py); c.moveTo(px, py - L); c.lineTo(px, py + L); c.stroke();
      }
      c.restore();
    }
  }
}
