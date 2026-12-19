import { daylight, QUALITY, quality, SNOW_LINE_C, toC, toF, type Forecast, type Place, type Quality } from "@snow/shared";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { clock, deg, plural, sky, wall, when, type Unit } from "@/lib/format";
import type { Loaded } from "./SnowApp";

export function Gauge({ wbC, unit }: { wbC: number; unit: Unit }) {
  // A thermometer: four equal zones stacked warm (top) to cold (bottom). Only the current zone is lit, and the
  // marker always sits inside it (never on a seam).
  const k = quality(wbC);
  const z = QUALITY[k];
  const f = Math.round(toF(wbC));
  const frac = (Math.max(z.loF, Math.min(z.hiF, f)) - z.loF) / (z.hiF - z.loF);
  // Kept to the middle half of the zone, so the marker never covers a seam or its temperature label.
  const pos = (3 - k + 1 - Math.max(0.3, Math.min(0.7, frac))) * 25;
  const zones = QUALITY.map((q, i) => ({ q, i })).reverse();
  return (
    <div className="gauge" role="img" aria-label={`${deg(wbC, unit)} wet bulb: ${z.name}`} style={{ "--c": `var(--q${k})` } as CSSProperties}>
      <div className="g-ticks" aria-hidden="true">
        {[QUALITY[2].hiF, QUALITY[1].hiF, QUALITY[0].hiF].map((t, i) => (
          <span key={t} className={i === 0 ? "line" : undefined} style={{ top: `${(i + 1) * 25}%` }}>{deg(toC(t), unit)}</span>
        ))}
      </div>
      <div className="g-track" aria-hidden="true">
        {zones.map(({ q, i }) => <span key={q.name} className={i === k ? "on" : undefined} style={{ "--z": `var(--q${i})` } as CSSProperties} />)}
        <i className="g-pin" style={{ top: `${pos}%` }} />
      </div>
      <div className="g-names" aria-hidden="true">
        {zones.map(({ q, i }) => <span key={q.name} className={i === k ? "on" : undefined}>{q.name}</span>)}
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
/** The time on the clock at the place, "YYYY-MM-DDTHH:mm", whatever the device's own time zone. */
function wallNow(timeZone: string): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Re-renders once a minute, so the scene turns to day or night at sunrise and sunset without a reload. */
function useMinute() {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
}

function Scene({ q, day }: { q: Quality | null; day: boolean }) {
  const pile = q == null ? 0.5 : [1, 0.8, 0.5, 0.15][q];
  const plume = q == null ? 0 : [0.6, 0.45, 0.28, 0][q];
    return (
    <div className="scene">
    <svg viewBox="0 0 420 320" role="img"
      aria-label={`${q == null ? "A tower snow gun" : q === 3 ? "A tower snow gun spraying water that falls as rain" : "A tower snow gun blowing a plume of snow onto a growing pile"}, ${day ? "in daylight" : "at night"}`}>
      <defs>
        <mask id="crescent"><circle cx="356" cy="52" r="22" fill="#fff" /><circle cx="366" cy="46" r="20" fill="#000" /></mask>
        <linearGradient id="sn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f4f8ff" /><stop offset="1" stopColor="#bcd3ee" /></linearGradient>
        <linearGradient id="beam" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#fff6d8" stopOpacity=".28" /><stop offset="1" stopColor="#fff6d8" stopOpacity="0" /></linearGradient>
        <filter id="mist" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7" /></filter>
        <filter id="soft"><feGaussianBlur stdDeviation="2" /></filter>
        <linearGradient id="mound" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#9fbbe0" /></linearGradient>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f8fd3" /><stop offset=".55" stopColor="#8dbbe8" /><stop offset=".85" stopColor="#d4e7f8" /></linearGradient>
        {/* The daytime sky fades out in a soft oval, so it melts into the dark page instead of showing as a box. */}
        <radialGradient id="skyfade" cx=".58" cy=".5" r=".62"><stop offset=".45" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient>
        <mask id="skymask"><rect width="420" height="320" fill="url(#skyfade)" /></mask>
        <radialGradient id="sunglow"><stop offset="0" stopColor="#fff6cf" stopOpacity=".95" /><stop offset=".35" stopColor="#fff6cf" stopOpacity=".35" /><stop offset="1" stopColor="#fff6cf" stopOpacity="0" /></radialGradient>
      </defs>
      <g>
        {/* By day: a winter sky, low sun and a few clouds. Its edges dissolve into the page like the night scene's. */}
        <g className="sc-day" style={{ opacity: day ? 1 : 0 }}>
          <rect width="420" height="300" fill="url(#sky)" mask="url(#skymask)" />
          <circle cx="352" cy="58" r="70" fill="url(#sunglow)" />
          <circle cx="352" cy="58" r="17" fill="#fffbea" />
          <g fill="#fff" filter="url(#soft)">
            {/* Clear of the plume, which runs from the nozzle up and to the right. */}
            <g opacity=".85"><ellipse cx="54" cy="40" rx="38" ry="9" /><ellipse cx="72" cy="33" rx="20" ry="10" /><ellipse cx="40" cy="35" rx="14" ry="8" /></g>
            <g opacity=".65"><ellipse cx="300" cy="138" rx="32" ry="7" /><ellipse cx="316" cy="132" rx="16" ry="8" /></g>
          </g>
        </g>
        {/* By night: no sky of its own, the page background shows through; a crescent moon and stars. */}
        <g className="sc-night" style={{ opacity: day ? 0 : 1 }}>
          <circle cx="356" cy="52" r="22" fill="#e9f1ff" mask="url(#crescent)" />
          {[[40, 34], [90, 18], [170, 12], [210, 32], [262, 16], [300, 40], [404, 92]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.2" fill="#cfe0ff" />)}
        </g>
        {/* Tree line and far snowfield */}
        <path className="sc-tint" d="M0 248 Q110 236 220 244 T420 238 V320 H0Z" fill={day ? "#c3d8ee" : "#1b3d6c"} />
        {PINES.map(([x, h]) => (
          <path key={x} className="sc-tint" fill={day ? "#20403f" : "#04142c"}
            d={`M${x} ${248 - h} l${h * 0.22} ${h * 0.42} h-${h * 0.08} l${h * 0.16} ${h * 0.3} h-${h * 0.08} l${h * 0.14} ${h * 0.28} h-${h * 0.88} l${h * 0.14} -${h * 0.28} h-${h * 0.08} l${h * 0.16} -${h * 0.3} h-${h * 0.08}z`} />
        ))}
        {/* Floodlight lighting up the plume, as backyard snowmakers do at night; off by day */}
        <path className="sc-night" d="M34 262 L250 18 L404 170 Z" fill="url(#beam)" filter="url(#mist)" style={{ opacity: day ? 0 : 1 }} />
        <path d="M30 288 L34 266" stroke="#33445d" strokeWidth="3" />
        <rect x="27" y="258" width="14" height="9" rx="2" fill="#4a5a72" transform="rotate(-40 34 262)" />
        <circle className="sc-night" cx="38" cy="259" r="3" fill="#fff6d8" filter="url(#soft)" style={{ opacity: day ? 0 : 1 }} />
        {/* The growing pile, then the yard in front of it */}
        <path className="pile" d="M150 290 C205 236 255 214 300 214 C345 214 395 236 450 290 Z" fill="url(#mound)" style={{ transform: `scale(${0.3 + 0.7 * pile})` }} />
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
            {/* A faint outline keeps white flakes visible against a pale daytime sky. */}
            <circle className="fy" r={c.r} cx={NX} cy={NY} fill={q === 2 ? "#dcecff" : "#fff"} opacity={c.o} style={c.style}
              stroke={day ? "#7f9fc4" : undefined} strokeWidth={day ? 0.5 : undefined} />
          </g>
        ))}
        {q === 3 && DROPS.map((d, i) => (
          <g key={i} className="fx" style={d.style}>
            <ellipse className="fy" rx="1.3" ry="2.4" cx={NX} cy={NY} fill="var(--q2)" style={d.style} />
          </g>
        ))}
      </g>
    </svg>
    </div>
  );
}

/** A traffic light for the answer: green for ideal or good, yellow for marginal, red for too warm. */
const LIGHT = ["var(--go)", "var(--go)", "var(--maybe)", "var(--stop)"];

/** The answer in three layers: a status label, a short headline, and one sentence with the facts that matter in bold. */
function verdict(f: Forecast, unit: Unit): { status: string; head: string; sub: ReactNode } {
  const now = wall(f.now.time);
  const w = f.windows[0];
  // A closed run ends exactly at the start of hours[end]: read it instead of doing date math across time zones.
  const left = (end: number) => end - f.nowIndex - Number(f.now.time.slice(14, 16)) / 60;
  if (f.now.q < 3) {
    const z = QUALITY[f.now.q];
    const lead = `${z.name}: ${z.about.split(".")[0].toLowerCase()}. `;
    const yes = { status: "Snowmaking on", head: f.now.q < 2 ? "Good to go" : "Worth a try" };
    if (!w || w.start !== f.nowIndex) return { ...yes, sub: <>{lead}But it <b>turns warmer within the hour</b>.</> };
    if (w.open) return { ...yes, sub: <>{lead}The cold holds <b>past the end of the 7-day forecast</b>.</> };
    const h = left(w.end);
    const until = when(wall(f.hours[w.end].time), now).replace(" around ", " at ");
    return { ...yes, sub: <>{lead}The cold holds until <b>{until}</b>, {h < 1 ? <b>less than an hour</b> : <>about <b>{plural(Math.round(h), "hour")}</b></>} from now.</> };
  }
  if (w) {
    // Difference of the displayed (rounded) numbers, so the sentence agrees with the gauge and the line label.
    const gap = unit === "F" ? Math.round(toF(f.now.wbC)) - QUALITY[2].hiF : Math.round(f.now.wbC) - Math.round(SNOW_LINE_C);
    return {
      status: "Snowmaking off",
      head: "Too warm",
      sub: <>{gap < 1 ? "Just above the snow line" : `${gap}° above the snow line`}. Snowmaking opens <b>{w.start === f.nowIndex ? "within the hour" : when(wall(f.hours[w.start].time), now)}</b> for <b>{plural(w.hours, "hour")}{w.open ? " or more" : ""}</b>, reaching {QUALITY[w.q].name.toLowerCase()} conditions.</>,
    };
  }
  return { status: "Off all week", head: "Too warm", sub: <>Wet bulb stays above {deg(SNOW_LINE_C, unit)} for the <b>next 7 days</b>. Keep the guns drained.</> };
}

/** Each of the next 48 hours as one cell, colored by quality: when it's on, and for how long, at a glance. */
function Ribbon({ f }: { f: Forecast }) {
  const hrs = f.hours.slice(f.nowIndex, f.nowIndex + 48);
  // The first cell is "now": color it from the current reading so it agrees with the headline and gauge.
  const qs = hrs.map((h, i) => (i === 0 ? f.now.q : h.q));
  const cold = qs.filter((q) => q < 3).length;
  const days = hrs.flatMap((h, i) => (i >= 6 && h.time.endsWith("T00:00") ? [{ i, d: wall(h.time).toLocaleDateString("en-US", { weekday: "short" }) }] : []));
  return (
    <div className="ribbon">
      <p className="r-head"><b>Next {hrs.length} hours</b><span>{cold ? plural(cold, "snowmaking hour") : "No snowmaking"}</span></p>
      <div className="r-cells" role="img" aria-label={`Next ${hrs.length} hours: ${plural(cold, "snowmaking hour")}`}
        style={{ gridTemplateColumns: `repeat(${hrs.length}, minmax(0, 1fr))` }}>
        {hrs.map((h, i) => <span key={h.time} className={qs[i] === 3 ? "warm" : undefined} style={{ "--z": `var(--q${qs[i]})` } as CSSProperties} />)}
      </div>
      <div className="r-days" aria-hidden="true">
        <span style={{ left: 0 }}>Now</span>
        {days.map(({ i, d }) => <span key={i} style={{ left: `${(i / hrs.length) * 100}%` }}>{d}</span>)}
      </div>
      <p className="r-key" aria-hidden="true">
        {QUALITY.map((z, i) => <span key={z.name} className={i === 3 ? "warm" : undefined} style={{ "--z": `var(--q${i})` } as CSSProperties}>{z.name}</span>)}
      </p>
    </div>
  );
}

/** `children` are the place controls, shown here only while no place is chosen. */
export default function Hero({ place, fc, unit, onRetry, children }: { place: Place | null | undefined; fc: Loaded<Forecast>; unit: Unit; onRetry: () => void; children: ReactNode }) {
  const f = fc.data;
  const v = f && verdict(f, unit);
  useMinute();
  return (
    <section className="band hero" aria-busy={place !== null && !f && !fc.error}>
      <div className="wrap">
        <div className="h-main">
          {place === null ? (
            <>
              <h1>Where are you making snow?</h1>
              <p className="lead">Use your location, or search for a town.</p>
              {children}
            </>
          ) : fc.error ? (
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
              <p className="status" style={{ "--c": LIGHT[f.now.q] } as CSSProperties}>
                <i aria-hidden="true" />{v.status}
              </p>
              <h1>
                <span className="light" style={{ "--c": LIGHT[f.now.q] } as CSSProperties} aria-hidden="true" />
                {v.head}
              </h1>
              <p className="lead">{v.sub}</p>
              <div className="reading">
                <div className="r-main">
                  <span className="num">{deg(f.now.wbC, unit)}</span>
                  <span className="cap">
                    <b>Wet bulb</b>
                    <span className="long">How cold sprayed water gets as it falls. </span>Snow needs {deg(SNOW_LINE_C, unit)} or colder. <a href="#why">Why?</a>
                  </span>
                </div>
                <Gauge wbC={f.now.wbC} unit={unit} />
              </div>
              <dl className="stats">
                <div><dt>Air</dt><dd>{deg(f.now.tempC, unit)}</dd></div>
                <div><dt>Humidity</dt><dd>{Math.round(f.now.rh)}%</dd></div>
                <div><dt>Wind</dt><dd>{Math.round(f.now.windMph)} mph</dd></div>
              </dl>
              <p className="asof">{place?.name}{place?.region && `, ${place.region}`} · {sky(f.now.code)} · as of {clock(wall(f.now.time))}</p>
            </>
          )}
        </div>
        {f && !fc.error && <Ribbon f={f} />}
        <Scene q={f ? f.now.q : null} day={!!f && daylight(f.sun, wallNow(f.timezone))} />
      </div>
    </section>
  );
}
