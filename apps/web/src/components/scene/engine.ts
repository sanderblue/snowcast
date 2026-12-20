"use client";
import type { Quality } from "@snow/shared";
import { useEffect, useRef, type RefObject } from "react";

/**
 * The snow gun's spray, drawn on one canvas. Each particle is a real little projectile: it leaves the nozzle fast,
 * slows with air drag, falls with gravity and drifts with the wind, in three dimensions, then is projected with
 * perspective, so flakes that drift toward the viewer grow, blur and pass by. Static scenery stays in SVG behind it,
 * so a frame is only a clear plus a few hundred pre-drawn sprites: well under a millisecond on a phone.
 */

export const W = 420, H = 320;

export type Look = {
  nozzle: [number, number];
  /** Jet direction in radians: 0 points right, negative points up. */
  aim: number;
  /** Jet speed, in drawing units a second. */
  reach: number;
  /** Height of the ground at x, where flakes settle and drops splash. */
  ground: (x: number) => number;
  wind?: number;
  /** Flake size multiplier, for close-up views. */
  size?: number;
  /** Share of flakes that drift toward the viewer. */
  near?: number;
  /** Near flakes are drawn as six-armed crystals instead of soft discs. */
  hex?: boolean;
  /** A floodlight that lights the flakes inside its cone at night, in drawing units and radians. */
  light?: { x: number; y: number; aim: number; half: number };
  /** Flakes catch the sun and sparkle by day. */
  glint?: boolean;
  /** Screen height of the horizon, the point the perspective converges to. */
  horizon?: number;
};

// Particle kinds: flake, mist puff, water drop, splash, flake resting on the snow.
const FLAKE = 0, PUFF = 1, DROP = 2, SPLASH = 3, REST = 4;
const DRAG = [1.25, 1.1, 0.35, 0, 0];
const FALL = [85, 6, 320, 380, 0];
// Per second, for each quality: flakes, puffs, drops. Marginal air throws some water with the snow; too warm, all water.
const RATE: Record<Quality, [number, number, number]> = { 0: [125, 14, 0], 1: [95, 11, 0], 2: [55, 7, 20], 3: [0, 2, 110] };
const MAX = 1000;
const FOCAL = 260;

type Sprites = Record<"dot" | "puff" | "bokeh" | "hex" | "star", HTMLCanvasElement>;
const cache: Partial<Record<"d" | "n", Sprites>> = {};

function sprite(size: number, paint: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d")!, size);
  return c;
}
function radial(g: CanvasRenderingContext2D, s: number, stops: [number, string][]) {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, s, s);
}

/** Every particle image is painted once, then stamped: far cheaper than drawing gradients each frame. */
function sprites(day: boolean): Sprites {
  const key = day ? "d" : "n";
  return (cache[key] ??= {
    // By day a faint blue rim keeps white flakes visible against a pale sky.
    dot: sprite(32, (g, s) => radial(g, s, day
      ? [[0, "#fff"], [0.4, "rgba(255,255,255,.95)"], [0.55, "rgba(95,130,175,.3)"], [1, "rgba(95,130,175,0)"]]
      : [[0, "#fff"], [0.3, "rgba(255,255,255,.9)"], [1, "rgba(255,255,255,0)"]])),
    puff: sprite(64, (g, s) => radial(g, s, day
      ? [[0, "rgba(255,255,255,.62)"], [0.55, "rgba(238,245,252,.26)"], [1, "rgba(238,245,252,0)"]]
      : [[0, "rgba(232,241,255,.5)"], [0.55, "rgba(215,229,250,.2)"], [1, "rgba(215,229,250,0)"]])),
    // An out-of-focus flake close to the lens: a pale disc with a slightly brighter rim.
    bokeh: sprite(64, (g, s) => radial(g, s, [[0, "rgba(255,255,255,.2)"], [0.76, "rgba(255,255,255,.3)"], [0.9, "rgba(255,255,255,.2)"], [1, "rgba(255,255,255,0)"]])),
    hex: sprite(64, (g, s) => {
      g.translate(s / 2, s / 2);
      g.strokeStyle = "#fff";
      g.lineCap = "round";
      g.lineWidth = s * 0.045;
      g.shadowColor = day ? "rgba(50,80,130,.7)" : "rgba(255,255,255,.8)";
      g.shadowBlur = s * 0.08;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        g.rotate(Math.PI / 3);
        g.moveTo(0, 0); g.lineTo(0, -s * 0.4);
        g.moveTo(0, -s * 0.22); g.lineTo(s * 0.1, -s * 0.31);
        g.moveTo(0, -s * 0.22); g.lineTo(-s * 0.1, -s * 0.31);
      }
      g.stroke();
    }),
    star: sprite(64, (g, s) => {
      radial(g, s, [[0, "rgba(255,255,255,.9)"], [0.12, "rgba(255,250,230,.5)"], [0.4, "rgba(255,250,230,0)"]]);
      g.strokeStyle = "rgba(255,255,255,.85)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(s / 2, 2); g.lineTo(s / 2, s - 2);
      g.moveTo(2, s / 2); g.lineTo(s - 2, s / 2);
      g.stroke();
    }),
  });
}

