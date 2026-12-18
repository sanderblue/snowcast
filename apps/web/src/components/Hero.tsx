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

// Flake paths for the plume, fixed so the picture doesn't change between renders.
const FLAKES = (() => {
  let s = 7;
  const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  return Array.from({ length: 120 }, () => {
    const t = r(), a = -0.95 + r() * 0.5, dist = 60 + t * 230;
    return {
      r: (1.4 + r() * 2.2).toFixed(1),
      style: {
        "--dx": `${(Math.cos(a) * dist).toFixed(0)}px`,
        "--dy": `${(Math.sin(a) * dist * 0.35 + 120 + r() * 50).toFixed(0)}px`,
        "--t": `${(2.4 + r() * 2).toFixed(1)}s`,
        "--d": `-${(r() * 4).toFixed(1)}s`,
      } as CSSProperties,
    };
  });
})();

/** Snow gun on a stand; the plume follows snow quality and drips when it's too warm. */
function Scene({ q }: { q: Quality }) {
  const flakes = FLAKES.slice(0, [120, 90, 55, 0][q]).map((f, i) => (
    <circle key={i} className="flake" r={f.r} cx="146" cy="160" fill={`var(--q${Math.min(q, 1)})`} style={f.style} />
  ));
  const pile = [1, 0.8, 0.5, 0.15][q];
  const sky0 = "#0e2f5c";
  return (
    <svg className="scene" viewBox="0 0 420 320" role="img" aria-label={q === 3 ? "A snow gun dripping water" : "A snow gun spraying snow onto a growing pile"}>
      <defs>
        <linearGradient id="sn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#cfe3f7" /></linearGradient>
        <linearGradient id="mt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#cfd8e3" /><stop offset="1" stopColor="#6d7f96" /></linearGradient>
        <clipPath id="fr"><rect width="420" height="320" rx="28" /></clipPath>
      </defs>
      <g clipPath="url(#fr)">
        <rect width="420" height="320" fill={sky0} />
        <circle cx="356" cy="52" r="22" fill="#e9f1ff" />
        <circle cx="366" cy="46" r="20" fill={sky0} />
        {[[40, 40], [90, 22], [210, 36], [290, 20], [250, 70], [170, 12]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.3" fill="#cfe0ff" />)}
        <path d="M0 250 Q90 226 190 240 T420 232 V320 H0Z" fill="#1d3f6e" />
        <ellipse cx="300" cy={282 - 30 * pile} rx={40 + 90 * pile} ry={14 + 40 * pile} fill="url(#sn)" className="pile" />
        <path d="M0 278 Q140 262 260 276 T420 270 V320 H0Z" fill="url(#sn)" />
        <ellipse cx="95" cy="282" rx="46" ry="6" fill="#9fb8d6" opacity=".6" />
        <path d="M95 182 L62 280 M95 182 L128 280 M95 182 L96 282" stroke="#3a4b63" strokeWidth="5" strokeLinecap="round" />
        <g transform="rotate(-22 95 182)">
          <rect x="70" y="170" width="70" height="20" rx="6" fill="url(#mt)" />
          <path d="M140 168 L156 160 L156 200 L140 192 Z" fill="#e7edf5" />
          <rect x="74" y="173" width="60" height="4" rx="2" fill="#fff" opacity=".6" />
        </g>
        <path d="M74 196 Q40 230 20 290" stroke="#c2412f" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M80 200 Q60 250 70 300" stroke="#2c2f36" strokeWidth="5" fill="none" strokeLinecap="round" />
        {flakes}
        {q === 3 && [0, 1, 2].map((i) => (
          <path key={i} className="flake" d="M150 166q3 5 0 8q-3-3 0-8z" fill="var(--q2)"
            style={{ "--dx": "0px", "--dy": `${96 + i * 6}px`, "--t": "2.2s", "--d": `-${i * 0.7}s` } as CSSProperties} />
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
            {f && ` · ${f.source === "sample" ? "Sample from Dec 17, " : ""}${clock(wall(f.now.time))} · ${sky(f.now.code)}`}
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
        <Scene q={f ? f.now.q : 3} />
      </div>
    </section>
  );
}
