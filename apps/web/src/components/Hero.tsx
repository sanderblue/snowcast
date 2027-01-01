import { daylight, QUALITY, quality, SNOW_LINE_C, toC, toF, type Forecast, type Hour, type Place } from "@snow/shared";
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clock, deg, hour, plural, sky, wall, when, type Unit } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { amount } from "@/lib/snowmap";
import { toMap } from "./Ground";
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

/** One hour in words: when, the wet bulb and what it makes, and the air behind it. Past 10 mph, wind blows the plume around. */
function hourText(h: Omit<Hour, "q">, q: number, first: boolean, unit: Unit) {
  const d = wall(h.time);
  const at = first ? "Now" : `${d.toLocaleDateString("en-US", { weekday: "short" })} ${hour(d)}`;
  const wind = `${Math.round(h.windMph)} mph wind${h.windMph > 10 ? ", gusty for snowmaking" : ""}`;
  return { at, wb: `${deg(h.wbC, unit)} wet bulb · ${QUALITY[q].name}`, air: `Air ${deg(h.tempC, unit)}, ${Math.round(h.rh)}% humidity, ${wind}` };
}

/** Each of the next 48 hours as one cell, colored by quality: when it's on, and for how long, at a glance. Hover, tap,
 *  drag along it or use the arrow keys to read any hour. */
function Ribbon({ f, unit }: { f: Forecast; unit: Unit }) {
  const [pick, setPick] = useState<number | null>(null);
  const hrs = f.hours.slice(f.nowIndex, f.nowIndex + 48);
  // The first cell is "now": color it from the current reading so it agrees with the headline and gauge.
  const qs = hrs.map((h, i) => (i === 0 ? f.now.q : h.q));
  const at = (i: number) => hourText(i === 0 ? f.now : hrs[i], qs[i], i === 0, unit);
  const shown = pick === null ? null : at(Math.min(pick, hrs.length - 1));
  const fromX = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const i = Math.max(0, Math.min(hrs.length - 1, Math.floor(((e.clientX - b.left) / b.width) * hrs.length)));
    if (i !== pick && e.pointerType !== "mouse") tap("tick");
    setPick(i);
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = pick ?? 0, n = hrs.length - 1;
    const next = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: n, PageUp: i + 6, PageDown: i - 6 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setPick(Math.max(0, Math.min(n, pick === null && e.key.startsWith("Arrow") ? 0 : next)));
  };
  const cold = qs.filter((q) => q < 3).length;
  const days = hrs.flatMap((h, i) => (i >= 6 && i < hrs.length - 3 && h.time.endsWith("T00:00") ? [{ i, d: wall(h.time).toLocaleDateString("en-US", { weekday: "short" }) }] : []));
  return (
    <div className="ribbon">
      <p className="r-head"><b>Next {hrs.length} hours</b><span>{cold ? plural(cold, "snowmaking hour") : "No snowmaking"}</span></p>
      <div className="r-cells" role="slider" tabIndex={0} aria-label={`Next ${hrs.length} hours: ${plural(cold, "snowmaking hour")}`}
        aria-valuemin={0} aria-valuemax={hrs.length - 1} aria-valuenow={pick ?? 0}
        aria-valuetext={(() => { const t = at(pick ?? 0); return `${t.at}: ${t.wb}. ${t.air}`; })()}
        style={{ gridTemplateColumns: `repeat(${hrs.length}, minmax(0, 1fr))` }}
        onPointerDown={(e) => { fromX(e); if (e.pointerType !== "mouse") e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (e.pointerType === "mouse" || e.buttons) fromX(e); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setPick(null); }}
        onKeyDown={key} onBlur={() => setPick(null)}>
        {hrs.map((h, i) => <span key={h.time} className={[qs[i] === 3 && "warm", i === pick && "on"].filter(Boolean).join(" ") || undefined} style={{ "--z": `var(--q${qs[i]})` } as CSSProperties} />)}
      </div>
      <div className="r-days" aria-hidden="true">
        <span style={{ left: 0 }}>Now</span>
        {days.map(({ i, d }) => <span key={i} style={{ left: `${(i / hrs.length) * 100}%` }}>{d}</span>)}
      </div>
      {/* Fixed height, so reading an hour doesn't shift the page. */}
      <p className="r-pick" aria-hidden="true">
        {shown ? <><b>{shown.at}</b> {shown.wb}<span>{shown.air}</span></> : <span>Slide along the hours to see each one.</span>}
      </p>
      <p className="r-key" aria-hidden="true">
        {QUALITY.map((z, i) => <span key={z.name} className={i === 3 ? "warm" : undefined} style={{ "--z": `var(--q${i})` } as CSSProperties}>{z.name}</span>)}
      </p>
    </div>
  );
}

/** `children` are the place controls, shown here only while no place is chosen. `back` leads to the visitor's own place from one they are only looking at. */
export default function Hero({ place, fc, unit, mm, back, onRetry, children }: { place: Place | null | undefined; fc: Loaded<Forecast>; unit: Unit; mm?: number; back?: ReactNode; onRetry: () => void; children: ReactNode }) {
  const f = fc.data;
  const v = f && verdict(f, unit);
  useMinute();
  return (
    <section className="band hero" aria-busy={place !== null && !f && !fc.error}>
      <div className="wrap">
        <div className="h-main">
          {back}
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
                {place && mm !== undefined && <div><dt>On the ground</dt><dd><a {...toMap(place)}>{amount(mm, unit)}</a></dd></div>}
              </dl>
              <p className="asof">{place?.name}{place?.region && `, ${place.region}`} · {sky(f.now.code)} · as of {clock(wall(f.now.time))}</p>
            </>
          )}
        </div>
        {f && !fc.error && <Ribbon f={f} unit={unit} />}
        <DeepScene q={f ? f.now.q : null} day={!!f && daylight(f.sun, wallNow(f.timezone))} />
      </div>
    </section>
  );
}
