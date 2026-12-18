import { QUALITY, quality, SNOW_LINE_C, toC, toF, type Forecast, type Place, type Quality } from "@snow/shared";
import type { CSSProperties } from "react";
import { clock, deg, plural, sky, wall, when, type Unit } from "@/lib/format";
import type { Loaded } from "./SnowApp";

export function Gauge({ wbC, unit }: { wbC: number; unit: Unit }) {
  // Four equal-width zones; the marker is placed proportionally inside its zone.
  const f = toF(wbC);
  const k = quality(wbC);
  const z = QUALITY[k];
  const pos = Math.max(1, Math.min(99, (k + (Math.max(z.loF, Math.min(z.hiF, f)) - z.loF) / (z.hiF - z.loF)) * 25));
  return (
    <div className="gauge">
      <div className="track-w">
        <div className="track">
          {QUALITY.map((q, i) => <span key={q.name} style={{ background: `var(--q${i})` }}>{q.name}</span>)}
        </div>
        <div className="pin" style={{ left: `${pos}%` }} role="img" aria-label={`${deg(wbC, unit)} wet bulb: ${z.name}`} />
      </div>
      <div className="ticks" aria-hidden="true">
        {[20, 24, 28].map((t, i) => <span key={t} style={{ left: `${(i + 1) * 25}%` }}>{deg(toC(t), unit)}</span>)}
      </div>
    </div>
  );
}

// Particle paths, fixed so the picture doesn't change between renders. Each one flies out of the nozzle with drag
// (x eases out) and gravity (y rises a little, then falls), which together trace a ballistic arc.
const rand = (seed: number) => () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const path = (r: () => number, dx: number, up: number, dy: number, t: number) =>
  ({
    "--dx": `${dx.toFixed(0)}px`,
    "--up": `${-up.toFixed(0)}px`,
    "--dy": `${dy.toFixed(0)}px`,
    "--t": `${t.toFixed(2)}s`,
    "--d": `-${(r() * t).toFixed(2)}s`,
  }) as CSSProperties;
const CRYSTALS = (() => {
  const r = rand(7);
  return Array.from({ length: 110 }, () => ({
    r: (0.7 + r() * 1.3).toFixed(1),
    o: (0.55 + r() * 0.45).toFixed(2),
    style: path(r, 110 + r() * 170, 14 + r() * 36, 172 + r() * 26, 3.2 + r() * 2.4),
  }));
})();
const DROPS = (() => {
  const r = rand(11);
  return Array.from({ length: 28 }, () => ({ style: path(r, 30 + r() * 70, 6 + r() * 14, 194 + r() * 8, 1.1 + r() * 0.6) }));
})();
const PINES = [[14, 52], [38, 70], [62, 46], [196, 40], [218, 58], [244, 44], [384, 62], [408, 48]];

// Nozzle tip of the snow gun, where the plume and every particle start.
const NX = 117, NY = 80;

