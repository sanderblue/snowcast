"use client";

import { useEffect, useRef, useState } from "react";
import { pageLink } from "@/lib/kit";
import { isNames, load, save } from "@/lib/store";
import Checks from "./Checks";
import type { Gun, View } from "./engine";
import data from "./gun.json";
import Run, { savedRun } from "./RunTab";
import { BUILD_CHECKS } from "./run";

type Kind = keyof typeof data.kinds;
const { pieces, steps, extras } = data;
const kinds = Object.entries(data.kinds) as [Kind, (typeof data.kinds)[Kind]][];
const usd = (v: number) => `$${v.toFixed(2)}`;
const isStep = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < steps.length;

/** "Street tee + Hex nipple", or "2 × Mist nozzle". */
const adds = (n: number) => kinds.flatMap(([id, k]) => {
  const count = pieces.filter((p) => p.kind === id && steps[n].ids.includes(p.id)).length;
  return count ? [`${count > 1 ? `${count} × ` : ""}${k.name}`] : [];
}).join(" + ");

const START: View = { sel: null, explode: 0, step: null, flow: false, spray: false, cut: false };
const SHOW = [["flow", "Water and air"], ["spray", "Spray"], ["cut", "Cut open"]] as const;

/** The snow gun in 3D, for phones first: Explore takes it apart, Build puts it together one step at a time, Run starts and stops it safely. */
export default function SnowGun() {
  const [tab, setTab] = useState<"explore" | "build" | "run">("explore");
  const [view, setView] = useState(START);
  const [labels, setLabels] = useState(true);
  const [options, setOptions] = useState(false);
  const [step, setStep] = useState(0);
  const [have, setHave] = useState<string[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [run, setRun] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const gun = useRef<Gun | null>(null);
  const live = useRef(view);
  /** A part to go to once the model has caught up with the view, or "" for the whole gun. */
  const goal = useRef<string | null>(null);
  const list = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLElement>(null);

  const tabNow = useRef(tab);
  const piece = pieces.find((p) => p.id === view.sel);
  const kind = piece && data.kinds[piece.kind as Kind];

  // A phone that locks mid-build comes back to the same step.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- storage can't be read while the page is prerendered
    setStep(load("gun-step", isStep) ?? 0);
    setHave(load("gun-have", isNames) ?? []);
    setChecked(load("gun-checks", isNames) ?? []);
    // Someone back from another page with the gun running needs these steps at once.
    if (savedRun().phase !== "check") setTab("run");
  }, []);

  useEffect(() => {
    const stop = new AbortController(), began = performance.now();
    let mine: Gun | null = null;
    import("./engine")
      .then(({ startGun }) => startGun(stage.current!, live.current, {
        pick: (id) => setView((v) => (tabNow.current === "explore" ? { ...v, sel: id } : v)),
        // Start again, unless it only just started: then this device can't keep it going.
        lost: () => { if (performance.now() - began > 5000) setRun(run + 1); else setState("failed"); },
      }, stop.signal))
      .then((g) => {
        if (!g) return;
        if (stop.signal.aborted) return g.stop();
        mine = gun.current = g;
        g.set(live.current);
        setState("ready");
      })
      .catch((e) => {
        if (stop.signal.aborted) return;
        console.error(e);
        setState("failed");
      });
    return () => { stop.abort(); mine?.stop(); gun.current = null; };
  }, [run]);

  useEffect(() => {
    live.current = view;
    tabNow.current = tab;
    gun.current?.set(view);
    if (goal.current) gun.current?.focus(goal.current);
    else if (goal.current === "") gun.current?.reset();
    goal.current = null;
  }, [view, tab]);

  // A new part or step starts at the top of its card.
  useEffect(() => { card.current?.scrollTo(0, 0); }, [tab, view.sel, view.step]);

  const change = (v: Partial<View>) => setView((was) => ({ ...was, ...v }));
  const goTo = (n: number) => {
    setStep(n);
    save("gun-step", n);
    setView({ ...START, step: n });
  };
  /** The whole gun, for a tab's opening screen. */
  const whole = (t: typeof tab) => { setTab(t); goal.current = ""; setView(START); };
  // Build opens on its checklist until the first piece is on.
  const build = () => { if (step > 0) { setTab("build"); goTo(step); } else whole("build"); };
  const open = (id: string) => {
    list.current?.close();
    goal.current = id;
    if (tab === "explore") change({ sel: id });
    else { setTab("explore"); setView({ ...START, sel: id }); }
  };
  const flip = (was: string[], id: string) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]);
  const tick = (id: string) => { const next = flip(have, id); setHave(next); save("gun-have", next); };
  const check = (id: string) => { const next = flip(checked, id); setChecked(next); save("gun-checks", next); };
  const total = [...kinds.map(([id, k]) => ({ id: id as string, cost: k.cost })), ...extras.map((e) => ({ id: e.name, cost: e.cost }))]
    .reduce((sum, p) => sum + (have.includes(p.id) ? 0 : p.cost), 0);

  return (
    <main className="gun">
      <h1 className="sr">Snow gun in 3D</h1>
      <header className="gun-top">
        <a href="./">← Snowgun</a>
        <div className="gun-tabs" role="group" aria-label="What to do">
          <button aria-pressed={tab === "explore"} onClick={() => whole("explore")}>Explore</button>
          <button aria-pressed={tab === "build"} onClick={build}>Build</button>
          <button aria-pressed={tab === "run"} onClick={() => { if (tab !== "run") whole("run"); }}>Run</button>
        </div>
        <button onClick={() => list.current?.showModal()}>Parts</button>
      </header>

      <div className={`gun-stage${tab === "run" ? " only" : labels && tab === "explore" ? "" : " bare"}`} ref={stage}>
        <div className="gun-tags" aria-hidden="true">
          {pieces.map((p) => (
            <span key={p.id} data-id={p.id} hidden className={p.id === view.sel ? "on" : undefined}>
              {data.kinds[p.kind as Kind].n}{p.id === view.sel && <b>{p.name}</b>}
            </span>
          ))}
        </div>
        {state === "ready" && <button className="gun-reset" onClick={() => gun.current?.reset()}>Reset view</button>}
        {state !== "ready" && (
          <p className="gun-msg" role="status">
            {state === "loading" ? "Loading the 3D model…" : "The 3D model can’t be shown on this device. The parts list and all the steps still work."}
          </p>
        )}
      </div>

      <section className="gun-card" ref={card} aria-label={tab === "run" ? "Run steps" : tab === "build" ? "Build step" : "Part details"}>
        {tab === "run" ? (
          <Run
            show={(sel, spray) => setView({ ...START, sel, spray })}
            turned={() => card.current?.scrollTo(0, 0)}
            finish={() => whole("explore")}
          />
        ) : tab === "build" && view.step === null ? (
          <>
            <p className="eyebrow">Before you build</p>
            <h2>Check these first</h2>
            <p>Do this before you buy anything. It can save you from ordering parts that don’t fit.</p>
            <Checks list={BUILD_CHECKS} done={checked} onTick={check} />
            <div className="gun-next one"><button className="solid" onClick={() => goTo(0)}>Go to the build steps</button></div>
          </>
        ) : view.step !== null ? (
          <>
            <div className="gun-bar" aria-hidden="true"><i style={{ width: `${((view.step + 1) / steps.length) * 100}%` }} /></div>
            <div aria-live="polite">
              <p className="eyebrow">Step {view.step + 1} of {steps.length}</p>
              <h2>{adds(view.step)}</h2>
              <p>{steps[view.step].text}</p>
            </div>
            <p className="gun-warn"><b>High pressure can cut skin and burst weak parts.</b> Only use fittings rated above your washer’s maximum. This design is calculated, not yet tested.</p>
            <div className="gun-next">
              <button onClick={() => (step > 0 ? goTo(step - 1) : whole("build"))}>Back</button>
              {view.step < steps.length - 1
                ? <button className="solid" onClick={() => goTo(step + 1)}>Next</button>
                : <button className="solid" onClick={() => { setStep(0); save("gun-step", 0); whole("run"); }}>Next: first run</button>}
            </div>
          </>
        ) : piece && kind ? (
          <>
            <div className="gun-head">
              <div aria-live="polite"><h2>{piece.name}</h2><p>{kind.does}</p></div>
              <button onClick={() => change({ sel: null })}>Close</button>
            </div>
            {kind.ask && <p className="gun-ask"><b>{kind.ask}</b></p>}
            <details>
              <summary>Details and where to buy</summary>
              <dl>
                <div><dt>Type</dt><dd>{kind.spec}</dd></div>
                <div><dt>Rated</dt><dd>{kind.rated}</dd></div>
                <div><dt>Cost</dt><dd>{usd(kind.cost)}{kind.pack ? ` for a ${kind.pack}` : kind.qty > 1 ? ` for ${kind.qty}` : ""}</dd></div>
                <div><dt>Buy</dt><dd><a href={kind.url} target="_blank" rel="noopener">{kind.sku}</a></dd></div>
              </dl>
              <p>{kind.fit}</p>
            </details>
          </>
        ) : (
          <>
            <p className="mute">Tap a part to see what it does. Drag to turn, pinch to zoom, double-tap to go closer.</p>
            {options && (
              <div className="hw-row" role="group" aria-label="Show">
                <button aria-pressed={labels} onClick={() => setLabels(!labels)}>Labels</button>
                {/* Water, air and spray only make sense on a gun that's together. */}
                {SHOW.map(([k, name]) => (
                  <button key={k} aria-pressed={view[k]} onClick={() => change({ [k]: !view[k], ...(k !== "cut" && !view[k] && { explode: 0 }) })}>{name}</button>
                ))}
              </div>
            )}
            <div className="gun-ctl">
              <label>
                <span>Take apart</span>
                <input type="range" min="0" max="100" value={Math.round(view.explode * 100)}
                  onChange={(e) => change({ explode: Number(e.target.value) / 100, flow: false, spray: false })} />
              </label>
              <button aria-expanded={options} onClick={() => setOptions(!options)}>View</button>
            </div>
          </>
        )}
      </section>

      <dialog className="gun-list" ref={list} aria-labelledby="gun-list-h" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <div>
          <header>
            <h2 id="gun-list-h">Parts</h2>
            <button onClick={() => list.current?.close()}>Close</button>
          </header>
          <p className="mute">Tick what you already own. Tap a name to see it in 3D.</p>
          <ul>
            {kinds.map(([id, k]) => (
              <li key={id}>
                <input type="checkbox" aria-label={`I have the ${k.name.toLowerCase()}`} checked={have.includes(id)} onChange={() => tick(id)} />
                <button className="link" onClick={() => open(pieces.find((p) => p.kind === id)!.id)}>{k.n}. {k.qty > 1 && `${k.qty} × `}{k.name}</button>
                <span className="cost">{usd(k.cost)}</span>
                <small>{k.spec}. {k.rated}. <a href={k.url} target="_blank" rel="noopener">{k.sku}</a>{k.ask && <b> {k.ask}.</b>}</small>
              </li>
            ))}
            {extras.map((e) => (
              <li key={e.name}>
                <input type="checkbox" aria-label={`I have the ${e.name.toLowerCase()}`} checked={have.includes(e.name)} onChange={() => tick(e.name)} />
                <span>{e.name}</span>
                <span className="cost">{usd(e.cost)}</span>
                <small>{e.does}. <a href={e.url} target="_blank" rel="noopener">{e.sku}</a>{e.ask && <b> {e.ask}.</b>}</small>
              </li>
            ))}
          </ul>
          <p className="by-total" aria-live="polite"><span>Still to buy, before tax and shipping</span><b>about ${Math.round(total / 10) * 10}</b></p>
          <p className="mute">Prices are from December 2026. The washer, compressor, garden hose and stand are not included.</p>
          <details>
            <summary>How we worked this out</summary>
            <p>
              This gun is sized for a washer rated at 1.1 gallons a minute and 3,000 PSI, and a compressor that makes 4.3 CFM at 90 PSI. Two
              size 1.0 nozzles should run near 1,040 PSI, which makes fine mist. <b>It has been calculated, not yet built or tested.</b>
            </p>
            <p><a href={pageLink("build")}>Have different gear? Size it for yours →</a></p>
          </details>
        </div>
      </dialog>
    </main>
  );
}
