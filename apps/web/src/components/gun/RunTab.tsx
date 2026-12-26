"use client";

import { useEffect, useState } from "react";
import { load, save } from "@/lib/store";
import Checks from "./Checks";
import { before, expired, FIXES, FRESH, isPlace, RUN_CHECKS, START_STEPS, STEPS, type Phase, type Place } from "./run";

interface Props {
  /** The part to light up, and whether the gun is spraying. */
  show: (part: string | null, spray: boolean) => void;
  /** Called when the card's contents change, to scroll it back to the top. */
  turned: () => void;
  finish: () => void;
}

/** The run to pick up again, or a fresh one. */
export function savedRun(): Place {
  const p = load("gun-run", isPlace);
  return p && !expired(p, Date.now()) ? p : FRESH;
}

/** Walks through one night: check, start, tune, stop. It is a guide only and controls nothing. */
export default function Run({ show, turned, finish }: Props) {
  // Never mounted while prerendering, so storage can be read at once.
  const [place, setPlace] = useState(savedRun);
  const { phase, n, ticks } = place;
  const steps = STEPS[phase], step = steps[n];

  useEffect(() => {
    show(step?.part ?? null, phase === "on");
    turned();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new step changes the picture
  }, [phase, n]);

  // A phone can keep this page in memory for days, so its age is checked again on every return.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && setPlace((p) => (expired(p, Date.now()) ? FRESH : p));
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  const change = (v: Partial<Place>) => {
    const next = { ...place, ...v, at: Date.now() };
    setPlace(next);
    save("gun-run", next);
  };
  const go = (to: Phase, at = 0) => change({ phase: to, n: at });
  const trouble = (to: "help" | "noair") => change({ phase: to, n: 0, from: { phase, n } });
  const next = () => {
    if (n < steps.length - 1) return go(phase, n + 1);
    if (phase === "start") return go("on");
    change(FRESH);
    finish();
  };

  const warning = (
    <div className="gun-trouble">
      <p><b>Something wrong?</b> Switch the washer off first. Stay away from the gun and leave the air on.</p>
      <button onClick={() => trouble("help")}>Show me what to do next</button>
    </div>
  );

  if (phase === "check") return (
    <>
      <p className="eyebrow">Before every run</p>
      <h2>Check these first</h2>
      <p className="gun-warn"><b>This design is calculated, not yet tested.</b> Treat your first run as a test and keep your distance. The app only guides you. It can’t switch anything on or off.</p>
      <Checks list={RUN_CHECKS} done={ticks} onTick={(id) => change({ ticks: ticks.includes(id) ? ticks.filter((x) => x !== id) : [...ticks, id] })} />
      <p><a href="./">See the wet bulb in your forecast</a></p>
      <div className="gun-next one"><button className="solid" onClick={() => go("start")}>Go to the start steps</button></div>
    </>
  );

  if (phase === "on") return (
    <>
      <p className="eyebrow">Running</p>
      <h2>Making snow</h2>
      <p>Stay close by. Check the gauge every few minutes: it should hold steady between 700 and 1,500 PSI.</p>
      {warning}
      <h3>What do you see?</h3>
      <div className="gun-fixes">
        {FIXES.map((f) => (
          // An opened answer scrolls clear of the bottom bar, so its button is in sight.
          <details key={f.sign} name="fix" onToggle={(e) => e.currentTarget.open && e.currentTarget.scrollIntoView({ block: "nearest" })}>
            <summary>{f.sign}</summary>
            <p>{f.fix}</p>
            {f.then && <button onClick={() => trouble(f.then!)}>Show me how to shut down safely</button>}
          </details>
        ))}
      </div>
      <div className="gun-next">
        <button onClick={() => go("start", START_STEPS.length - 1)}>Back</button>
        <button className="solid" onClick={() => go("stop")}>Finish for the night</button>
      </div>
    </>
  );

  return (
    <>
      <div className="gun-bar" aria-hidden="true"><i style={{ width: `${((n + 1) / steps.length) * 100}%` }} /></div>
      <div aria-live="polite">
        <p className="eyebrow">{phase === "start" ? "Start" : phase === "stop" ? "Shut down" : "Safe shutdown"}: step {n + 1} of {steps.length}</p>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      {(phase === "start" || (phase === "stop" && n === 0)) && warning}
      <div className="gun-next">
        <button onClick={() => change(before(place))}>Back</button>
        <button className="solid" onClick={next}>{n < steps.length - 1 ? "Done, next" : phase === "start" ? "It’s running" : "All done"}</button>
      </div>
    </>
  );
}
