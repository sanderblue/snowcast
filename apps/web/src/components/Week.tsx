import { QUALITY, SNOW_LINE_C, toC, type Forecast } from "@snow/shared";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { deg, hour, inUnit, plural, wall, weekday, when, type Unit } from "@/lib/format";
import type { Loaded } from "./SnowApp";

function useWidth<T extends Element>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const PAD = { l: 40, r: 8, t: 18, b: 28 };
const H = 300;

function Chart({ f, unit }: { f: Forecast; unit: Unit }) {
  const [ref, W] = useWidth<SVGSVGElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = f.hours.length;
  // Until an hour is picked, show the current reading, so the readout always agrees with the verdict above.
  const p = hover == null ? f.now : f.hours[hover];

  const vals = f.hours.map((h) => inUnit(h.wbC, unit));
  // Hours count as cold until they display as one degree above the snow line, so draw the line where the rule flips.
  const line = inUnit(toC(QUALITY[2].hiF + 0.5), unit);
  const lo = Math.floor(Math.min(...vals, line) - 3);
  const hi = Math.ceil(Math.max(...vals, line) + 3);
  const X = (k: number) => PAD.l + ((W - PAD.l - PAD.r) * k) / (n - 1);
  const Y = (y: number) => PAD.t + ((H - PAD.t - PAD.b) * (hi - y)) / (hi - lo);
  const step = unit === "F" ? 10 : 5;
  const ticks: number[] = [];
  for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) ticks.push(y);
  // The shaded area is tinted by quality: blue near the line, whiter where colder (better snow).
  const edge = (fEdge: number) => Math.max(0, Math.min(1, (Y(inUnit(toC(fEdge), unit)) - Y(line)) / Math.max(1, Y(lo) - Y(line))));
  const tint: [number, number][] = [[0, 2], [edge(24.5), 2], [edge(24.5), 1], [edge(20.5), 1], [edge(20.5), 0], [1, 0]];
  const pts = vals.map((y, k) => `${X(k).toFixed(1)},${Y(y).toFixed(1)}`);
  const days = f.hours.map((h, k) => ({ d: wall(h.time), k }));

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - box.left - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1)))));
  };
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 24, PageUp: -24 }[e.key];
    if (!d) return;
    e.preventDefault();
    setHover((h) => Math.max(0, Math.min(n - 1, (h ?? f.nowIndex) + d)));
  };

  return (
    <>
      <p className="read" aria-live="polite">
        <span className="t">{hover == null ? "Now" : `${weekday(wall(p.time)).slice(0, 3)} ${hour(wall(p.time))}`}</span>
        <span className="v">{deg(p.wbC, unit)}</span>
        <span className="mute">wet bulb</span>
        <span className="chip" style={{ "--c": `var(--q${p.q})` } as CSSProperties}>{QUALITY[p.q].name}</span>
        <span className="mute">air {deg(p.tempC, unit)} · {Math.round(p.rh)}%</span>
      </p>
      <svg ref={ref} className="chart" height={H} tabIndex={0} onPointerDown={pick} onPointerMove={pick}
        // A finger lifting also counts as leaving, so on touch the picked hour stays until the next tap.
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
        onKeyDown={keys} onBlur={() => setHover(null)}
        aria-label="Hourly wet-bulb temperature for the next 7 days. Use the arrow keys to step through hours.">
        {W > 0 && (
          <>
            <defs>
              <clipPath id="below"><rect x="0" y={Y(line)} width={W} height={H} /></clipPath>
              <linearGradient id="tint" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={Y(line)} y2={Y(lo)}>
                {tint.map(([o, q], k) => <stop key={k} offset={o} style={{ stopColor: `var(--q${q})`, stopOpacity: [0.8, 0.65, 0.5][q] }} />)}
              </linearGradient>
            </defs>
            {ticks.map((y) => (
              <g key={y}>
                <line x1={PAD.l} x2={W - PAD.r} y1={Y(y)} y2={Y(y)} className="grid" />
                <text x={PAD.l - 6} y={Y(y) + 4} textAnchor="end">{y}°</text>
              </g>
            ))}
            {days.filter(({ d }) => d.getHours() === 0).map(({ k }) => (
              <line key={k} x1={X(k)} x2={X(k)} y1={PAD.t} y2={H - PAD.b} className="grid" />
            ))}
            {days.filter(({ d }) => d.getHours() === 12).map(({ d, k }) => (
              <text key={k} x={X(k)} y={H - 8} textAnchor="middle">
                {W < 520 ? weekday(d).slice(0, 1) : `${weekday(d).slice(0, 3)} ${d.getDate()}`}
              </text>
            ))}
            <path clipPath="url(#below)" d={`M${X(0)},${Y(line)} L${pts.join(" L")} L${X(n - 1)},${Y(line)}Z`} fill="url(#tint)" />
            <line x1={PAD.l} x2={W - PAD.r} y1={Y(line)} y2={Y(line)} stroke="var(--q3)" strokeWidth="1.5" strokeDasharray="5 5" />
            <polyline points={pts.join(" ")} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
            <text x={W - PAD.r} y={Y(line) - 6} textAnchor="end" className="warn">Snow line {deg(SNOW_LINE_C, unit)}</text>
            <rect x={PAD.l} y={PAD.t} width={Math.max(0, X(f.nowIndex) - PAD.l)} height={H - PAD.t - PAD.b} fill="var(--bg)" opacity=".6" />
            <line x1={X(f.nowIndex)} x2={X(f.nowIndex)} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeDasharray="2 3" />
            <text x={X(f.nowIndex) + 4} y={PAD.t + 10} className="now">Now</text>
            {hover != null && (
              <g>
                <line x1={X(hover)} x2={X(hover)} y1={PAD.t} y2={H - PAD.b} stroke="var(--mute)" />
                <circle cx={X(hover)} cy={Y(vals[hover])} r="6" fill="var(--ink)" stroke={`var(--q${p.q})`} strokeWidth="3" className="dot" />
              </g>
            )}
          </>
        )}
      </svg>
    </>
  );
}

