"use client";

import type { Forecast, History, Place } from "@snow/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import type { Unit } from "@/lib/format";
import Calculator from "./Calculator";
import Hero from "./Hero";
import PastYear from "./PastYear";
import Week from "./Week";

/** Result of a request for one place; "loading" is any key that doesn't match the current place. */
export type Loaded<T> = { key: string; data?: T; error?: string };

const keyOf = (p: Place) => `${p.lat},${p.lon}`;
const sameKey = (a: Place, b: Place) => keyOf(a) === keyOf(b);

function isPlace(x: unknown): x is Place {
  const p = x as Place;
  return !!p && typeof p.name === "string" && typeof p.region === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

// Browser storage may be missing, full or hold old shapes: every read and write is allowed to fail.
function load<T>(k: string, ok: (x: unknown) => x is T): T | undefined {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`snowcast:${k}`) ?? "null");
    return ok(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
function save(k: string, v: unknown) {
  try {
    localStorage.setItem(`snowcast:${k}`, JSON.stringify(v));
  } catch {}
}

/** Searched places shown after the featured ones: newest last, at most 6, no duplicates. */
function addRecent(featured: Place[], recent: Place[], p: Place): Place[] {
  if ([...featured, ...recent].some((x) => sameKey(x, p))) return recent;
  return [...recent, p].slice(-6);
}

function placeFromUrl(): Place | undefined {
  const s = new URLSearchParams(location.search);
  const p = { name: (s.get("name") ?? "").slice(0, 80), region: (s.get("region") ?? "").slice(0, 80), lat: Number(s.get("lat")), lon: Number(s.get("lon")) };
  return s.has("lat") && s.has("lon") && p.name && isPlace(p) ? p : undefined;
}

export default function SnowApp() {
  const [unit, setUnitState] = useState<Unit>("F");
  const [featured, setFeatured] = useState<Place[]>([]);
  const [recent, setRecent] = useState<Place[]>([]);
  const [place, setPlace] = useState<Place | null>(null);
  const [bootError, setBootError] = useState("");
  const [forecast, setForecast] = useState<Loaded<Forecast>>({ key: "" });
  const [past, setPast] = useState<Loaded<History>>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searchMsg, setSearchMsg] = useState("");
  const searchBox = useRef<HTMLInputElement>(null);
  // Only the latest search may update the results; picking a place cancels any search still running.
  const searching = useRef<AbortController | null>(null);
  function stopSearch() {
    searching.current?.abort();
    searching.current = null;
  }

  const [boot, setBoot] = useState(0);
  useEffect(() => {
    api.featured().then(
      (feat) => {
        const saved = (load("recent", (x): x is unknown[] => Array.isArray(x)) ?? []).filter(isPlace);
        const start = placeFromUrl() ?? load("place", isPlace) ?? feat[0];
        setUnitState(load("unit", (x): x is Unit => x === "F" || x === "C") ?? "F");
        setFeatured(feat);
        setRecent(addRecent(feat, saved, start));
        setPlace(start);
      },
      () => setBootError("Can’t reach the Snowcast API. Is it running?"),
    );
  }, [boot]);

  useEffect(() => {
    if (!place) return;
    const key = keyOf(place);
    const ac = new AbortController();
    const fail = (set: typeof setForecast | typeof setPast) => (e: Error) => {
      if (!ac.signal.aborted) set({ key, error: e.message });
    };
    api.forecast(place, ac.signal).then((data) => setForecast({ key, data }), fail(setForecast));
    api.history(place, ac.signal).then((data) => setPast({ key, data }), fail(setPast));
    save("place", place);
    const q = new URLSearchParams({ name: place.name, region: place.region, lat: String(place.lat), lon: String(place.lon) });
    window.history.replaceState(null, "", `?${q}`);
    return () => ac.abort();
  }, [place, attempt]);

  const key = place ? keyOf(place) : "";
  const fc = forecast.key === key ? forecast : { key };
  const hist = past.key === key ? past : { key };
  const places = [...featured, ...recent];

  function setUnit(u: Unit) {
    setUnitState(u);
    save("unit", u);
  }

  function choose(p: Place) {
    stopSearch();
    if (searchBox.current) searchBox.current.value = "";
    setResults(null);
    setSearchMsg("");
    const next = addRecent(featured, recent, p);
    setRecent(next);
    save("recent", next);
    setPlace(p);
  }

  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    stopSearch();
    if (q.length < 2) return setSearchMsg("Type at least two letters.");
    const ac = (searching.current = new AbortController());
    setSearchMsg("Searching…");
    try {
      const found = await api.search(q, ac.signal);
      if (ac.signal.aborted) return;
      setResults(found);
      setSearchMsg(found.length ? "" : `No town called “${q}” found.`);
    } catch (err) {
      if (ac.signal.aborted) return;
      setResults(null);
      setSearchMsg((err as Error).message);
    }
  }

  return (
    <>
      <header className="band top">
        <div className="brand">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" />
          </svg>
          Snowcast
        </div>
        <div className="chips" role="group" aria-label="Places">
          {places.map((p) => (
            <button key={keyOf(p)} aria-pressed={!!place && sameKey(p, place)} onClick={() => { stopSearch(); setResults(null); setSearchMsg(""); setPlace(p); }}>
              {p.name}
            </button>
          ))}
        </div>
        <form role="search" onSubmit={search}>
          <input ref={searchBox} id="q" name="q" type="search" placeholder="Search a town" aria-label="Search a town" maxLength={80} autoComplete="off" />
          <button>Go</button>
        </form>
        <div className="chips" role="group" aria-label="Units">
          {(["F", "C"] as const).map((u) => (
            <button key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}>°{u}</button>
          ))}
        </div>
        <p className="msg" role="status">{searchMsg}</p>
        {results && results.length > 0 && (
          <ul className="results" aria-label="Search results">
            {results.map((p) => (
              <li key={keyOf(p)}>
                <button onClick={() => choose(p)}>
                  <b>{p.name}</b> <span className="mute">{p.region}</span>
                </button>
              </li>
            ))}
            <li><button className="mute" onClick={() => setResults(null)}>Close</button></li>
          </ul>
        )}
      </header>

      <main>
        {bootError ? (
          <section className="band hero"><div className="wrap"><h1>Something’s off</h1><p className="lead">{bootError}</p>
            <button className="solid" onClick={() => { setBootError(""); setBoot((n) => n + 1); }}>Try again</button></div></section>
        ) : (
          <>
            <Hero place={place} fc={fc} unit={unit} onRetry={() => setAttempt((n) => n + 1)} />
            <Week fc={fc} unit={unit} />
            <Calculator unit={unit} now={fc.data?.now} />
            <PastYear hist={hist} unit={unit} />
          </>
        )}
      </main>

      <footer className="band">
        <div className="wrap">
          {fc.data?.source === "sample" && (
            <p><b>Sample data.</b> The API is running with <code>WEATHER_SOURCE=sample</code>, so these are saved forecasts from Dec 17, 2026.</p>
          )}
          <p className="mute">
            Weather from <a href="https://open-meteo.com/">Open-Meteo</a>. Wet bulb is calculated from temperature and relative humidity
            (Stull, 2011), within about 1°F for winter air. Forecasts are for a grid point near you: a thermometer in your yard is better.
          </p>
        </div>
      </footer>
    </>
  );
}