export class Spray {
  x = new Float32Array(MAX); y = new Float32Array(MAX); z = new Float32Array(MAX);
  vx = new Float32Array(MAX); vy = new Float32Array(MAX); vz = new Float32Array(MAX);
  age = new Float32Array(MAX); life = new Float32Array(MAX); r = new Float32Array(MAX); seed = new Float32Array(MAX);
  kind = new Uint8Array(MAX);
  n = 0;
  t = 0;
  due = [0, 0, 0];

  add(k: number, L: Look, x = L.nozzle[0], y = L.nozzle[1]) {
    if (this.n >= MAX) return;
    const i = this.n++, rnd = Math.random;
    const spread = k === FLAKE ? 0.17 : k === PUFF ? 0.22 : 0.07;
    const a = L.aim + (rnd() - 0.5) * 2 * spread;
    // Mist leaves at mixed speeds, so it spreads along the whole jet instead of bunching where it slows.
    const s = L.reach * (k === PUFF ? 0.3 + rnd() * 0.8 : 0.8 + rnd() * 0.4);
    const near = k === FLAKE && rnd() < (L.near ?? 0.03);
    this.x[i] = x; this.y[i] = y; this.z[i] = 0;
    this.vx[i] = Math.cos(a) * s; this.vy[i] = Math.sin(a) * s;
    this.vz[i] = near ? -s * (0.45 + rnd() * 0.4) : (rnd() - 0.5) * s * 0.3;
    if (k === SPLASH) { this.vx[i] = (rnd() - 0.5) * 50; this.vy[i] = -40 - rnd() * 50; this.vz[i] = 0; }
    this.age[i] = 0;
    this.life[i] = k === PUFF ? 2.6 + rnd() * 1.6 : k === SPLASH ? 0.35 : 7;
    this.r[i] = 0.5 + rnd() ** 2 * 1.6; // mostly fine flakes, a few big ones
    this.seed[i] = rnd() * 1000;
    this.kind[i] = k;
  }

  kill(i: number) {
    const j = --this.n;
    if (i === j) return;
    for (const a of [this.x, this.y, this.z, this.vx, this.vy, this.vz, this.age, this.life, this.r, this.seed, this.kind]) a[i] = a[j];
  }

