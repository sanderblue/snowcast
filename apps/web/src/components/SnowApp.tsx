"use client";

import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import type { Forecast, History, Place } from "@snow/shared";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { isUnit, type Unit } from "@/lib/format";
import { rateAfterGoodDays } from "@/lib/rating";
import { load, save } from "@/lib/store";
import { ALERT_LINES, alertProblem, setAlerts, shareWithWidget, type Alert } from "@/lib/widget";
import Calculator from "./Calculator";
import Hero from "./Hero";
import PlacePicker from "./PlacePicker";
import PastYear from "./PastYear";
import Week from "./Week";

/** Result of a request for one place; "loading" is any key that doesn't match the current place. */
export type Loaded<T> = { key: string; data?: T; error?: string };

/** How long an earlier forecast may stay up when a refresh fails. */
const KEEP = 3 * 3600_000;
const keyOf = (p: Place) => `${p.lat},${p.lon}`;
/** What the visitor's own location is called until (or unless) its town name has been looked up. */
const HERE = "Your location";
/** A place to show. `here` marks the visitor's own location: it is re-read on each visit and never put in the URL. */
type Spot = Place & { here?: boolean };
const called = (p: Place) => (p.name === HERE ? "your location" : p.name);
const alertsOn = (p: Place) => `Alerts are on for ${called(p)}: one per cold spell, within about 15 minutes of it being cold enough.`;
/** Same named town, or the same spot: a phone's position wobbles by a kilometer from day to day. */
const samePlace = (a: Place, b: Place) => (a.name !== HERE && a.name === b.name && a.region === b.region) || keyOf(a) === keyOf(b);
const isHere = (p: Spot) => !!p.here || p.name === HERE;

