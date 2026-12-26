import { QUALITY, quality, toC, wetBulbC, type Forecast } from "@snow/shared";
import { useState, type CSSProperties } from "react";
import { deg, fromUnit, inUnit, type Unit } from "@/lib/format";
import { pageLink } from "@/lib/kit";
import { Gauge } from "./Hero";

/** Temperature text remembers the unit it was typed in, so switching units converts it instead of reinterpreting it. */
type Typed = { text: string; unit: Unit };

/**
 * The classic snowmaker's chart: wet bulb for each air temperature and humidity, computed with the same formula and
 * zones as the rest of the page, so it can never disagree with the forecast. The cell nearest to the calculator's
 * reading (the current conditions, until the visitor types their own) is outlined.
 */
function WetBulbChart({ unit, now }: { unit: Unit; now?: { tempC: number; rh: number } }) {
  const step = unit === "F" ? 2 : 1;
  const temps = Array.from({ length: 13 }, (_, i) => (unit === "F" ? 38 : 2) - i * step);
  const hums = [20, 30, 40, 50, 60, 70, 80, 90, 100];
  const nowT = now && temps.find((t) => Math.abs(inUnit(now.tempC, unit) - t) <= step / 2);
  const nowH = now && Math.max(20, Math.round(now.rh / 10) * 10);
  return (
    <table className="wb">
      <caption>
        Air temperature runs down the side and humidity across the top. Each number is the wet bulb.
        {nowT != null && " The outlined cell is the closest to the reading in the calculator."}
      </caption>
      <thead>
        <tr>
          <th scope="col">Air</th>
          {hums.map((h) => <th key={h} scope="col">{h}%</th>)}
        </tr>
      </thead>
      <tbody>
        {temps.map((t) => (
          <tr key={t}>
            <th scope="row">{t}°</th>
            {hums.map((h) => {
              const wb = wetBulbC(fromUnit(t, unit), h);
              const q = quality(wb);
              const here = t === nowT && h === nowH;
              return (
                <td key={h} className={`q${q}${here ? " now" : ""}`} aria-current={here || undefined}
                  title={`${t}°${unit} air at ${h}% humidity: ${deg(wb, unit)} wet bulb, ${QUALITY[q].name.toLowerCase()}`}>
                  {Math.round(inUnit(wb, unit))}<span className="sr"> {QUALITY[q].name}</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Calculator({ unit, now, ask }: { unit: Unit; now?: Forecast["now"]; ask: boolean }) {
  const [temp, setTemp] = useState<Typed | null>(null);
  const [rhText, setRh] = useState<string | null>(null);

  // Until edited, the fields show the current conditions.
  const tShown = temp
    ? temp.unit === unit || temp.text.trim() === "" || isNaN(Number(temp.text))
      ? temp.text
      : String(Math.round(inUnit(fromUnit(Number(temp.text), temp.unit), unit)))
    : now ? String(Math.round(inUnit(now.tempC, unit))) : "";
  const rhShown = rhText ?? (now ? String(Math.round(now.rh)) : "");

  // Compute from what was typed (or the exact current reading), not the rounded text shown after a unit switch.
  const tC = temp ? (temp.text.trim() === "" ? NaN : fromUnit(Number(temp.text), temp.unit)) : now ? now.tempC : NaN;
  const rh = rhShown.trim() === "" ? NaN : Number(rhShown);
  const wb = Number.isFinite(tC) && rh >= 1 && rh <= 100 ? wetBulbC(tC, rh) : null;

  return (
    <section className="band">
      <div className={`wrap two${ask ? " solo" : ""}`}>
        <div className="panel">
          <p className="eyebrow">Your thermometer</p>
          <h2>Check your own reading</h2>
          <p className="mute">Forecasts are for a grid point near you. A reading from your own yard is more accurate.</p>
          <div className="fields">
            <label htmlFor="ct">
              <span>Air temperature (°{unit})</span>
              <input id="ct" type="number" inputMode="decimal" step="1" value={tShown} onChange={(e) => setTemp({ text: e.target.value, unit })} />
            </label>
            <label htmlFor="ch">
              <span>Humidity (%)</span>
              <input id="ch" type="number" inputMode="numeric" min="1" max="100" step="1" value={rhShown} onChange={(e) => setRh(e.target.value)} />
            </label>
            {(temp || rhText != null) && now && (
              <button type="button" className="link" onClick={() => { setTemp(null); setRh(null); }}>Use current conditions</button>
            )}
          </div>
          <div className="reading">
          <div className="r-main out" aria-live="polite">
            {wb == null ? (
              (temp || rhText != null) && <span className="mute">Enter a temperature and a humidity from 1 to 100%.</span>
            ) : (
              <>
                <span className="num">{deg(wb, unit)}</span>
                <span className="cap">
                  <b>Wet bulb</b>
                  <span className="chip" style={{ "--c": `var(--q${quality(wb)})` } as CSSProperties}>{QUALITY[quality(wb)].name}</span>{" "}
                  {QUALITY[quality(wb)].about}
                </span>
              </>
            )}
          </div>
          {wb != null && <Gauge wbC={wb} unit={unit} />}
          </div>
        </div>
        <div className="panel">
          <p className="eyebrow">The science</p>
          <h2 id="why">Why wet bulb, not temperature</h2>
          <p>
            Snow guns spray water into the air. As the droplets fall, some of the water evaporates, which cools the rest until it
            freezes. Dry air evaporates more, so{" "}
            <b>{deg(toC(30), unit)}{unit} at 40% humidity makes snow, while {deg(toC(30), unit)}{unit} at 90% doesn’t</b>. The
            wet-bulb temperature folds both numbers into one: how cold a droplet actually gets.
          </p>
          <WetBulbChart unit={unit} now={wb != null ? { tempC: tC, rh } : undefined} />
          <ol className="zones">
            {QUALITY.map((z, i) => (
              <li key={z.name} style={{ "--c": `var(--q${i})` } as CSSProperties}>
                <p>
                  <b>{z.name}</b>{" "}
                  <span className="mute">
                    {i === 0 ? `up to ${deg(toC(z.hiF), unit)}` : i === 3 ? `above ${deg(toC(z.loF), unit)}` : `above ${deg(toC(z.loF), unit)}, up to ${deg(toC(z.hiF), unit)}`}
                  </span>
                </p>
                <p>{z.about}</p>
              </li>
            ))}
          </ol>
          <p className="mute note">Water matters too: the colder it is when it reaches the gun, the drier the snow.</p>
          <p className="note"><a href="how-it-works.html">See how a snow gun turns water into snow →</a></p>
          <p className="note"><a href={pageLink("snowmaker")}>Explore a homemade snowmaker in 3D →</a></p>
          <p className="note"><a href={pageLink("build")}>Build your own: size it for your gear →</a></p>
        </div>
      </div>
    </section>
  );
}
