"use client";
import type { Quality } from "@snow/shared";
import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import { useParallax, useSpray, type Look } from "./engine";

/**
 * Snow gun scenes with depth: static SVG layers (far, middle, near) that shift slightly against the pointer on desktop,
 * with the spray on a canvas on top. Only the canvas changes from frame to frame.
 */

type P = { id: string; q: Quality | null; day: boolean };
type Variant = { name: string; about: string; look: Look; back: (p: P) => ReactNode; mid: (p: P) => ReactNode; front: (p: P) => ReactNode };

const t = (day: boolean, d: string, n: string) => (day ? d : n);
const pine = (x: number, base: number, h: number) =>
  `M${x} ${base - h} l${h * 0.22} ${h * 0.42} h-${h * 0.08} l${h * 0.16} ${h * 0.3} h-${h * 0.08} l${h * 0.14} ${h * 0.28} h-${h * 0.88} l${h * 0.14} -${h * 0.28} h-${h * 0.08} l${h * 0.16} -${h * 0.3} h-${h * 0.08}z`;
// A row of trees, fixed so the drawing doesn't change between renders.
const row = (seed: number, from: number, to: number, base: (x: number) => number, min: number, max: number, gap: number) => {
  const out: [number, number, number][] = [];
  for (let x = from, s = seed; x < to; ) {
    s = (s * 9301 + 49297) % 233280;
    const r = s / 233280;
    out.push([x, base(x), min + r * (max - min)]);
    x += gap * (0.6 + r * 0.9);
  }
  return out;
};

/** Day and night sky shared by the scenes; the two cross-fade at sunrise and sunset. */
function Sky({ id, day, sun = [352, 58], moon = [356, 52], stars = 12 }: P & { sun?: [number, number]; moon?: [number, number]; stars?: number }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f8fd3" /><stop offset=".55" stopColor="#8dbbe8" /><stop offset=".85" stopColor="#d4e7f8" /></linearGradient>
        <radialGradient id={`${id}fade`} cx=".58" cy=".5" r=".62"><stop offset=".45" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient>
        <mask id={`${id}skym`}><rect width="420" height="320" fill={`url(#${id}fade)`} /></mask>
        <radialGradient id={`${id}glow`}><stop offset="0" stopColor="#fff6cf" stopOpacity=".95" /><stop offset=".35" stopColor="#fff6cf" stopOpacity=".35" /><stop offset="1" stopColor="#fff6cf" stopOpacity="0" /></radialGradient>
        <mask id={`${id}cres`}><circle cx={moon[0]} cy={moon[1]} r="22" fill="#fff" /><circle cx={moon[0] + 10} cy={moon[1] - 6} r="20" fill="#000" /></mask>
      </defs>
      <g className="sc-day" style={{ opacity: day ? 1 : 0 }}>
        <rect width="420" height="300" fill={`url(#${id}sky)`} mask={`url(#${id}skym)`} />
        <circle cx={sun[0]} cy={sun[1]} r="70" fill={`url(#${id}glow)`} />
        <circle cx={sun[0]} cy={sun[1]} r="16" fill="#fffbea" />
      </g>
      <g className="sc-night" style={{ opacity: day ? 0 : 1 }}>
        {moon[0] > 0 && <circle cx={moon[0]} cy={moon[1]} r="22" fill="#e9f1ff" mask={`url(#${id}cres)`} />}
        {STARS.slice(0, stars).map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#cfe0ff" opacity={0.5 + r / 3} />)}
      </g>
    </>
  );
}
const STARS = [[40, 34, 1.2], [90, 18, 0.8], [170, 12, 1.3], [210, 32, 0.7], [262, 16, 1.1], [300, 40, 0.8], [404, 92, 1], [130, 52, 0.6], [24, 88, 0.7], [236, 64, 0.6], [318, 10, 0.9], [388, 22, 0.7], [62, 60, 0.5], [150, 28, 0.6], [280, 74, 0.5], [12, 18, 0.9], [196, 80, 0.5], [344, 96, 0.6]];