  tick(dt: number, L: Look, q: Quality | null, density: number) {
    this.t += dt;
    if (q != null) {
      for (let k = 0; k < 3; k++) {
        this.due[k] += RATE[q][k] * density * dt;
        for (; this.due[k] >= 1; this.due[k]--) this.add(k, L);
      }
    }
    const wind = L.wind ?? 22;
    for (let i = 0; i < this.n; i++) {
      const k = this.kind[i];
      this.age[i] += dt;
      if (this.age[i] > this.life[i] || FOCAL + this.z[i] < 90 || this.x[i] > W + 60 || this.y[i] > H + 60) { this.kill(i--); continue; }
      if (k === REST) continue;
      const d = DRAG[k];
      this.vx[i] += (wind * (k === DROP ? 0.3 : k === PUFF ? 1.5 : 1) - this.vx[i]) * d * dt;
      this.vy[i] += (FALL[k] - this.vy[i] * d) * dt;
      this.vz[i] -= this.vz[i] * d * dt;
      // Flakes flutter as they fall.
      if (k === FLAKE) this.vx[i] += Math.sin(this.age[i] * 2.3 + this.seed[i]) * 14 * dt;
      this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt;
      if (k !== PUFF) {
        const g = L.ground(this.x[i]);
        if (this.y[i] >= g) {
          if (k === FLAKE) { this.kind[i] = REST; this.y[i] = g; this.life[i] = this.age[i] + 0.6; }
          else {
            if (k === DROP) { this.add(SPLASH, L, this.x[i], g - 1); this.add(SPLASH, L, this.x[i], g - 1); }
            this.kill(i--);
          }
        }
      }
    }
  }

  draw(g: CanvasRenderingContext2D, L: Look, day: boolean, rain: string) {
    const S = sprites(day), hy = L.horizon ?? 205, cx = W / 2, size = L.size ?? 1, light = !day && L.light;
    g.clearRect(0, 0, W, H);
    // Brighter inside the floodlight's cone, dimmer outside it.
    const lit = (sx: number, sy: number) => {
      if (!light) return 1;
      let a = Math.atan2(sy - light.y, sx - light.x) - light.aim;
      a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      return 0.45 + Math.max(0, 1 - a / light.half);
    };
    // Mist first, so flakes show in front of it.
    for (let i = 0; i < this.n; i++) {
      if (this.kind[i] !== PUFF) continue;
      const p = FOCAL / (FOCAL + this.z[i]), f = this.age[i] / this.life[i];
      const sx = cx + (this.x[i] - cx) * p, sy = hy + (this.y[i] - hy) * p;
      // Densest by the nozzle, then spreading thin downwind.
      const rr = (2 + 32 * f ** 0.6) * p * size;
      g.globalAlpha = Math.min(1, 0.32 * Math.min(1, f * 8) * (1 - f) ** 1.4 * lit(sx, sy));
      g.drawImage(S.puff, sx - rr, sy - rr, rr * 2, rr * 2);
    }
    // Far flakes, then the near ones on top of them.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.n; i++) {
        const k = this.kind[i];
        if (k !== FLAKE && k !== REST && k !== SPLASH) continue;
        const p = FOCAL / (FOCAL + this.z[i]), near = p > 1.3;
        if (near !== (pass === 1)) continue;
        const sx = cx + (this.x[i] - cx) * p, sy = hy + (this.y[i] - hy) * p;
        const age = this.age[i], life = this.life[i];
        let a = Math.min(1, age * 8) * (0.55 + (this.seed[i] % 1) * 0.45) * lit(sx, sy);
        if (k === REST) a *= (life - age) / 0.6;
        if (k === SPLASH) { g.globalAlpha = 0.7 * (1 - age / life); g.fillStyle = rain; g.fillRect(sx - 0.6, sy - 0.6, 1.2, 1.2); continue; }
        let rr = this.r[i] * p * size * 1.6;
        if (near) {
          // Grows as it nears the lens, then fades before it would fill the frame.
          rr *= 1.6 + (p - 1.3) * 2;
          a *= Math.min(1, (2.6 - p) / 0.8);
          if (L.hex && p < 2.2) {
            g.globalAlpha = Math.min(1, a * 0.7);
            g.save(); g.translate(sx, sy); g.rotate(this.seed[i] + this.t * 0.6);
            g.drawImage(S.hex, -rr, -rr, rr * 2, rr * 2);
            g.restore();
            continue;
          }
          g.globalAlpha = Math.min(1, a * 0.35);
          g.drawImage(S.bokeh, sx - rr, sy - rr, rr * 2, rr * 2);
          continue;
        }
        g.globalAlpha = Math.min(1, a);
        g.drawImage(S.dot, sx - rr, sy - rr, rr * 2, rr * 2);
        // A few flakes at a time catch the sun.
        if (day && L.glint && k === FLAKE) {
          const tw = (this.seed[i] * 7.31 + this.t * 1.7) % 1;
          if (tw < 0.012) { const sr = rr * 7; g.globalAlpha = 1 - tw / 0.012; g.drawImage(S.star, sx - sr, sy - sr, sr * 2, sr * 2); }
        }
      }
    }
    // Water: short streaks along each drop's path, stroked in one go.
    g.globalAlpha = 0.75;
    g.strokeStyle = rain;
    g.lineWidth = 1.1 * size;
    g.beginPath();
    for (let i = 0; i < this.n; i++) {
      if (this.kind[i] !== DROP) continue;
      const p = FOCAL / (FOCAL + this.z[i]);
      const sx = cx + (this.x[i] - cx) * p, sy = hy + (this.y[i] - hy) * p;
      g.moveTo(sx, sy);
      g.lineTo(sx - this.vx[i] * 0.025 * p, sy - this.vy[i] * 0.025 * p);
    }
    g.stroke();
    g.globalAlpha = 1;
  }
}

