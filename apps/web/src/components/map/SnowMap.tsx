"use client";

import type { Forecast, Place } from "@snow/shared";
import type { ExpressionSpecification, Map as LibreMap, Marker, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import PlacePicker from "@/components/PlacePicker";
import { api } from "@/lib/api";
import { isUnit, type Unit } from "@/lib/format";
import { pageLink } from "@/lib/kit";
import { denied, native, position } from "@/lib/location";
import { amount, LAYERS, lift, MAX_TILT, ODD, paint, pinName, RAMP, readView, shapeTile, snowmaking, unitName, valueAt, writeView, type LayerId, type Meta, type Pin, type View } from "@/lib/snowmap";
import { load, save } from "@/lib/store";

const SITE = "https://snowcast.sanderblue.com";
/** The iOS app carries its pages with it, but the snow changes daily, so there it comes from the website. */
const tilesAt = () => (native() ? `${SITE}/snow` : `${location.origin}${process.env.BASE_PATH ?? ""}/snow`);
const IDS = Object.keys(LAYERS) as LayerId[];
const DAY = 864e5;
/** The base map has a "water" layer of its own. */
const idOf = (id: LayerId) => `snow-${id}`;
/** The same tiles again, as the shape of the 3D snow: both the source and the scheme its addresses start with. */
const riseOf = (id: LayerId) => `snow-rise-${id}`;
const shadeOf = (id: LayerId) => `snow-shade-${id}`;

/** Stands the snow up as the map tilts, and lays it flat again. It runs on every frame of a move, so it skips changes too small to see. */
function raise(m: LibreMap, layer: LayerId) {
  const source = riseOf(layer), now = m.getTerrain(), exaggeration = lift(layer, m.getZoom(), m.getPitch());
  if (!exaggeration) { if (now) m.setTerrain(null); }
  else if (now?.source !== source || Math.abs(exaggeration / (now.exaggeration ?? 1) - 1) > 0.02) m.setTerrain({ source, exaggeration });
}

/** OpenFreeMap's dark map cut down to land, water, borders, main roads and town names, with the snow under the lines. */
function restyle(style: StyleSpecification, url: (id: LayerId) => string, meta: Meta): StyleSpecification {
  const color: Record<string, Record<string, unknown>> = {
    background: { "background-color": "#0b1d38" },
    water: { "fill-color": "#050f20" },
    highway_motorway_inner: { "line-color": "#41618c", "line-opacity": 0.7 },
  };
  const base = style.layers.flatMap((l) => {
    const p = color[l.id]
      ?? (l.id.startsWith("boundary_") ? { "line-color": "#6484b0" }
        : /^place_(city|town|village|state)/.test(l.id) ? { "text-color": "#eef5ff", "text-halo-color": "rgba(5, 15, 32, 0.85)", "text-halo-width": 1.4 }
        : null);
    return p ? [{ ...l, paint: { ...("paint" in l ? l.paint : {}), ...p } } as typeof l] : [];
  });
  const under = base.findIndex((l) => l.type !== "background" && l.type !== "fill");
  return {
    ...style,
    sources: {
      openmaptiles: style.sources.openmaptiles,
      ...Object.fromEntries(IDS.flatMap((id) => [[idOf(id), ""], [riseOf(id), `${riseOf(id)}://`]].map(([name, by]) => [name, {
        type: "raster-dem" as const, tiles: [by + url(id)], tileSize: 512, bounds: meta.bounds, minzoom: meta.zooms[0], maxzoom: meta.zooms[1],
        encoding: "custom" as const, redFactor: 256, greenFactor: 1, blueFactor: 0, baseShift: 0,
      }]))),
    },
    layers: [
      ...base.slice(0, under),
      ...IDS.flatMap((id) => [
        { id: idOf(id), type: "color-relief" as const, source: idOf(id), layout: { visibility: "none" as const } },
        {
          id: shadeOf(id), type: "hillshade" as const, source: idOf(id), layout: { visibility: "none" as const },
          paint: { "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 8, id === "depth" ? 0.45 : 0.8, 11, 0.1] as ExpressionSpecification, "hillshade-shadow-color": "#0b2a55", "hillshade-accent-color": "#0b2a55", "hillshade-highlight-color": "#ffffff" },
        },
      ]),
      ...base.slice(under),
    ],
  };
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return (await res.json()) as T;
}

type Reading = { key: string; mm?: Record<LayerId, number | null>; failed?: boolean };
type Air = { key: string; data?: Forecast; failed?: boolean };
const isYes = (x: unknown): x is boolean => typeof x === "boolean";
/** On a phone the panel lies across the bottom and folds away; see the same width in the styles. */
const narrow = () => innerWidth <= 760;
const keyOf = (p: Pin) => `${p.lat},${p.lon}`;

export default function SnowMap() {
  const [view, setView] = useState<View>({ layer: "depth", from: 0 });
  const [unit, setUnit] = useState<Unit>("F");
  const [meta, setMeta] = useState<Meta>();
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<Reading>({ key: "" });
  const [air, setAir] = useState<Air>({ key: "" });
  const [seen, setSeen] = useState(0);
  const [shut, setShut] = useState(false);
  const [note, setNote] = useState("");
  const [stale, setStale] = useState(false);
  const [menu, setMenu] = useState(false);
  const [searchMsg, setSearchMsg] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const map = useRef<LibreMap>(null);
  const url = useRef<(id: LayerId) => (z: number, x: number, y: number) => string>(null);
  const { layer, from, tilt, pin } = view;
  const solid = !!tilt;

  // The map's own events outlive a render, so they read the latest choices from here.
  const live = useRef({ layer, unit });
  useEffect(() => { live.current = { layer, unit }; }, [layer, unit]);
  /** The visitor's own location once the map has gone there. Until they move on, links leave out the place entirely. */
  const home = useRef<{ lat: number; lon: number }>(null);

  /** Keeps what matters clear of the panel: beside it on a wide screen, above it on a phone. */
  function room() {
    const p = panel.current!.getBoundingClientRect();
    return { top: 72, right: 16, left: narrow() ? 16 : p.right + 8, bottom: narrow() ? p.height + 8 : 16 };
  }

  useEffect(() => {
    let gone = false;
    let made: LibreMap | undefined;
    const start = readView(location.search);
    /* eslint-disable react-hooks/set-state-in-effect -- the link and saved unit exist only in the browser */
    if (!attempt) {
      setView(start);
      setUnit(load("unit", isUnit) ?? "F");
      setShut(load("map-shut", isYes) ?? false);
    }
    setState("loading");
    /* eslint-enable react-hooks/set-state-in-effect */
    (async () => {
      const root = tilesAt();
      const [lib, info, style] = await Promise.all([
        import("maplibre-gl"),
        json<Meta>(`${root}/meta.json`, { cache: "no-cache" }),
        json<StyleSpecification>("https://tiles.openfreemap.org/styles/dark"),
      ]);
      if (gone) return;
      // The library can't find its worker file once it has been bundled.
      lib.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
      for (const id of IDS)
        lib.addProtocol(riseOf(id), async (req, stop) => ({ data: await shapeTile(req.url.replace(`${riseOf(id)}://`, ""), id, stop.signal) }));
      // The date in the address makes each day's tiles new to the browser's cache.
      const day = info.time.slice(0, 13);
      url.current = (id) => (z, x, y) => `${root}/${id}/${z}/${x}/${y}.png?${day}`;
      const [w, s, e] = info.bounds;
      const m = (made = new lib.Map({
        container: box.current!,
        style: restyle(style, (id) => `${root}/${id}/{z}/{x}/{y}.png?${day}`, info),
        bounds: [w, s, e, 50],
        fitBoundsOptions: { padding: room(), absolutePadding: true },
        minZoom: 1.5, maxZoom: 13, maxPitch: MAX_TILT,
        centerClampedToGround: false, // Else the camera bobs over the 3D snow as you pan.
        attributionControl: false, // The panel carries the credits.
      }));
      m.addControl(new lib.NavigationControl(), "top-right");
      if (start.at) m.jumpTo({ center: [start.at[1], start.at[0]], zoom: start.at[2], padding: room() });
      else if (start.pin) m.jumpTo({ center: [start.pin.lon, start.pin.lat], zoom: 8, padding: room() });
      if (start.tilt) m.jumpTo({ pitch: start.tilt[0], bearing: start.tilt[1] });
      const canvas = m.getCanvas();
      canvas.setAttribute("aria-label", "Snow map. Arrow keys move it, plus and minus zoom, and Enter reads the snow at its center.");

      const pick = (lat: number, lon: number) => {
        // A spot near home, or a map still centered on it, would give the location away. One degree is about 100 km.
        const h = home.current, c = m.getCenter().wrap();
        if (h && Math.min(Math.hypot(lat - h.lat, lon - h.lon), Math.hypot(c.lat - h.lat, c.lng - h.lon)) > 1) home.current = null;
        setNote("");
        setView((v) => ({ ...v, pin: { lat, lon, name: "", own: !!home.current } }));
        // On a phone the reading makes the panel taller: keep the spot above it.
        requestAnimationFrame(() => {
          const under = m.project([lon, lat]).y - panel.current!.getBoundingClientRect().top + 12;
          if (narrow() && under > 0) m.panBy([0, under]);
        });
      };
      m.on("click", (ev) => pick(ev.lngLat.lat, ev.lngLat.wrap().lng));
      canvas.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") pick(m.getCenter().lat, m.getCenter().wrap().lng);
      });
      m.on("moveend", () => {
        const c = m.getCenter().wrap(), pitch = Math.round(m.getPitch()), bearing = Math.round(m.getBearing());
        setView((v) => ({ ...v, at: [c.lat, c.lng, m.getZoom()], tilt: pitch || bearing ? [pitch, bearing] : undefined }));
      });

      // With a mouse, the amount follows the pointer. It reads the tiles already on screen, so it costs no download.
      let last = 0;
      const hide = () => { last++; if (tip.current) tip.current.hidden = true; };
      m.on("mousemove", (ev) => {
        if (!matchMedia("(hover: hover)").matches) return;
        const mine = ++last;
        const { layer: id, unit: u } = live.current;
        valueAt(url.current!(id), info, ev.lngLat.lat, ev.lngLat.wrap().lng, m.getZoom()).then((mm) => {
          const el = tip.current;
          if (mine !== last || !el) return;
          el.hidden = mm === null;
          if (mm === null) return;
          // Zoomed out, a pixel is the average of several squares of NOAA's grid.
          el.textContent = `${mm && mm !== ODD && m.getZoom() < info.zooms[1] ? "about " : ""}${amount(mm, u)}`.replace("about under", "under");
          el.style.transform = `translate(${ev.point.x}px, ${ev.point.y}px) translate(-50%, calc(-100% - 14px))`;
        }, hide);
      });
      m.on("mouseout", hide);
      m.on("movestart", hide);
      m.on("error", (ev) => {
        console.warn(ev.error);
        if ((ev as { sourceId?: string }).sourceId?.startsWith("snow-")) setNote("Part of the snow didn’t load. Move the map to try again.");
      });
      map.current = m;
      setMeta(info);
      setStale(Date.now() - Date.parse(info.time) > 2.5 * DAY);
      m.once("load", () => {
        if (gone) return;
        m.on("move", () => raise(m, live.current.layer));
        setState("ready");
      });
    })().catch((e) => {
      console.error(e);
      if (!gone) setState("failed");
    });
    return () => {
      gone = true;
      map.current = null;
      made?.remove();
    };
  }, [attempt]);

  // Colors, filter and unit only repaint tiles that are already on the graphics card.
  useEffect(() => {
    const m = map.current;
    if (state !== "ready" || !m) return;
    for (const id of IDS) {
      m.setPaintProperty(idOf(id), "color-relief-color", paint(id, unit, from));
      m.setLayoutProperty(idOf(id), "visibility", id === layer ? "visible" : "none");
      // The shading can't follow the filter, so it would show the shape of snow that has been filtered out.
      m.setLayoutProperty(shadeOf(id), "visibility", id === layer && solid && !from ? "visible" : "none");
    }
    raise(m, layer);
  }, [state, layer, unit, from, solid]);

  // Turning and tilting only work in 3D, so a two-finger zoom can't knock the flat map askew.
  useEffect(() => {
    const m = map.current;
    if (state !== "ready" || !m) return;
    const set = solid ? "enable" : "disable";
    m.dragRotate[set]();
    m.touchPitch[set]();
    m.touchZoomRotate[`${set}Rotation`]();
    m.keyboard[`${set}Rotation`]();
  }, [state, solid]);

  const marker = useRef<Marker>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !meta || !pin) return;
    let old = false;
    void import("maplibre-gl").then((lib) => {
      if (old) return;
      marker.current = new lib.Marker({ color: "#ff6f61" }).setLngLat([pin.lon, pin.lat]).addTo(m);
    });
    const key = keyOf(pin);
    Promise.all(IDS.map((id) => valueAt(url.current!(id), meta, pin.lat, pin.lon))).then(
      ([depth, water]) => !old && setReading({ key, mm: { depth, water } }),
      () => !old && setReading({ key, failed: true }),
    );
    return () => {
      old = true;
      marker.current?.remove();
      marker.current = null;
    };
  }, [pin, meta]);

  // Whether you could make snow there. Asked again on a return to the page, as "now" may be hours later; a recent answer
  // comes from the cache.
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && setSeen((n) => n + 1);
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, []);
  useEffect(() => {
    if (!pin) return;
    const key = keyOf(pin), stop = new AbortController();
    api.forecast({ ...pin, region: "" }, stop.signal).then(
      (data) => !stop.signal.aborted && setAir({ key, data }),
      () => !stop.signal.aborted && setAir({ key, failed: true }),
    );
    return () => stop.abort();
  }, [pin, seen]);

  // The address always leads back to what's on screen, except when that is the visitor's own location.
  const query = () => writeView(home.current ? { layer, from, tilt } : view);
  useEffect(() => {
    if (state === "ready") window.history.replaceState(null, "", location.pathname + query());
  });

  function closeMenu() {
    setMenu(false);
    setSearchMsg("");
    locating.current++;
    if (matchMedia("(pointer: fine)").matches) searchButton.current?.focus({ preventScroll: true });
  }
  function goTo(p: Pin, own = false) {
    home.current = own ? p : null;
    p = { ...p, own };
    closeMenu();
    setNote("");
    // The old center goes too: it may be the visitor's home, and the map only reports the new one when it lands.
    setView((v) => ({ ...v, at: undefined, pin: p }));
    map.current?.flyTo({ center: [p.lon, p.lat], zoom: 9, padding: room() });
  }
  // A position can take seconds to arrive: it is dropped if the visitor has closed the menu or gone elsewhere.
  const locating = useRef(0);
  function locate() {
    const mine = ++locating.current;
    setSearchMsg("Finding you…");
    position().then(
      ({ lat, lon }) => mine === locating.current && goTo({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name: "Your location" }, true),
      async (e: unknown) => {
        const why = (await denied(e)) ? `Location is turned off for Snowgun${native() ? " in Settings" : " in this browser"}.` : "Couldn’t find your location.";
        if (mine === locating.current) setSearchMsg(`${why} Search for a town instead.`);
      },
    );
  }
  function wholeCountry() {
    const [w, s, e] = meta!.bounds;
    home.current = null;
    setView((v) => ({ ...v, at: undefined, pin: undefined }));
    map.current?.fitBounds([w, s, e, 50], { padding: room(), absolutePadding: true });
  }
  function fold(next: boolean) {
    setShut(next);
    save("map-shut", next);
    // Once the panel has its new height, what was in the middle of the free part goes to its new middle. Unfolding would
    // cover a spot lower down, so then the spot goes there.
    requestAnimationFrame(() => narrow() && map.current?.easeTo({ padding: room(), ...(pin && !next && { center: [pin.lon, pin.lat] }) }));
  }
  /** Where a drag of the panel's handle started, and whether it moved enough not to count as a tap. */
  const grab = useRef({ y: 0, moved: false });
  /** The visitor's own location goes to the forecast page through this tab's storage, not the address. */
  function handOver(p: Pin) {
    if (p.own) save("link", { name: pinName(p), region: "", lat: p.lat, lon: p.lon }, true);
  }
  function toggle3d() {
    setNote(solid ? "" : matchMedia("(pointer: coarse)").matches ? "Twist two fingers to turn, or slide them to tilt." : "Drag with the right button to turn and tilt the map, or hold Shift and use the arrow keys.");
    setView((v) => ({ ...v, tilt: solid ? undefined : [55, 0] }));
    map.current?.easeTo({ pitch: solid ? 0 : 55, bearing: 0, duration: 1200 });
  }
  async function share() {
    const link = `${native() ? `${SITE}/map.html` : location.origin + location.pathname}${query()}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Snow map", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setNote(home.current ? "Link copied. It leaves out the place, to keep your location private." : "Link copied.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Couldn’t copy the link. Copy it from the address bar instead.");
    }
  }

  const steps = LAYERS[layer][unit];
  const shown = pin && reading.key === keyOf(pin) ? reading : undefined;
  const time = meta && new Date(meta.time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric" });
  const make = pin && air.key === keyOf(pin) ? air : undefined;
  const range = from ? `Over ${steps[from]} ${unitName(unit)}` : "All snow";

  return (
    <main className={`smap${solid ? " smap-solid" : ""}`}>
      <h1 className="sr">Snow map of the lower 48 states</h1>
      <div className="smap-map" ref={box} />
      <div className="smap-tip" ref={tip} hidden aria-hidden="true" />
      {state !== "ready" && (
        <div className="smap-wait" role="status">
          {state === "loading" ? <p>Loading the snow map…</p> : (
            <>
              <p>The snow map didn’t load. Check your connection, or try a different browser if it keeps happening.</p>
              <button className="solid" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </>
          )}
        </div>
      )}

      <div className="smap-top">
        <button ref={searchButton} className="place" aria-expanded={menu} aria-haspopup="dialog" disabled={state !== "ready"} onClick={() => (menu ? closeMenu() : setMenu(true))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span>{pin?.name || "Search for a town"}</span>
        </button>
        {menu && (
          <>
            <div className="pp-scrim" onClick={closeMenu} aria-hidden="true" />
            <PlacePicker onPick={(p: Place) => goTo({ lat: p.lat, lon: p.lon, name: p.name })} onLocate={locate} msg={searchMsg} onClose={closeMenu} />
          </>
        )}
      </div>

      <button className="smap-3d" aria-label="3D snow" aria-pressed={solid} disabled={state !== "ready"} onClick={toggle3d}>3D</button>

      <section className={`smap-panel${shut ? " smap-shut" : ""}${pin ? " smap-pinned" : ""}`} ref={panel} aria-label="Snow map controls">
        <button className="smap-grab" aria-expanded={!shut} aria-label="Map controls"
          onPointerDown={(e) => { grab.current = { y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerUp={(e) => {
            const by = e.clientY - grab.current.y;
            grab.current.moved = Math.abs(by) > 12;
            if (grab.current.moved) fold(by > 0);
          }}
          onClick={(e) => { if (!e.detail || !grab.current.moved) fold(!shut); }} />
        <div className="smap-row">
          <div className="seg" role="group" aria-label="What to show">
            {IDS.map((id) => <button key={id} aria-pressed={layer === id} onClick={() => setView((v) => ({ ...v, layer: id }))}>{LAYERS[id].name}</button>)}
          </div>
          <div className="seg" role="group" aria-label="Units">
            {(["F", "C"] as const).map((u) => <button key={u} aria-pressed={unit === u} onClick={() => { setUnit(u); save("unit", u); }}>{unitName(u)}</button>)}
          </div>
        </div>

        <div className="smap-read" aria-live="polite">
          {!pin ? <p className="mute">{LAYERS[layer].what} Pick a spot on the map to read it.</p>
          : shown?.failed ? <p className="mute">Couldn’t read the snow there. Pick the spot again to retry.</p>
          : !shown?.mm ? <p className="mute">Reading the snow…</p>
          : shown.mm.depth === null ? <p className="mute">No snow data here. It covers land in the lower 48 states.</p>
          : shown.mm.depth === ODD ? <p className="mute">NOAA’s number can’t be right here: it’s deeper than any snow measured in the US.</p>
          : (
            <dl>
              {IDS.map((id) => <div key={id}><dt>{LAYERS[id].name}</dt><dd>{amount(shown.mm![id] ?? 0, unit)}</dd></div>)}
            </dl>
          )}
          {pin && (
            <p className="smap-where">
              {pinName(pin)}
              <button className="link" onClick={() => setView((v) => ({ ...v, pin: undefined }))}>Clear</button>
            </p>
          )}
        </div>

        {pin && shown?.mm?.depth !== null && (
          <a className="smap-make" href={pageLink("") + (pin.own ? "" : `?${new URLSearchParams({ name: pinName(pin), region: "", lat: pin.lat.toFixed(4), lon: pin.lon.toFixed(4) })}`)}
            onClick={() => handOver(pin)} style={{ "--c": make?.data ? `var(--q${make.data.now.q})` : "var(--mute)" } as CSSProperties}>
            <span>{make?.data ? snowmaking(make.data) : make?.failed ? "Couldn’t check the snowmaking weather" : "Checking the snowmaking weather…"}</span>
            <b>Forecast</b>
          </a>
        )}

        <div className="smap-legend" style={{ "--ramp": RAMP.join(","), "--off": `${(from / (RAMP.length - 1)) * 100}%` } as CSSProperties}>
          <label htmlFor="smap-from">{LAYERS[layer].name} ({unitName(unit)}): <b>{range.toLowerCase()}</b></label>
          <input id="smap-from" type="range" min={0} max={RAMP.length - 1} step={1} value={from} aria-valuetext={range} onChange={(e) => setView((v) => ({ ...v, from: Number(e.target.value) }))} />
          <div className="smap-ticks" aria-hidden="true">{steps.map((v, i) => <span key={v}>{i ? v : `≤${v}`}</span>)}</div>
        </div>

        <div className="smap-row">
          <button onClick={wholeCountry} disabled={state !== "ready"}>Whole country</button>
          <button onClick={share} disabled={state !== "ready"}>Share this view</button>
        </div>
        <p className="smap-note" role="status">{note}</p>
        <p className="smap-credit">
          {time && <>{stale ? "NOAA hasn’t sent a newer map since" : "Snow as of"} {time}. <span className="smap-long">Modeled on a grid of about 1 km, so your yard can differ. </span></>}
          {solid && <b>3D height is the amount of snow, exaggerated, not the land. </b>}
          Snow: <a href="https://nsidc.org/data/g02158">NOAA SNODAS</a>. Map: <a href="https://openfreemap.org">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/">© OpenMapTiles</a>, data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.
        </p>
      </section>
    </main>
  );
}
