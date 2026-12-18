import { SNOW_LINE_C, type History } from "@snow/shared";
import { deg, plural, wall, type Unit } from "@/lib/format";
import type { Loaded } from "./SnowApp";

type Month = { key: number; first: Date; days: (number | null)[] };

function months(h: History): Month[] {
  const start = wall(h.start);
  const out: Month[] = [];
  h.hours.forEach((n, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = d.getFullYear() * 12 + d.getMonth();
    let m = out[out.length - 1];
    if (!m || m.key !== key) out.push((m = { key, first: d, days: Array(31).fill(null) }));
    m.days[d.getDate() - 1] = n;
  });
  return out;
}

const shade = (n: number | null, min: number) =>
  n == null ? "transparent" : n === 0 ? "var(--cell)" : n < min ? "var(--short)" : `var(--q${n >= 16 ? 0 : n >= 10 ? 1 : 2})`;

export default function PastYear({ hist, unit }: { hist: Loaded<History>; unit: Unit }) {
  const h = hist.data;
  if (!h) {
    return (
      <section className="band past">
        <div className="wrap">
          <p className="eyebrow">Last 12 months</p>
          <h2 className={hist.error ? "" : "ghost"}>{hist.error ? "History unavailable" : "Loading the year…"}</h2>
          <p className="mute">{hist.error ? `History isn’t available right now. ${hist.error}` : "Loading last year’s weather…"}</p>
        </div>
      </section>
    );
  }
  const ms = months(h);
  const ok = (n: number | null) => n != null && n >= h.minHours;
  const yes = h.hours.filter(ok).length;
  const top = ms.reduce((a, m) => (m.days.filter(ok).length > a.days.filter(ok).length ? m : a), ms[0]);

  return (
    <section className="band past">
      <div className="wrap">
        <p className="eyebrow">Last 12 months</p>
        <h2>{yes ? plural(yes, "snowmaking day") : "No snowmaking days"}</h2>
        <p className="lead">
          {yes > 0 && <>Most were in <b>{top.first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b>. </>}
          A day counts if it had at least {h.minHours} hours at or below {deg(SNOW_LINE_C, unit)} wet bulb: enough time to set up and build a pile.
        </p>
        <div className="panel">
          <div className="key">
            <span style={{ "--c": "var(--cell)" } as React.CSSProperties}>None</span>
            <span style={{ "--c": "var(--short)" } as React.CSSProperties}>1–{h.minHours - 1} hours, too short</span>
            <span style={{ "--c": "var(--q2)" } as React.CSSProperties}>{h.minHours}–9 hours</span>
            <span style={{ "--c": "var(--q1)" } as React.CSSProperties}>10–15 hours</span>
            <span style={{ "--c": "var(--q0)" } as React.CSSProperties}>16+ hours</span>
          </div>
          <div className="months">
            {ms.map((m) => {
              const label = m.first.toLocaleDateString("en-US", { month: "short", year: "numeric" });
              const count = m.days.filter(ok).length;
              return (
                <div className="mo" key={m.key}>
                  <span>{m.first.toLocaleDateString("en-US", { month: "short", year: "2-digit" })}</span>
                  <div className="cells" role="img" aria-label={`${label}: ${plural(count, "snowmaking day")}`}>
                    {m.days.map((n, i) => (
                      <span key={i} style={{ background: shade(n, h.minHours) }} title={n == null ? undefined : `${m.first.toLocaleDateString("en-US", { month: "short" })} ${i + 1}: ${n} hrs`} />
                    ))}
                  </div>
                  <b>{count ? <>{count}<span className="wide"> {count === 1 ? "day" : "days"}</span></> : "—"}</b>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
