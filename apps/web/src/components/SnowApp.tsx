"use client";

import type { Forecast, History, Place } from "@snow/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, FEATURED as featured } from "@/lib/api";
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
  const [recent, setRecent] = useState<Place[]>([]);
  const [place, setPlace] = useState<Place | null>(null);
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

  // Saved choices and the URL exist only in the browser, so they're read after the static page loads.
  useEffect(() => {
    const saved = (load("recent", (x): x is unknown[] => Array.isArray(x)) ?? []).filter(isPlace);
    const start = placeFromUrl() ?? load("place", isPlace) ?? featured[0];
    /* eslint-disable react-hooks/set-state-in-effect */
    setUnitState(load("unit", (x): x is Unit => x === "F" || x === "C") ?? "F");
    setRecent(addRecent(featured, saved, start));
    setPlace(start);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    if (!place) return;
    const key = keyOf(place);
    const ac = new AbortController();
    api.forecast(place, ac.signal).then(
      (data) => setForecast({ key, data }),
      (e: Error) => !ac.signal.aborted && setForecast({ key, error: e.message }),
    );
    save("place", place);
    const q = new URLSearchParams({ name: place.name, region: place.region, lat: String(place.lat), lon: String(place.lon) });
    window.history.replaceState(null, "", `?${q}`);
    return () => ac.abort();
  }, [place, attempt]);

  // The past year is the heaviest request, so it waits until the calendar is about to scroll into view. Watching starts
  // once the forecast has settled: while it loads the page is short and the calendar would look close.
  const pastRef = useRef<HTMLDivElement>(null);
  const [showPast, setShowPast] = useState(false);
  const settled = forecast.data !== undefined || forecast.error !== undefined;
  useEffect(() => {
    const el = pastRef.current;
    if (!el || showPast || !settled) return;
    const io = new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && setShowPast(true), { rootMargin: "300px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [showPast, settled]);
  useEffect(() => {
    if (!place || !showPast) return;
    const key = keyOf(place);
    const ac = new AbortController();
    api.history(place, ac.signal).then(
      (data) => setPast({ key, data }),
      (e: Error) => !ac.signal.aborted && setPast({ key, error: e.message }),
    );
    return () => ac.abort();
  }, [place, attempt, showPast]);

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
        <div className="chips places" role="group" aria-label="Places">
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
        <div className="chips units" role="group" aria-label="Units">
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
        <Hero place={place} fc={fc} unit={unit} onRetry={() => setAttempt((n) => n + 1)} />
        <Week fc={fc} unit={unit} />
        <Calculator unit={unit} now={fc.data?.now} />
        <div ref={pastRef}><PastYear hist={hist} unit={unit} /></div>
      </main>

      <footer className="band">
        <div className="wrap">
          <p className="eyebrow">Snowcast</p>
          <p className="mute">
            Weather from <a href="https://open-meteo.com/">Open-Meteo</a>. Wet bulb is calculated from temperature and relative humidity
            (Stull, 2011), within about 1°F for winter air. Forecasts are for a grid point near you: a thermometer in your yard is better.
          </p>
        </div>
      </footer>
    </>
  );
}
