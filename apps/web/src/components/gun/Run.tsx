"use client";

import { useEffect, useState } from "react";
import { load, save } from "@/lib/store";
import Checks from "./Checks";
import { FIXES, RUN_CHECKS, START_STEPS, STOP_STEPS, WASHER_OFF } from "./run";

type Phase = "check" | "start" | "on" | "stop";
interface Place { phase: Phase; n: number; ticks: string[]; at: number }
const STEPS = { check: [], start: START_STEPS, on: [], stop: STOP_STEPS };
const FRESH: Place = { phase: "check", n: 0, ticks: [], at: 0 };
/** A run left open this long is over, so the next one starts with its checks. */
const STALE = 18 * 3600_000;
const isPlace = (x: unknown): x is Place => {
  const p = x as Place | null;
  return !!p && typeof p === "object" && Object.hasOwn(STEPS, p.phase) && Number.isInteger(p.n) && p.n >= 0 && p.n < Math.max(1, STEPS[p.phase].length)
    && Array.isArray(p.ticks) && p.ticks.every((t) => typeof t === "string") && typeof p.at === "number";
};

interface Props {
  /** The part to light up, and whether the gun is spraying. */
  show: (part: string | null, spray: boolean) => void;
  /** Called when the card's contents change, to scroll it back to the top. */
  turned: () => void;
  finish: () => void;
}

/** Walks through one night: check, start, tune, stop. It is a guide only and controls nothing. */
export default function Run({ show, turned, finish }: Props) {
  // Mounted only after a tap, never while prerendering, so storage can be read at once.
  const [place, setPlace] = useState<Place>(() => {
    const p = load("gun-run", isPlace);
    return p && Date.now() - p.at < STALE ? p : FRESH;
  });
  const { phase, n, ticks } = place;
  const steps = STEPS[phase], step = steps[n];

  useEffect(() => {
    show(step?.part ?? null, phase === "on");
    turned();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new step changes the picture
  }, [phase, n]);

  const change = (v: Partial<Place>) => {
    const next = { ...place, ...v, at: Date.now() };
    setPlace(next);
    save("gun-run", next);
  };
  const go = (to: Phase, at = 0) => change({ phase: to, n: at });
  const back = () => {
    if (n > 0) go(phase, n - 1);
    else if (phase === "start") go("check");
    else go("on");
  };
  const next = () => {
    if (n < steps.length - 1) return go(phase, n + 1);
    if (phase === "start") return go("on");
    change(FRESH);
    finish();
  };

  const trouble = (
    <div className="gun-trouble">
      <p><b>Something wrong?</b> Switch the washer off first. Stay away from the gun and leave the air on.</p>
      <button onClick={() => go("stop", WASHER_OFF)}>Show me what to do next</button>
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
      {trouble}
      <h3>What do you see?</h3>
      <div className="gun-fixes">
        {FIXES.map((f) => <details key={f.sign} name="fix"><summary>{f.sign}</summary><p>{f.fix}</p></details>)}
      </div>
      <div className="gun-next">
        <button onClick={() => go("start", START_STEPS.length - 1)}>Back</button>
        <button className="solid" onClick={() => go("stop")}>How to shut down</button>
      </div>
    </>
  );

  return (
    <>
      <div className="gun-bar" aria-hidden="true"><i style={{ width: `${((n + 1) / steps.length) * 100}%` }} /></div>
      <div aria-live="polite">
        <p className="eyebrow">{phase === "start" ? "Start" : "Shut down"}: step {n + 1} of {steps.length}</p>
        <h2>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      {phase === "start" && trouble}
      <div className="gun-next">
        <button onClick={back}>Back</button>
        <button className="solid" onClick={next}>{n < steps.length - 1 ? "Done, next" : phase === "start" ? "It’s running" : "All done"}</button>
      </div>
    </>
  );
}
