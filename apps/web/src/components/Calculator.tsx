import { QUALITY, quality, toC, wetBulbC, type Forecast } from "@snow/shared";
import { useState, type CSSProperties } from "react";
import { deg, fromUnit, inUnit, type Unit } from "@/lib/format";
import { Gauge } from "./Hero";

/** Temperature text remembers the unit it was typed in, so switching units converts it instead of reinterpreting it. */
type Typed = { text: string; unit: Unit };

export default function Calculator({ unit, now }: { unit: Unit; now?: Forecast["now"] }) {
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
      <div className="wrap two">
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
            Snow guns spray water into the air. As droplets fall, some evaporate, which cools the rest until they freeze. Dry air
            evaporates more, so <b>30°F at 40% humidity makes snow, while 30°F at 90% doesn’t</b>. Wet-bulb temperature folds both
            numbers into one: the temperature a droplet actually reaches.
          </p>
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
        </div>
      </div>
    </section>
  );
}