/** The backyard tower gun: a stand, a tall pole, an angled nozzle head, fed by water and air hoses. */
function Gun({ id, day, hose = "M-4 300 L40 298 Q74 294 78 280 L79 200 Q80 120 91 100", hose2 = "M-4 310 L50 306 Q70 302 73 286 L74 210 Q75 130 92 102" }: P & { hose?: string; hose2?: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}pole`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7d8ea6" /><stop offset=".45" stopColor="#dbe4ef" /><stop offset="1" stopColor="#8b9bb2" /></linearGradient>
        <linearGradient id={`${id}head`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f1f5fa" /><stop offset="1" stopColor="#97a8bf" /></linearGradient>
      </defs>
      {/* Shadow on the snow: long and blue by day, short under the floodlight at night. */}
      <ellipse className="sc-tint" cx={day ? 104 : 90} cy="290" rx={day ? 40 : 22} ry="3.5" fill={t(day, "#8fa9cc", "#5c7aa6")} opacity=".55" />
      <path d={hose} stroke="#20242c" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <path d={hose2} stroke="#d9a21b" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M86 288 L70 291 M86 288 L104 291 M86 288 L88 278" stroke="#33445d" strokeWidth="4" strokeLinecap="round" />
      <path d="M86 288 L98 86" stroke={`url(#${id}pole)`} strokeWidth="6" strokeLinecap="round" />
      <g transform="rotate(-24 98 86)">
        <rect x="88" y="80" width="24" height="12" rx="3" fill={`url(#${id}head)`} />
        <path d="M112 81 L121 83.5 L121 88.5 L112 91 Z" fill="#eef3f9" />
        <rect x="91" y="82" width="17" height="2" rx="1" fill="#fff" opacity=".8" />
        <circle cx="95" cy="91" r="1.6" fill="#5d6e86" /><circle cx="103" cy="91" r="1.6" fill="#5d6e86" />
      </g>
    </>
  );
}

function Pile({ id, q, day, x = 300, base = 290 }: P & { x?: number; base?: number }) {
  const s = q == null ? 0.5 : [1, 0.8, 0.5, 0.15][q];
  return (
    <>
      <defs>
        <linearGradient id={`${id}mound`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor={t(day, "#dbe8f7", "#c3d5ee")} /><stop offset="1" stopColor={t(day, "#9db9de", "#7f9cc8")} /></linearGradient>
      </defs>
      <path className="pile" fill={`url(#${id}mound)`} style={{ transform: `scale(${0.3 + 0.7 * s})` }}
        d={`M${x - 150} ${base} C${x - 95} ${base - 54} ${x - 45} ${base - 76} ${x} ${base - 76} C${x + 45} ${base - 76} ${x + 95} ${base - 54} ${x + 150} ${base} Z`} />
    </>
  );
}

function Yard({ id, day, y = 278 }: P & { y?: number }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}yard`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t(day, "#f6f9fe", "#dde8f7")} /><stop offset="1" stopColor={t(day, "#bcd2ee", "#8eaad3")} /></linearGradient>
      </defs>
      <path d={`M0 ${y} Q140 ${y - 14} 260 ${y - 2} T420 ${y - 8} V320 H0Z`} fill={`url(#${id}yard)`} />
    </>
  );
}

const yard = (x: number) => 280 - 6 * Math.sin((x / 420) * Math.PI);

// ---------------------------------------------------------------------------------------------------------------
// Ridgeline: rolling hills fading into the haze behind a pine forest. Atmospheric perspective.
const FAR_PINES = row(3, -6, 430, (x) => 222 - 8 * Math.sin(x / 70), 8, 15, 9);
const NEAR_PINES = row(9, -10, 430, () => 250, 26, 62, 26).filter(([x]) => x < 120 || x > 170);

