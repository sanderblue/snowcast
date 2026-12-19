"use client";

import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import type { Forecast, History, Place } from "@snow/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, FEATURED } from "@/lib/api";
import type { Unit } from "@/lib/format";
import { shareWithWidget } from "@/lib/widget";
import Calculator from "./Calculator";
import Hero from "./Hero";
import PastYear from "./PastYear";
import Week from "./Week";

/** Result of a request for one place; "loading" is any key that doesn't match the current place. */
export type Loaded<T> = { key: string; data?: T; error?: string };

const keyOf = (p: Place) => `${p.lat},${p.lon}`;
/** What the visitor's own location is called until (or unless) its town name has been looked up. */
const HERE = "Your location";
/** A place to show. `here` marks the visitor's own location: it is re-read on each visit and never put in the URL. */
type Spot = Place & { here?: boolean };
const isHere = (p: Spot) => !!p.here || p.name === HERE;

function isPlace(x: unknown): x is Spot {
  const p = x as Spot;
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

/**
 * Where the device is. Inside the iOS app this uses iOS's own location service (one permission prompt, and
 * BigDataCloud's terms ask native apps to use it); in a browser, the browser's.
 */
const native = () => Capacitor.isNativePlatform();
const GEO = { enableHighAccuracy: false, maximumAge: 600_000, timeout: 10_000 };
function position(): Promise<{ lat: number; lon: number }> {
  if (native()) return Geolocation.getCurrentPosition(GEO).then(({ coords }) => ({ lat: coords.latitude, lon: coords.longitude }));
  if (!navigator.geolocation) return Promise.reject(new Error("unsupported"));
  return new Promise((ok, no) => navigator.geolocation.getCurrentPosition(({ coords }) => ok({ lat: coords.latitude, lon: coords.longitude }), no, GEO));
}
/** False only when the visitor has already said no, so the page doesn't ask again on every visit. */
function mayAsk(): Promise<boolean> {
  if (native()) return Geolocation.checkPermissions().then((s) => s.location !== "denied", () => true);
  if (!navigator.permissions) return Promise.resolve(true);
  return navigator.permissions.query({ name: "geolocation" }).then((s) => s.state !== "denied", () => true);
}
async function denied(e: unknown): Promise<boolean> {
  if (native()) return (await Geolocation.checkPermissions().catch(() => null))?.location === "denied";
  return (e as GeolocationPositionError | null)?.code === 1;
}

function placeFromUrl(): Place | undefined {
  const s = new URLSearchParams(location.search);
  const p = { name: (s.get("name") ?? "").slice(0, 80), region: (s.get("region") ?? "").slice(0, 80), lat: Number(s.get("lat")), lon: Number(s.get("lon")) };
  return s.has("lat") && s.has("lon") && p.name && isPlace(p) ? p : undefined;
}

export default function SnowApp() {
  const [unit, setUnitState] = useState<Unit>("F");
  // undefined until the saved choice has been read (the static page can't know it); null when there is none.
  const [place, setPlace] = useState<Spot | null | undefined>(undefined);
  const [forecast, setForecast] = useState<Loaded<Forecast>>({ key: "" });
  const [past, setPast] = useState<Loaded<History>>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searchMsg, setSearchMsg] = useState("");
  const [menu, setMenu] = useState(false);
  const searchBox = useRef<HTMLInputElement>(null);
  // Only the latest search may update the results; picking a place cancels any search still running.
  const searching = useRef<AbortController | null>(null);
  function stopSearch() {
    searching.current?.abort();
    searching.current = null;
  }

  /**
   * Shows a place and remembers it. A town the visitor picked also goes in the URL, so the link can be shared;
   * their own location never does, and is rounded to about 1 km before it is used or stored.
   */
  function show(p: Spot) {
    stopSearch();
    naming.current?.abort();
    locating.current++;
    if (searchBox.current) searchBox.current.value = "";
    setResults(null);
    setSearchMsg("");
    setMenu(false);
    setPlace((cur) => (cur && cur.name === p.name && keyOf(cur) === keyOf(p) ? cur : p));
    save("spot", p);
    const q = new URLSearchParams({ name: p.name, region: p.region, lat: String(p.lat), lon: String(p.lon) });
    window.history.replaceState(null, "", isHere(p) ? location.pathname : `?${q}`);
  }

  // Only the latest name lookup may rename the place; showing any other place cancels it.
  const naming = useRef<AbortController | null>(null);
  async function nameHere(here: Spot) {
    const ac = (naming.current = new AbortController());
    try {
      const n = await api.nameOf(here, ac.signal);
      if (ac.signal.aborted || !n.name) return;
      const named = { ...here, ...n };
      setPlace(named);
      save("spot", named);
    } catch {
      // The name is a nicety: without it the place stays "Your location".
    }
  }

  /** Asks the device where it is. `quiet` is the automatic try on load, which says nothing if it fails. */
  // A position can take seconds to arrive. It is dropped if the visitor has shown another place in the meantime.
  const locating = useRef(0);
  function locate(quiet = false) {
    const fail = (why: string) => !quiet && setSearchMsg(`${why} Search for a town instead.`);
    if (!native() && !navigator.geolocation) return fail("This browser can’t share its location.");
    if (!quiet) setSearchMsg("Finding you…");
    const mine = ++locating.current;
    position().then(
      (at) => {
        if (mine !== locating.current) return;
        const here: Spot = { name: HERE, region: "", lat: Math.round(at.lat * 100) / 100, lon: Math.round(at.lon * 100) / 100, here: true };
        // Still in the same spot as last time: keep its town name instead of flashing "Your location" again.
        const last = load("spot", isPlace);
        const known = last && isHere(last) && last.name !== HERE && keyOf(last) === keyOf(here) ? last : null;
        // The automatic check on load found nothing new: leave the page (and anything being typed) alone.
        if (quiet && known) return;
        show(known ?? here);
        if (!known) void nameHere(here);
      },
      async (e: unknown) => fail((await denied(e)) ? `Location is turned off for Snowcast${native() ? " in Settings" : " in this browser"}.` : "Couldn’t find your location."),
    );
  }

  // Saved choices and the URL exist only in the browser, so they're read after the static page loads.
  // Order: a shared link, then the town the visitor last picked, then their own location.
  useEffect(() => {
    const link = placeFromUrl();
    const spot = load("spot", isPlace);
    /* eslint-disable react-hooks/set-state-in-effect */
    setUnitState(load("unit", (x): x is Unit => x === "F" || x === "C") ?? "F");
    setPlace(link ?? spot ?? null);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (link || (spot && !isHere(spot))) return;
    // No town chosen: use the device's location, unless the visitor has already said no. The page doesn't wait for
    // the answer; it shows the last known location, or asks where they are, and swaps when a position arrives.
    const ask = () => locate(true);
    void mayAsk().then((ok) => ok && ask());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on load
  }, []);

  useEffect(() => {
    if (place) shareWithWidget(place, unit);
  }, [place, unit]);

  useEffect(() => {
    if (!place) return;
    const key = keyOf(place);
    const ac = new AbortController();
    api.forecast(place, ac.signal).then(
      (data) => setForecast({ key, data }),
      (e: Error) => !ac.signal.aborted && setForecast({ key, error: e.message }),
    );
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

  function setUnit(u: Unit) {
    setUnitState(u);
    save("unit", u);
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

  const picker = (
    <div id="picker" className="picker" onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
      <button className="solid" onClick={() => locate()}>Use my location</button>
      {place && (
        <div className="chips" role="group" aria-label="Units">
          {(["F", "C"] as const).map((u) => (
            <button key={u} aria-pressed={unit === u} onClick={() => setUnit(u)}>°{u}</button>
          ))}
        </div>
      )}
      <form role="search" onSubmit={search}>
        <input ref={searchBox} id="q" name="q" type="search" placeholder="Search a town" aria-label="Search a town" maxLength={80} autoComplete="off" />
        <button>Go</button>
      </form>
      <p className="msg" role="status">{searchMsg}</p>
      <ul className="results" aria-label={results?.length ? "Search results" : "Popular places"}>
        {(results?.length ? results : place ? FEATURED : []).map((p) => (
          <li key={keyOf(p)}>
            <button onClick={() => show(p)}>
              <b>{p.name}</b> <span className="mute">{p.region}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <>
      <header className="band top">
        <div className="brand">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" />
          </svg>
          Snowcast
        </div>
        {/* One button holds everything about "where" and units. With no place yet, the same controls sit in the hero. */}
        {place !== null && (
          <button className="place" aria-expanded={menu} aria-controls="picker" onClick={() => setMenu(!menu)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
            </svg>
            <span>{place ? place.name : "…"}</span>
            <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}
        {place && menu && picker}
      </header>

      <main>
        <Hero place={place} fc={fc} unit={unit} onRetry={() => setAttempt((n) => n + 1)}>{picker}</Hero>
        {place !== null && !fc.error && <Week fc={fc} unit={unit} />}
        <Calculator unit={unit} now={fc.data?.now} ask={place === null} />
        {place !== null && <div ref={pastRef}><PastYear hist={hist} unit={unit} /></div>}
      </main>

      <footer className="band">
        <div className="wrap">
          <p className="eyebrow">Snowcast · <a href="privacy.html">Privacy</a></p>
          <p className="mute">
            Weather from <a href="https://open-meteo.com/">Open-Meteo</a>; the name of your location from{" "}
            <a href="https://www.bigdatacloud.com/">BigDataCloud</a>. Wet bulb is calculated from temperature and relative humidity
            with the standard psychrometric equation at sea-level pressure. Forecasts are for a grid point near you: a thermometer in your yard is better.
          </p>
        </div>
      </footer>
    </>
  );
}
