"use client";

import { QUALITY } from "@snow/shared";
import { useEffect, useState, type CSSProperties } from "react";
import { mistPsi, pageLink, parts, pickMist, snowPerHour, verdict, type Gear } from "@/lib/kit";
import { isNames, load, save } from "@/lib/store";

type Field = keyof Gear;
interface Mine { text: Record<Field, string>; night: 0 | 1 | 2; have: string[] }
const START: Mine = { text: { gpm: "1.2", psi: "2000", cfm: "4.2" }, night: 1, have: [] };
function isMine(x: unknown): x is Mine {
  const m = x as Mine | null;
  return !!m?.text && (["gpm", "psi", "cfm"] as const).every((k) => typeof m.text[k] === "string") && [0, 1, 2].includes(m.night) && isNames(m.have);
}
/** Typical figures for people who don't have theirs to hand. */
const WASHERS = [["Electric", "1.2", "2000"], ["Gas", "2.4", "3000"]] as const;
const COMPRESSORS = [["Small pancake", "2.6"], ["Medium, about 10 gallons", "4.2"], ["Large, 20 gallons or more", "5.5"]] as const;
const NIGHTS = [["Very cold", 0], ["Cold", 1], ["Just cold enough", 2]] as const;

/** Enter a washer and a compressor; get a plain verdict, how much snow to expect, and a shopping list. */
export default function BuildYourOwn() {
  const [mine, setMine] = useState(START);
  const { text, night, have } = mine;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- storage can't be read while the page is prerendered
  useEffect(() => setMine(load("build", isMine) ?? START), []);
  const change = (v: Partial<Mine>) => { const next = { ...mine, ...v }; setMine(next); save("build", next); };

  const gear = { gpm: Number(text.gpm), psi: Number(text.psi), cfm: Number(text.cfm) };
  const bad = (k: Field) => !(gear[k] > 0 && Number.isFinite(gear[k]));
  const ready = !bad("gpm") && !bad("psi") && !bad("cfm");
  const say = ready ? verdict(gear) : null;
  const mist = pickMist(ready ? gear : { gpm: 1.2, psi: 2000, cfm: 4.2 });
  const list = say?.ok ? parts(gear) : [];
  const total = list.reduce((sum, p) => sum + (have.includes(p.id) ? 0 : p.qty * p.cost), 0);
  const perHour = snowPerHour(gear.gpm, night);

  const field = (k: Field, label: string, step: string) => (
    <label htmlFor={`by-${k}`}>
      <span>{label}</span>
      <input id={`by-${k}`} type="number" inputMode="decimal" min="0" step={step} value={text[k]} aria-invalid={bad(k)}
        onChange={(e) => change({ text: { ...text, [k]: e.target.value } })} />
    </label>
  );

  return (
    <main className="band how">
      <div className="wrap">
        <header>
          <p className="eyebrow"><a href="./">← Snowgun</a></p>
          <h1>Build your own snow gun</h1>
          <p className="lead">Tell us what you have. We’ll tell you if it can make snow, how much, and what else you need.</p>
        </header>

        <div className="by-top">
          <div className="by-in">
            <section className="panel" aria-labelledby="by-w">
              <h2 id="by-w">1. Your pressure washer</h2>
              <p className="mute">Pick the closest type, then enter your own numbers if you know them.</p>
              <div className="hw-row">
                {WASHERS.map(([name, gpm, psi]) => (
                  <button key={name} aria-pressed={text.gpm === gpm && text.psi === psi} onClick={() => change({ text: { ...text, gpm, psi } })}>{name}</button>
                ))}
              </div>
              <div className="fields">
                {field("gpm", "Water flow (GPM)", "0.1")}
                {field("psi", "Maximum pressure (PSI)", "100")}
              </div>
              <details>
                <summary>Where do I find these?</summary>
                <p className="mute">
                  Look at the label on the washer, or in its manual. For flow, use the <b>rated</b> GPM. The “max” GPM on the box is often
                  much higher than what you get. For pressure, use the highest PSI you can find, because the parts have to survive it.
                </p>
              </details>
            </section>

            <section className="panel" aria-labelledby="by-c">
              <h2 id="by-c">2. Your air compressor</h2>
              <p className="mute">Air makes the ice seeds that turn mist into snow.</p>
              <div className="hw-row">
                {COMPRESSORS.map(([name, cfm]) => (
                  <button key={name} aria-pressed={text.cfm === cfm} onClick={() => change({ text: { ...text, cfm } })}>{name}</button>
                ))}
              </div>
              <div className="fields">{field("cfm", "Air flow at 90 PSI (CFM)", "0.1")}</div>
              <details>
                <summary>Where do I find this?</summary>
                <p className="mute">It’s on the label as “CFM @ 90 PSI” or “SCFM @ 90 PSI”. Tank size and horsepower don’t tell you this.</p>
              </details>
            </section>
          </div>

          <section className="panel by-out" aria-labelledby="by-r">
            <p className="eyebrow">Your result</p>
            <div aria-live="polite">
              <h2 id="by-r" className="hw-verdict" style={{ "--c": say?.tone ?? "var(--mute)" } as CSSProperties}>{say?.title ?? "Fill in all three numbers"}</h2>
              <p>{say?.body ?? "Each one needs to be more than zero. Not sure? Pick the closest type and we’ll use typical figures."}</p>
            </div>
            {say?.ok && (
              <>
                <div role="group" aria-labelledby="by-n">
                  <p id="by-n"><b>How cold is it?</b></p>
                  <div className="hw-row">
                    {NIGHTS.map(([name, q]) => <button key={q} aria-pressed={night === q} onClick={() => change({ night: q })}>{name}</button>)}
                  </div>
                  <p className="mute">
                    {QUALITY[night].name} snowmaking weather: a wet bulb {night === 0 ? "of 20°F or colder" : `from ${QUALITY[night].loF + 1} to ${QUALITY[night].hiF}°F`}.{" "}
                    <a href="./">Check your forecast</a>
                  </p>
                </div>
                <dl className="by-stats">
                  <div><dt>Snow</dt><dd>{Math.round(perHour)} cu ft</dd><small>an hour</small></div>
                  {/* An 8-hour night spread over 20 by 20 feet, in inches. */}
                  <div><dt>After 8 hours</dt><dd>{Math.round((perHour * 8 * 12) / 400)} in deep</dd><small>over a 20 by 20 ft patch</small></div>
                  <div><dt>Mist nozzles</dt><dd>{mist.length}</dd><small>running near {(Math.round(mistPsi(gear.gpm, mist) / 50) * 50).toLocaleString("en-US")} PSI</small></div>
                </dl>
                <p className="mute">
                  {gear.cfm < 4 && night > 0 && <b>Your compressor may not keep up in this weather, so expect less than this, and wetter. </b>}
                  These are estimates. Wind, humidity and your washer’s real flow all change them.
                </p>
                <p><a href="#by-parts">See your shopping list ↓</a></p>
              </>
            )}
          </section>
        </div>

        {say?.ok && (
          <>
            <section className="panel" aria-labelledby="by-parts">
              <h2 id="by-parts">3. Your shopping list</h2>
              <p className="mute">Tick anything you already own and the total updates. Only count a part if its pressure rating is high enough.</p>
              <ul className="by-list">
                {list.map((p) => {
                  const own = have.includes(p.id);
                  return (
                    <li key={p.id}>
                      <label className={own ? "have" : undefined}>
                        <input type="checkbox" checked={own} onChange={() => change({ have: own ? have.filter((x) => x !== p.id) : [...have, p.id] })} />
                        <span><b>{p.qty > 1 && `${p.qty} × `}{p.name}</b><small>{p.why}</small><small>{p.spec}</small></span>
                        <span className="cost">${p.qty * p.cost}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="by-total" aria-live="polite"><span>Still to buy, before tax and shipping</span><b>about ${Math.round(total / 10) * 10}</b></p>
              <p className="mute">Prices are from December 2026 and will change. You also need an air hose, a garden hose and a sturdy stand.</p>
            </section>

            <section className="panel" aria-labelledby="by-safe">
              <h2 id="by-safe">Before you build it</h2>
              <ul className="by-safe">
                <li><b>This design is calculated, not yet tested.</b> Treat your first run as a test, and keep your distance.</li>
                <li><b>The water jet can cut skin.</b> Never put a hand near a running nozzle, and never undo a hose while the gauge shows pressure.</li>
                <li><b>Check every rating.</b> One weak fitting can burst. The rating on the part must beat your washer’s maximum pressure.</li>
                <li><b>Weigh down the stand and stake both hoses.</b> A raised gun tips easily, and one trip on a hose can pull it over. Hang about 15 lb from the stand’s center hook if its weight limit allows, or put 15 lb on each foot.</li>
                <li><b>Never block the water while the washer runs.</b> Switch the washer off first.</li>
                <li><b>Stop the water before the air,</b> so water can’t run back into the compressor.</li>
                <li><b>Run a gas washer outdoors only.</b> Its exhaust can kill in a garage, even with the door open.</li>
                <li><b>Plug electric gear into GFCI outlets,</b> and keep the plugs out of the spray.</li>
              </ul>
              <p><a href={pageLink("snowmaker")}>See an example snowmaker in 3D, and how it goes together →</a></p>
              <p><a href={pageLink("how-it-works")}>See how a snow gun turns water into snow →</a></p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