/**
 * Runs the spray on a canvas. It animates only while the canvas is on screen and the tab is visible, caps the pixel
 * ratio at 2, thins the spray if frames ever get slow, and draws a single still frame for reduced motion.
 */
export function useSpray(ref: RefObject<HTMLCanvasElement | null>, look: Look, q: Quality | null, day: boolean) {
  const live = useRef({ look, q, day });
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const spray = new Spray();
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rain = getComputedStyle(c).getPropertyValue("--q2").trim() || "#5c8fdc";
    let density = 1, cost = 0, raf = 0, last = 0, running = false, seen = false;

    const paint = () => spray.draw(g, live.current.look, live.current.day, rain);
    // Starts mid-spray rather than from an empty sky.
    const warm = () => { for (let i = 0; i < 120; i++) spray.tick(1 / 30, live.current.look, live.current.q, density); };
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2), w = c.clientWidth;
      c.width = Math.round(w * dpr);
      c.height = Math.round((w * H / W) * dpr);
      g.setTransform(c.width / W, 0, 0, c.width / W, 0, 0);
      paint();
    };
    const frame = (now: number) => {
      const t0 = performance.now();
      spray.tick(Math.min((now - last) / 1000, 1 / 20), live.current.look, live.current.q, density);
      last = now;
      paint();
      cost = cost * 0.95 + (performance.now() - t0) * 0.05;
      if (cost > 4 && density > 0.4) { density *= 0.8; cost = 2; }
      if (process.env.NODE_ENV !== "production") c.dataset.ms = `${cost.toFixed(2)} ${spray.n} ${density.toFixed(2)}`;
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running || still || !seen) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    warm();
    redraw.current = () => { if (still) { spray.n = 0; warm(); paint(); } };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) start(); else stop(); });
    io.observe(c);
    return () => { stop(); ro.disconnect(); io.disconnect(); };
  }, [ref]);

  useEffect(() => {
    live.current = { look, q, day };
    redraw.current();
  }, [look, q, day]);
}

/** Desktop only: the layers shift a few pixels against the pointer, far ones least, for a sense of depth. */
export function useParallax(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, ex = 0, ey = 0;
    const set = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const b = el.getBoundingClientRect();
      const clamp = (v: number) => Math.max(-1, Math.min(1, v)).toFixed(3);
      el.style.setProperty("--px", clamp(((ex - (b.left + b.width / 2)) / window.innerWidth) * 2));
      el.style.setProperty("--py", clamp(((ey - (b.top + b.height / 2)) / window.innerHeight) * 2));
    };
    const move = (e: PointerEvent) => { ex = e.clientX; ey = e.clientY; raf ||= requestAnimationFrame(set); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(raf); };
  }, [ref]);
}