/** `q` is null while the forecast loads: the gun stands idle. */
function Scene({ q }: { q: Quality | null }) {
  const pile = q == null ? 0.5 : [1, 0.8, 0.5, 0.15][q];
  const plume = q == null ? 0 : [0.6, 0.45, 0.28, 0][q];
    return (
    <svg className="scene" viewBox="0 0 420 320" role="img"
      aria-label={q == null ? "A tower snow gun" : q === 3 ? "A tower snow gun spraying water that falls as rain" : "A tower snow gun blowing a plume of snow onto a growing pile"}>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#061a38" /><stop offset="1" stopColor="#163f74" /></linearGradient>
        <linearGradient id="sn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4f8ff" /><stop offset="1" stopColor="#bcd3ee" /></linearGradient>
        <linearGradient id="beam" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff6d8" stopOpacity=".28" /><stop offset="1" stopColor="#fff6d8" stopOpacity="0" /></linearGradient>
        <filter id="mist" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" /></filter>
        <filter id="soft"><feGaussianBlur stdDeviation="2" /></filter>
        <clipPath id="fr"><rect width="420" height="320" rx="28" /></clipPath>
      </defs>
      <g clipPath="url(#fr)">
        <rect width="420" height="320" fill="url(#sky)" />
        <circle cx="356" cy="52" r="22" fill="#e9f1ff" />
        <circle cx="366" cy="46" r="20" fill="#071d3d" />
        {[[40, 34], [90, 18], [170, 12], [210, 32], [262, 16], [300, 40], [404, 92]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.2" fill="#cfe0ff" />)}
        {/* Tree line and far snowfield */}
        <path d="M0 248 Q110 236 220 244 T420 238 V320 H0Z" fill="#1b3d6c" />
        {PINES.map(([x, h]) => (
          <path key={x} fill="#04142c"
            d={`M${x} ${248 - h} l${h * 0.22} ${h * 0.42} h-${h * 0.08} l${h * 0.16} ${h * 0.3} h-${h * 0.08} l${h * 0.14} ${h * 0.28} h-${h * 0.88} l${h * 0.14} -${h * 0.28} h-${h * 0.08} l${h * 0.16} -${h * 0.3} h-${h * 0.08}z`} />
        ))}
        {/* Floodlight lighting up the plume, as backyard snowmakers do at night */}
        <path d="M34 262 L250 18 L404 170 Z" fill="url(#beam)" filter="url(#mist)" />
        <path d="M30 288 L34 266" stroke="#33445d" strokeWidth="3" />
        <rect x="27" y="258" width="14" height="9" rx="2" fill="#4a5a72" transform="rotate(-40 34 262)" />
        <circle cx="38" cy="259" r="3" fill="#fff6d8" filter="url(#soft)" />
        {/* The growing pile, then the yard in front of it */}
        <ellipse cx="300" cy={284 - 30 * pile} rx={40 + 90 * pile} ry={14 + 40 * pile} fill="url(#sn)" className="pile" />
        <path d="M0 278 Q140 264 260 276 T420 270 V320 H0Z" fill="url(#sn)" />
        {q === 3 && <ellipse cx="190" cy="286" rx="50" ry="5" fill="#5c8fdc" opacity=".45" />}
        {/* Mist plume: dense at the nozzle, spreading and sagging downwind */}
        {plume > 0 && (
          <g className="plume" filter="url(#mist)" fill="#fff">
            <path opacity={plume} d={`M${NX} ${NY} C150 50 230 40 300 80 C340 110 350 170 330 230 C300 200 250 140 200 110 C160 95 135 92 ${NX} ${NY + 4}Z`} />
            <path opacity={plume * 0.6} d={`M${NX} ${NY} C170 30 280 40 340 110 C370 160 370 220 350 270 C320 220 260 150 ${NX} ${NY + 6}Z`} />
          </g>
        )}
        {/* Tower gun: a stand, a tall pole and an angled nozzle head, fed by water and air hoses */}
        <path d="M86 288 L70 291 M86 288 L104 291 M86 288 L88 278" stroke="#33445d" strokeWidth="4" strokeLinecap="round" />
        <path d="M86 288 L98 86" stroke="#aebdd0" strokeWidth="6" strokeLinecap="round" />
        <path d="M91 100 Q80 120 79 200 L78 280 Q74 294 40 298 L-4 300" stroke="#20242c" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M92 102 Q75 130 74 210 L73 286 Q70 302 50 306 L-4 310" stroke="#d9a21b" strokeWidth="3" fill="none" strokeLinecap="round" />
        <g transform="rotate(-24 98 86)">
          <rect x="90" y="81" width="22" height="10" rx="3" fill="#c9d4e2" />
          <path d="M112 82 L121 84 L121 88 L112 90 Z" fill="#eef3f9" />
          <rect x="93" y="83" width="15" height="2" rx="1" fill="#fff" opacity=".7" />
        </g>
        {q != null && q < 3 && CRYSTALS.slice(0, [110, 80, 45][q]).map((c, i) => (
          <g key={i} className="fx" style={c.style}>
            <circle className="fy" r={c.r} cx={NX} cy={NY} fill={q === 2 ? "#dcecff" : "#fff"} opacity={c.o} style={c.style} />
          </g>
        ))}
        {q === 3 && DROPS.map((d, i) => (
          <g key={i} className="fx" style={d.style}>
            <ellipse className="fy" rx="1.3" ry="2.4" cx={NX} cy={NY} fill="var(--q2)" style={d.style} />
          </g>
        ))}
      </g>
    </svg>
  );
}

function verdict(f: Forecast, unit: Unit): { head: string; sub: string } {
  const now = wall(f.now.time);
  const w = f.windows[0];
  // A closed run ends exactly at the start of hours[end]: read it instead of doing date math across time zones.
  const left = (end: number) => end - f.nowIndex - Number(f.now.time.slice(14, 16)) / 60;
  if (f.now.q < 3) {
    const lead = `${QUALITY[f.now.q].name} conditions: ${QUALITY[f.now.q].about.split(".")[0].toLowerCase()}.`;
    if (!w || w.start !== f.nowIndex) return { head: "Yes — make snow now", sub: `${lead} It’s borderline, though: the forecast turns warmer within the hour.` };
    if (w.open) return { head: "Yes — make snow now", sub: `${lead} The cold holds past the end of the 7-day forecast.` };
    const h = left(w.end);
    const until = when(wall(f.hours[w.end].time), now).replace(" around ", " at ");
    return { head: "Yes — make snow now", sub: `${lead} The cold holds until ${until}, ${h < 1 ? "less than an hour from now" : `about ${plural(Math.round(h), "hour")} from now`}.` };
  }
  if (w) {
    // Difference of the displayed (rounded) numbers, so the headline agrees with the gauge and the line label.
    const gap = unit === "F" ? Math.round(toF(f.now.wbC)) - 28 : Math.round(f.now.wbC) - Math.round(SNOW_LINE_C);
    return {
      head: gap < 1 ? "Not yet — just above the line" : `Not yet — ${gap}° too warm`,
      sub: `Snowmaking opens ${w.start === f.nowIndex ? "within the hour" : when(wall(f.hours[w.start].time), now)} and holds for ${plural(w.hours, "hour")}${w.open ? " or more" : ""}, reaching ${QUALITY[w.q].name.toLowerCase()} conditions.`,
    };
  }
  return { head: "No snowmaking this week", sub: `Wet bulb stays above ${deg(SNOW_LINE_C, unit)} for the next 7 days. Keep the guns drained.` };
}

export default function Hero({ place, fc, unit, onRetry }: { place: Place | null; fc: Loaded<Forecast>; unit: Unit; onRetry: () => void }) {
  const f = fc.data;
  const v = f && verdict(f, unit);
  return (
    <section className="band hero" aria-busy={!f && !fc.error}>
      <div className="wrap">
        <div>
          <p className="mute">
            {place ? `${place.name}${place.region ? `, ${place.region}` : ""}` : "Finding your place"}
            {f && ` · ${clock(wall(f.now.time))} · ${sky(f.now.code)}`}
          </p>
          {fc.error ? (
            <>
              <h1>Can’t load the forecast</h1>
              <p className="lead">{fc.error}</p>
              <button className="solid" onClick={onRetry}>Try again</button>
            </>
          ) : !f || !v ? (
            <>
              <h1 className="ghost">Checking the air…</h1>
              <p className="lead ghost">Loading the forecast</p>
            </>
          ) : (
            <>
              <h1>{v.head}</h1>
              <p className="lead">{v.sub}</p>
              <Gauge wbC={f.now.wbC} unit={unit} />
              <dl className="stats">
                <div className="wb"><dt>Wet bulb</dt><dd>{deg(f.now.wbC, unit)}</dd></div>
                <div><dt>Air</dt><dd>{deg(f.now.tempC, unit)}</dd></div>
                <div><dt>Humidity</dt><dd>{Math.round(f.now.rh)}%</dd></div>
                <div><dt>Wind</dt><dd>{Math.round(f.now.windMph)} mph</dd></div>
              </dl>
            </>
          )}
        </div>
        <Scene q={f ? f.now.q : null} />
      </div>
    </section>
  );
}