export default function Week({ fc, unit }: { fc: Loaded<Forecast>; unit: Unit }) {
  const f = fc.data;
  if (!f) {
    return (
      <section className="band">
        <div className="wrap">
          <p className="eyebrow">Next 7 days</p>
          <h2 className="ghost">Loading the week…</h2>
          <div className="panel"><div className="chart ghost-box" /></div>
        </div>
      </section>
    );
  }

  const now = wall(f.now.time);
  const total = f.windows.reduce((s, w) => s + w.hours, 0);
  const longest = f.windows.reduce<(typeof f.windows)[number] | null>((a, w) => (!a || w.hours > a.hours ? w : a), null);
  const n = f.hours.length;
  // Closed runs end exactly at the start of hours[k], so every label reads an hour's own wall-clock time.
  const at = (k: number) => { const d = wall(f.hours[k].time); return `${weekday(d).slice(0, 3)} ${hour(d)}`; };

  return (
    <section className="band" id="week">
      <div className="wrap">
        <p className="eyebrow">Next 7 days</p>
        <h2>{total ? plural(total, "snowmaking hour") : "No snowmaking hours"}</h2>
        <p className="lead">
          {longest ? (
            <>Longest run {longest.start === f.nowIndex ? <b>is under way now</b> : <>starts <b>{when(wall(f.hours[longest.start].time), now)}</b></>}. </>
          ) : "The wet bulb never drops below the snow line."}
          {total > 0 && "Shaded hours are cold enough to make snow: the whiter, the better. "}
          Touch or point at the chart to read any hour.
        </p>
        <div className="panel">
          <Chart f={f} unit={unit} />
          {f.windows.length > 0 && (
            <ol className="wins" aria-label="Snowmaking windows">
              {f.windows.map((w) => (
                <li key={w.start} className="win" style={{ "--c": `var(--q${w.q})` } as CSSProperties}>
                  <p>
                    <b>{w.start === f.nowIndex ? "Now" : at(w.start)} → {w.open ? "beyond the forecast" : at(w.end)}</b>
                    <span className="mute">{w.hours}{w.open ? "+" : ""} {w.hours === 1 && !w.open ? "hr" : "hrs"} · down to {deg(w.minWbC, unit)}</span>
                    <span className="chip">{QUALITY[w.q].name}</span>
                    {w === longest && f.windows.length > 1 && <i>Longest</i>}
                  </p>
                  <div className="lane">
                    <div style={{ left: `${(w.start / n) * 100}%`, width: `${(w.hours / n) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