function isPlace(x: unknown): x is Spot {
  const p = x as Spot;
  return !!p && typeof p.name === "string" && typeof p.region === "string" && Number.isFinite(p.lat) && Number.isFinite(p.lon)
    && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

const isAlert = (x: unknown): x is Alert => isPlace(x) && ALERT_LINES.includes((x as Alert).line) && (x as Alert).line > 0;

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
  const [forecast, setForecast] = useState<Loaded<Forecast> & { at?: number }>({ key: "" });
  const [past, setPast] = useState<Loaded<History>>({ key: "" });
  const [attempt, setAttempt] = useState(0);
  const [seen, setSeen] = useState(0);
  const [searchMsg, setSearchMsg] = useState("");
  const [menu, setMenu] = useState(false);
  const [alert, setAlert] = useState<Alert | null>(null);
  const [alertMsg, setAlertMsg] = useState("");
  const placeButton = useRef<HTMLButtonElement>(null);
  function closeMenu() {
    setMenu(false);
    setSearchMsg("");
    // Back to the button for keyboard users; on a touch screen that would only leave a focus ring behind.
    if (matchMedia("(pointer: fine)").matches) placeButton.current?.focus({ preventScroll: true });
  }

  /**
   * Shows a place and remembers it. A town the visitor picked also goes in the URL, so the link can be shared;
   * their own location never does, and is rounded to about 1 km before it is used or stored.
   */
  function show(p: Spot) {
    naming.current?.abort();
    locating.current++;
    setSearchMsg("");
    if (menu) closeMenu();
    setPlace((cur) => (cur && cur.name === p.name && keyOf(cur) === keyOf(p) ? cur : p));
    save("spot", p);
    save("link", null, true);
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
      async (e: unknown) => fail((await denied(e)) ? `Location is turned off for Snowgun${native() ? " in Settings" : " in this browser"}.` : "Couldn’t find your location."),
    );
  }

  // Saved choices and the URL exist only in the browser, so they're read after the static page loads.
  // Order: a shared link, then the town the visitor last picked, then their own location.
  useEffect(() => {
    // A linked town isn't the visitor's own choice, so it is kept for this visit only: the menu's pages lead back to it.
    const link = placeFromUrl() ?? load("link", isPlace, true);
    if (link) save("link", link, true);
    const spot = load("spot", isPlace);
    /* eslint-disable react-hooks/set-state-in-effect */
    setUnitState(load("unit", isUnit) ?? "F");
    setPlace(link ?? spot ?? null);
    setAlert(load("alert", isAlert) ?? null);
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

  // What the alert server was last told. It is told again on each launch and when the unit changes; a failure is tried
  // again at the next `seen`.
  const told = useRef("");
  useEffect(() => {
    const on = load("alert", isAlert);
    if (!native() || !place || !on) return;
    const want = JSON.stringify([on, unit]);
    if (told.current === want) return;
    told.current = want;
    setAlerts(on, unit).then(
      () => told.current === want && setAlertMsg(""),
      (e) => {
        if (told.current !== want) return;
        told.current = "";
        setAlertMsg(alertProblem(e));
      },
    );
  }, [place, unit, seen]);
  /** The menu's choice. It is only kept once the server has it, so "Off" never hides alerts that are still on. */
  function chooseAlert(next: Alert | null) {
    const was = alert;
    setAlert(next);
    save("alert", next);
    const want = (told.current = JSON.stringify([next, unit]));
    setAlertMsg("Saving…");
    setAlerts(next, unit).then(
      () => told.current === want && setAlertMsg(""),
      (e) => {
        if (told.current !== want) return;
        told.current = "";
        setAlert(was);
        save("alert", was);
        setAlertMsg(alertProblem(e));
      },
    );
  }

  // Phones keep the app in memory for days, so the forecast is read again on every return, and each minute while it
  // stays on screen. A recent one comes from the cache, so the weather service is only asked once it is 10 minutes old.
  useEffect(() => {
    const read = () => document.visibilityState === "visible" && setSeen((n) => n + 1);
    document.addEventListener("visibilitychange", read);
    const timer = setInterval(read, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", read);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!place) return;
    const key = keyOf(place);
    const ac = new AbortController();
    api.forecast(place, ac.signal).then(
      (data) => !ac.signal.aborted && setForecast({ key, data, at: Date.now() }),
      (e: Error) => !ac.signal.aborted && setForecast((old) => (old.key === key && old.data && Date.now() - old.at! < KEEP ? old : { key, error: e.message })),
    );
    return () => ac.abort();
  }, [place, attempt, seen]);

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

  // An open menu means someone is in the middle of something: not a moment to ask for a rating.
  const goodNews = !!fc.data && fc.data.now.q < 2 && !menu;
  // Runs again with each new forecast, so a return to the app counts as a visit, but never on an old answer.
  useEffect(() => (goodNews ? rateAfterGoodDays() : undefined), [goodNews, forecast.at]);

  function setUnit(u: Unit) {
    setUnitState(u);
    save("unit", u);
  }

  const picker = (floating: boolean) => (
    <PlacePicker
      onPick={show}
      onLocate={() => locate()}
      msg={searchMsg}
      onClose={floating ? closeMenu : undefined}
      unit={place ? unit : undefined}
      onUnit={place ? setUnit : undefined}
      alert={floating && native() && place ? {
        line: alert?.line ?? 0,
        msg: alertMsg || (alert ? alertsOn(alert) : ""),
        onLine: (line) => line !== (alert?.line ?? 0) && chooseAlert(line ? { ...(alert ?? place), line } : null),
        move: alert && !samePlace(alert, place) ? { to: called(place), go: () => chooseAlert({ ...place, line: alert.line }) } : undefined,
      } : undefined}
    />
  );

  return (
    <>
      <header className="band top">
        <div className="brand">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" />
          </svg>
          Snowgun
        </div>
        {/* One button holds everything about "where" and units. With no place yet, the same controls sit in the hero. */}
        {place !== null && (
          <button ref={placeButton} className="place" aria-expanded={menu} aria-haspopup="dialog" onClick={() => (menu ? closeMenu() : setMenu(true))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
            </svg>
            <span>{place ? place.name : "…"}</span>
            <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        )}
        {place && menu && (
          <>
            <div className="pp-scrim" onClick={closeMenu} aria-hidden="true" />
            {picker(true)}
          </>
        )}
      </header>

      <main>
        <Hero place={place} fc={fc} unit={unit} onRetry={() => setAttempt((n) => n + 1)}>{picker(false)}</Hero>
        {place !== null && !fc.error && <Week fc={fc} unit={unit} />}
        <Calculator unit={unit} now={fc.data?.now} ask={place === null} />
        {place !== null && <div ref={pastRef}><PastYear hist={hist} unit={unit} /></div>}
      </main>

      <footer className="band">
        <div className="wrap">
          <p className="eyebrow">Snowgun · <a href="how-it-works.html">How it works</a> · <a href="privacy.html">Privacy</a></p>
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