const ridgeline: Variant = {
  name: "Ridgeline",
  about: "Rolling hills fade into the haze behind a pine forest. Move the pointer and the layers shift at different speeds.",
  look: { nozzle: [117, 80], aim: -0.42, reach: 215, ground: yard, light: { x: 36, y: 260, aim: -0.62, half: 0.42 } },
  back: (p) => (
    <>
      <Sky {...p} />
      <defs>
        <linearGradient id={`${p.id}haze`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={t(p.day, "#dce9f6", "#0d2445")} stopOpacity="0" /><stop offset=".75" stopColor={t(p.day, "#dce9f6", "#0d2445")} stopOpacity=".9" /></linearGradient>
      </defs>
      {/* Two soft rolling hills, the farther one paler: depth from haze rather than height */}
      <path className="sc-tint" fill={t(p.day, "#cfdeef", "#1a3561")} d="M-10 206 C40 188 90 186 150 196 S260 182 320 190 S400 196 440 188 V320 H-10Z" />
      <path className="sc-tint" fill={t(p.day, "#b6cce6", "#17315c")} d="M-10 220 C60 204 120 206 180 214 S300 200 360 206 S420 212 440 208 V320 H-10Z" />
      <rect y="168" width="420" height="70" fill={`url(#${p.id}haze)`} />
    </>
  ),
  mid: (p) => (
    <>
      <path className="sc-tint" fill={t(p.day, "#9cb9db", "#16305a")} d="M-10 232 Q60 200 120 212 T250 204 Q320 194 440 222 V320 H-10Z" />
      <g className="sc-tint" fill={t(p.day, "#6f93b9", "#0f2548")}>{FAR_PINES.map(([x, b, h]) => <path key={x} d={pine(x, b, h)} />)}</g>
      <path className="sc-tint" fill={t(p.day, "#d2e1f2", "#1d406f")} d="M-10 252 Q110 238 220 246 T440 240 V320 H-10Z" />
      <g className="sc-tint" fill={t(p.day, "#26473f", "#04142c")}>{NEAR_PINES.map(([x, b, h]) => <path key={x} d={pine(x, b, h)} />)}</g>
      {/* The floodlight's beam, as backyard snowmakers light the plume at night. */}
      <defs>
        <linearGradient id={`${p.id}beam`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff6d8" stopOpacity=".3" /><stop offset="1" stopColor="#fff6d8" stopOpacity="0" /></linearGradient>
        <filter id={`${p.id}mist`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      <path className="sc-night" d="M34 262 L250 18 L404 170 Z" fill={`url(#${p.id}beam)`} filter={`url(#${p.id}mist)`} style={{ opacity: p.day ? 0 : 1 }} />
    </>
  ),
  front: (p) => (
    <>
      <Pile {...p} />
      <Yard {...p} />
      <path d="M30 288 L34 266" stroke="#33445d" strokeWidth="3" />
      <rect x="27" y="258" width="14" height="9" rx="2" fill="#4a5a72" transform="rotate(-40 34 262)" />
      <circle className="sc-night" cx="38" cy="259" r="3" fill="#fff6d8" style={{ opacity: p.day ? 0 : 1 }} />
      <Gun {...p} />
    </>
  ),
};


export function DeepScene({ q, day }: { q: Quality | null; day: boolean }) {
  const id = "s" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const V = ridgeline;
  useSpray(canvas, V.look, q, day);
  useParallax(stage);
  const p = { id, q, day };
  const layer = (d: number) => ({ "--d": `${d}px` }) as CSSProperties;
  return (
    <div className="scene deep">
      <div className="stage" ref={stage} role="img"
        aria-label={`${q == null ? "A snow gun" : q === 3 ? "A snow gun spraying water that falls as rain" : "A snow gun blowing a plume of snow"}, ${day ? "in daylight" : "at night"}`}>
        <svg className="ly" style={layer(3)} viewBox="0 0 420 320" aria-hidden="true">{V.back(p)}</svg>
        <svg className="ly" style={layer(7)} viewBox="0 0 420 320" aria-hidden="true">{V.mid(p)}</svg>
        <svg className="ly" style={layer(12)} viewBox="0 0 420 320" aria-hidden="true">{V.front(p)}</svg>
        <canvas className="ly" style={layer(12)} ref={canvas} aria-hidden="true" />
      </div>
    </div>
  );
}
