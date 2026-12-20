import { daylight, QUALITY, quality, SNOW_LINE_C, toC, toF, type Forecast, type Place } from "@snow/shared";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { clock, deg, plural, sky, wall, when, type Unit } from "@/lib/format";
import { DeepScene } from "./scene/DeepScene";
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
        <DeepScene q={f ? f.now.q : null} day={!!f && daylight(f.sun, wallNow(f.timezone))} />
      </div>
    </section>
  );
}
