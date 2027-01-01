"use client";

import type { Forecast, Place } from "@snow/shared";
import type { ExpressionSpecification, Map as LibreMap, Marker, StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/Icon";
import PlacePicker from "@/components/PlacePicker";
import { api } from "@/lib/api";
import { isUnit, type Unit } from "@/lib/format";
import { tap } from "@/lib/haptics";
import { pageLink } from "@/lib/kit";
import { denied, HERE, native, position } from "@/lib/location";
import { finerTile } from "@/lib/sharpen";
import { amount, FAR_TILT, LAYERS, lift, MAX_TILT, NEAR, ODD, ownSpot, paint, pinName, plainTile, RAMP, readView, shapeTile, shareView, SITE, snowmaking, tilesAt, tileUrl, unitName, valueAt, writeView, type LayerId, type Meta, type Pin, type View } from "@/lib/snowmap";
import { load, save } from "@/lib/store";

const IDS = Object.keys(LAYERS) as LayerId[];
const DAY = 864e5;
/** The height of the land, in metres: 10 m detail across the US, free and without a key. */
const LAND = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
const landAt = (z: number, x: number, y: number) => LAND.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));
/** The finest snow tiles made from it: about 30 m a pixel. Past that a screen shows no more, and every step is four times the work. */
const FINEST = 11;
/** The base map has a "water" layer of its own. */
const idOf = (id: LayerId) => `snow-${id}`;
/** The same tiles again, as the shape of the 3D snow: both the source and the scheme its addresses start with. */
const riseOf = (id: LayerId) => `snow-rise-${id}`;
const shadeOf = (id: LayerId) => `snow-shade-${id}`;
/** Which tile an address made by `restyle` asks for. */
const tileOf = (url: string) => url.split("/").slice(-3).map(Number) as [number, number, number];

/** Stands the snow or the mountains up as the map tilts, and lays them flat again. It runs on every frame of a move, so it skips changes too small to see. */
function raise(m: LibreMap, layer: LayerId) {
  const now = m.getTerrain(), { land, times } = lift(layer, m.getZoom(), m.getPitch()), source = land ? "land-rise" : riseOf(layer);
  // The camera has to stay above real mountains. Over the snow that would make it bob as you pan.
  if (land !== m.getCenterClampedToGround()) m.setCenterClampedToGround(land);
  // Back to sea level only once it has landed: this call would end a flight halfway.
  if (!land && m.getCenterElevation() && !m.isMoving()) m.setCenterElevation(0);
  if (times < 0.01) { if (now) m.setTerrain(null); }
  else if (now?.source !== source || Math.abs(times / (now.exaggeration ?? 1) - 1) > 0.02) m.setTerrain({ source, exaggeration: times });
}

/** OpenFreeMap's dark map cut down to land, water, borders, main roads and names, with the snow and the shape of the land under them. */
function restyle(style: StyleSpecification, meta: Meta, unit: Unit): StyleSpecification {
  const color: Record<string, Record<string, unknown>> = {
    background: { "background-color": "#0a1a33" },
    // Close in, black lakes would look like holes in the snow.
    water: { "fill-color": ["interpolate", ["linear"], ["zoom"], 6, "#040b18", 10, "#12325c"] },
    waterway: { "line-color": "#0a1f3d", "line-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0, 10, 0.9] },
    highway_motorway_inner: { "line-color": "#5b7fae", "line-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.25, 9, 0.7] },
    highway_major_inner: { "line-color": "#48699a", "line-opacity": 0.6 },
  };
  const base = style.layers.flatMap((l) => {
    const p = color[l.id]
      ?? (l.id.startsWith("boundary_") ? { "line-color": "#7fa3d4", "line-opacity": l.id === "boundary_state" ? 0.35 : 0.6 }
        : l.id === "place_state" ? { "text-color": "#a9c4e8", "text-halo-color": "rgba(4, 11, 24, 0.8)", "text-halo-width": 1.2 }
        : /^place_(city|town|village)/.test(l.id) ? { "text-color": "#f4f9ff", "text-halo-color": "rgba(4, 11, 24, 0.85)", "text-halo-width": 1.5 }
        : null);
    if (!p) return [];
    const layout: Record<string, unknown> = { ...("layout" in l ? l.layout : {}) };
    if (l.id.startsWith("place_")) delete layout["icon-image"]; // Dots that the style's own icons don't include.
    if (/^place_(city|town|village)/.test(l.id)) layout["text-transform"] = "none";
    // On a phone the whole country is too small for the names of its states.
    return [{ ...l, ...(l.id === "place_state" && { minzoom: 3.6 }), layout, paint: { ...("paint" in l ? l.paint : {}), ...p } } as typeof l];
  });
  const ground = base.filter((l) => l.type === "background"), over = base.filter((l) => l.type !== "background");
  /** Sharp screens show one tile a zoom finer, or the snow is soft at the size of a country. */
  const tileSize = devicePixelRatio > 1 ? 256 : 512;
  const dem = { type: "raster-dem" as const, tiles: [LAND], encoding: "terrarium" as const, attribution: "Mapterhorn" };
  const snow = { type: "raster-dem" as const, bounds: meta.bounds, minzoom: meta.zooms[0], encoding: "custom" as const, redFactor: 256, greenFactor: 1, blueFactor: 0, baseShift: 0 };
  const hills = (from: number, to: number) => ({
    type: "hillshade" as const, minzoom: from, maxzoom: to,
    paint: {
      "hillshade-method": "igor" as const, "hillshade-illumination-direction": 315,
      "hillshade-shadow-color": "rgba(9, 38, 96, 0.85)", "hillshade-highlight-color": "rgba(215, 235, 255, 0.45)",
      "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 2, 0.35, 7, 0.5, 12, 0.7] as ExpressionSpecification,
    },
  });
  return {
    ...style,
    projection: { type: "globe" },
    sky: {
      "sky-color": "#0a1f42", "horizon-color": "#5f93cf", "fog-color": "#16335f", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.8, 4, 0.55, 6, 0],
    },
    sources: {
      openmaptiles: style.sources.openmaptiles,
      // Seen from afar, big tiles are sharp enough and a quarter of the download. Up close these are the tiles the snow was drawn from, so they are already here.
      "land-far": { ...dem, tileSize: 512, maxzoom: 7 },
      "land-near": { ...dem, tileSize, minzoom: 7, maxzoom: FINEST + 1 },
      "land-rise": { ...dem, tileSize: 512, maxzoom: FINEST },
      ...Object.fromEntries(IDS.flatMap((id) => [
        [idOf(id), { ...snow, tiles: [`${idOf(id)}://{z}/{x}/{y}`], tileSize, maxzoom: FINEST }],
        [riseOf(id), { ...snow, tiles: [`${riseOf(id)}://{z}/{x}/{y}`], tileSize: 512, maxzoom: meta.zooms[1] }],
      ])),
    },
    layers: [
      ...ground,
      ...IDS.flatMap((id) => [
        { id: idOf(id), type: "color-relief" as const, source: idOf(id), layout: { visibility: "none" as const } },
        {
          id: shadeOf(id), type: "hillshade" as const, source: idOf(id), maxzoom: NEAR, layout: { visibility: "none" as const },
          paint: { "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], NEAR - 1, id === "depth" ? 0.45 : 0.8, NEAR, 0] as ExpressionSpecification, "hillshade-shadow-color": "#0b2a55", "hillshade-accent-color": "#0b2a55", "hillshade-highlight-color": "#ffffff" },
        },
      ]),
      { id: "hills-far", source: "land-far", ...hills(0, 7) },
      { id: "hills-near", source: "land-near", ...hills(7, 24) },
      ...over,
      {
        id: "peaks", type: "symbol", source: "openmaptiles", "source-layer": "mountain_peak", minzoom: 9.5, filter: ["has", "name"],
        layout: { "text-field": peakText(unit), "text-font": ["Noto Sans Regular"], "text-size": 11, "text-max-width": 8, "text-padding": 16, "symbol-sort-key": ["-", 0, ["to-number", ["get", "ele"], 0]] },
        paint: { "text-color": "#cfe6ff", "text-halo-color": "rgba(4, 11, 24, 0.85)", "text-halo-width": 1.4 },
      },
    ],
  };
}
/** A summit's name with its height under it. */
function peakText(unit: Unit): ExpressionSpecification {
  const [key, name] = unit === "F" ? ["ele_ft", " ft"] : ["ele", " m"];
  return ["concat", "▲ ", ["get", "name"], ["case", ["has", key], ["concat", "\n", ["number-format", ["to-number", ["get", key]], { locale: "en-US" }], name], ""]] as ExpressionSpecification;
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return (await res.json()) as T;
}

type Reading = { key: string; mm?: Record<LayerId, number | null>; failed?: boolean };
type Air = { key: string; data?: Forecast; failed?: boolean };
const isYes = (x: unknown): x is boolean => typeof x === "boolean";
/** Where the map was, kept until the tab closes. `home` is the visitor's own location, if that is what it shows. */
type Kept = { query: string; home: { lat: number; lon: number } | null };
const isKept = (x: unknown): x is Kept => typeof (x as Kept | null)?.query === "string" && ((x as Kept).home === null || Number.isFinite((x as Kept).home?.lat));
/** How the map leans, and which way it looks, where it lands from the forecast. */
const ARRIVE: [number, number] = [60, -15];
/** On an upright phone the panel lies across the bottom and folds away; see the same sizes in the styles. */
const narrow = () => innerWidth <= 760 && innerHeight > 500;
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
  /** The part of the panel that folds away on a phone. */
  const more = useRef<HTMLDivElement>(null);
  const { layer, from, tilt, pin } = view;
  const solid = !!tilt;
  /** Close in, 3D shows the mountains themselves instead of the snow's depth. */
  const close = (view.at?.[2] ?? 0) >= NEAR;

  // The map's own events outlive a render, so they read the latest choices from here.
  const live = useRef({ layer, unit, view });
  useEffect(() => { live.current = { layer, unit, view }; }, [layer, unit, view]);
  /**
   * The visitor's own location, once they have had the map go there, for the rest of the visit. It is never forgotten on
   * the way to somewhere else: a flight can be cut short over home. Links go by how far from it things are (`shareView`).
   */
  const home = useRef<{ lat: number; lon: number }>(null);

  /** Keeps what matters clear of the panel and the buttons: beside the panel on a wide screen, above it on a phone. */
  function room() {
    const p = panel.current!.getBoundingClientRect(), slim = narrow();
    return { top: slim ? 110 : 64, right: slim ? 16 : 72, left: slim ? 16 : p.right + 8, bottom: slim ? p.height + 28 : 16 };
  }

  useEffect(() => {
    let gone = false;
    let made: LibreMap | undefined;
    let worker = "";
    // A link wins. Without one the map opens where this tab last had it, or on the place the forecast page sent it.
    // A map that is made again (after "Try again", lost graphics or a new day's snow) opens as the last one was.
    // Either way the tab remembers the visitor's own location, if the map has been told it.
    const kept = attempt ? undefined : load("map", isKept, true);
    const link = readView(location.search || (kept?.query ?? ""));
    const start = attempt ? live.current.view : kept?.home && link.pin ? { ...link, pin: { ...link.pin, own: ownSpot(kept.home, link.pin) } } : link;
    // The link and the saved unit exist only in the browser, so they can't be the first render's state.
    if (!attempt) {
      home.current = kept?.home ?? null;
      setView(start);
      setUnit(load("unit", isUnit) ?? "F");
      setShut(!!start.pin || (load("map-shut", isYes) ?? false));
    }
    setState("loading");
    (async () => {
      const root = tilesAt();
      const [lib, code, info, style] = await Promise.all([
        import("maplibre-gl"),
        // The library can't find its worker file once it has been bundled.
        fetch(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url)).then((res) => {
          if (!res.ok) throw new Error(`${res.status} from ${res.url}`);
          return res.text();
        }),
        json<Meta>(`${root}/meta.json`, { cache: "no-cache" }),
        json<StyleSpecification>("https://tiles.openfreemap.org/styles/dark"),
      ]);
      if (gone) return;
      // As a blob, its type is ours to say. The app goes by a file's ending, and iOS 16 may not know that `.mjs` is a script.
      worker = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      lib.setWorkerUrl(worker);
      url.current = tileUrl(root, info);
      const [w, s, e] = info.bounds, most = info.zooms[1];
      for (const id of IDS) {
        const at = url.current(id);
        lib.addProtocol(riseOf(id), async (req, stop) => ({ data: await shapeTile(at(...tileOf(req.url)), id, stop.signal) }));
        lib.addProtocol(idOf(id), async (req, stop) => {
          const [z, x, y] = tileOf(req.url);
          return { data: await (z > most ? finerTile(at, landAt, info, z, x, y, stop.signal) : plainTile(at(z, x, y), stop.signal)) };
        });
      }
      const m = (made = new lib.Map({
        container: box.current!,
        style: restyle(style, info, live.current.unit),
        bounds: [w, s, e, 50],
        fitBoundsOptions: { padding: room(), absolutePadding: true },
        minZoom: 1.5, maxZoom: 13, maxPitch: MAX_TILT,
        centerClampedToGround: false, // Else the camera bobs over the 3D snow as you pan.
        attributionControl: false, // The panel carries the credits.
      }));
      m.addControl(new lib.NavigationControl(), "top-right");
      // The library doesn't put the snow and the land back once the graphics have been lost, as when a phone has kept the page asleep. A new map does.
      m.on("webglcontextrestored", () => setAttempt((n) => n + 1));
      if (start.at) m.jumpTo({ center: [start.at[1], start.at[0]], zoom: start.at[2], padding: room() });
      // From the forecast it starts high up and swoops down to the place, below.
      else if (start.pin) m.jumpTo({ center: [start.pin.lon, start.pin.lat], zoom: 5, padding: room() });
      if (start.tilt) m.jumpTo({ pitch: start.tilt[0], bearing: start.tilt[1] });
      const canvas = m.getCanvas();
      canvas.setAttribute("aria-label", "Snow map. Arrow keys move it, plus and minus zoom, and Enter reads the snow at its center.");

      const pick = (lat: number, lon: number) => {
        const h = home.current, c = m.getCenter().wrap(), spot = { lat, lon, name: "" };
        setNote("");
        tap();
        setShut(true);
        // Where the map is goes on record too, if it hasn't moved yet: a map that is made again with a spot and no
        // position flies to the spot, as it does on arriving from the forecast.
        setView((v) => ({ ...v, at: v.at ?? [c.lat, c.lng, m.getZoom()], pin: { ...spot, own: !!h && ownSpot(h, spot) } }));
        // On a phone the reading makes the panel taller: keep the spot above it.
        requestAnimationFrame(() => {
          const under = m.project([lon, lat]).y - panel.current!.getBoundingClientRect().top + 40;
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
      // Not "load": that waits for every tile, and a map that fills in feels faster than a blank one.
      m.once("style.load", () => {
        if (gone) return;
        m.on("move", () => raise(m, live.current.layer));
        m.on("moveend", () => raise(m, live.current.layer));
        setState("ready");
        const to = start.at ? undefined : start.pin;
        if (!to) return;
        setView((v) => ({ ...v, tilt: ARRIVE }));
        // Bare ground is dull up close, so there it stays high enough to show the nearest snow.
        void valueAt(url.current!("depth"), info, to.lat, to.lon).catch(() => null).then((mm) => {
          if (!gone) m.flyTo({ center: [to.lon, to.lat], zoom: mm ? 10 : 7.2, pitch: ARRIVE[0], bearing: ARRIVE[1], padding: room(), duration: 3200 });
        });
      });
    })().catch((e) => {
      console.error(e);
      if (!gone) setState("failed");
    });
    return () => {
      gone = true;
      map.current = null;
      made?.remove();
      URL.revokeObjectURL(worker);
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
    m.setLayoutProperty("peaks", "text-field", peakText(unit));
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
      const element = document.createElement("div");
      element.className = "smap-pin";
      marker.current = new lib.Marker({ element }).setLngLat([pin.lon, pin.lat]).addTo(m);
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

  // On a return to the page "now" may be hours later. Whether you could make snow is asked again (a recent answer comes
  // from the cache), and if NOAA has sent a newer snow map since, the map is made again with it.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return;
      setSeen((n) => n + 1);
      if (meta) json<Meta>(`${tilesAt()}/meta.json`, { cache: "no-cache" }).then((now) => now.time !== meta.time && setAttempt((n) => n + 1), () => {});
    };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [meta]);
  useEffect(() => {
    if (!pin) return;
    const key = keyOf(pin), stop = new AbortController();
    api.forecast({ ...pin, region: "" }, stop.signal).then(
      (data) => !stop.signal.aborted && setAir({ key, data }),
      () => !stop.signal.aborted && setAir({ key, failed: true }),
    );
    return () => stop.abort();
  }, [pin, seen]);

  // Kept in this tab rather than in the address: Google Analytics would count every move as a page view, with its place.
  useEffect(() => {
    if (state === "ready") save("map", { query: writeView(view), home: home.current }, true);
  });

  function closeMenu() {
    setMenu(false);
    setSearchMsg("");
    locating.current++;
    // Only from the menu itself: a button elsewhere that flies the map keeps the keyboard's place.
    if (menu && matchMedia("(pointer: fine)").matches) searchButton.current?.focus({ preventScroll: true });
  }
  /** Flies to a place; `mine` is the visitor's own location. `look` is for the famous ones: close in and leaning, so the mountains stand up. */
  function goTo(p: Pin, mine = false, look?: [number, number]) {
    if (mine) home.current = p;
    p = { ...p, own: !!home.current && ownSpot(home.current, p) };
    closeMenu();
    setNote("");
    tap();
    // Drawn at once, as the flight ends above the panel's new height.
    flushSync(() => {
      setShut(true);
      // The old center goes too: the map only reports the new one when it lands.
      setView((v) => ({ ...v, at: undefined, pin: p, tilt: look ?? v.tilt }));
    });
    map.current?.flyTo({ center: [p.lon, p.lat], zoom: look ? 11.4 : 9, padding: room(), ...(look && { pitch: look[0], bearing: look[1] }) });
  }
  // A position can take seconds to arrive: it is dropped if the visitor has closed the menu or gone elsewhere.
  const locating = useRef(0);
  function locate() {
    const mine = ++locating.current;
    // The search box and the button on the map both end up here, and only one of the two is in view.
    const say = (text: string) => { setSearchMsg(text); setNote(text); };
    say("Finding you…");
    position().then(
      ({ lat, lon }) => mine === locating.current && goTo({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name: HERE }, true),
      async (e: unknown) => {
        const why = (await denied(e)) ? `Location is turned off for Snowgun${native() ? " in Settings" : " in this browser"}.` : "Couldn’t find your location.";
        if (mine === locating.current) say(`${why} Search for a town instead.`);
      },
    );
  }
  function clear() {
    flushSync(() => {
      setShut(load("map-shut", isYes) ?? false);
      setView((v) => ({ ...v, pin: undefined }));
    });
  }
  function wholeCountry() {
    const [w, s, e] = meta!.bounds;
    tap();
    clear();
    setView((v) => ({ ...v, at: undefined }));
    map.current?.fitBounds([w, s, e, 50], { padding: room(), absolutePadding: true, pitch: solid ? FAR_TILT : 0, bearing: 0 });
  }

  /** Folds the panel on a phone, or unfolds it, from wherever a finger left it. */
  function fold(next: boolean) {
    const el = more.current!, was = el.offsetHeight;
    el.style.height = "";
    flushSync(() => setShut(next));
    // With a spot picked it folds by itself, so only what you do without one says how you like it.
    if (!pin) save("map-shut", next);
    tap();
    if (!narrow()) return;
    // What was in the middle of the free part of the map goes to its new middle. Unfolding would cover a spot lower
    // down, so then the spot goes there.
    map.current?.easeTo({ padding: room(), ...(pin && !next && { center: [pin.lon, pin.lat] }) });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const frame = (px: number) => ({ height: `${px}px`, visibility: "visible" });
    el.animate([frame(was), frame(el.offsetHeight)], { duration: 320, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" });
  }
  /** Where a drag of the panel's handle started, how tall the folding part was, and whether it moved enough not to count as a tap. */
  const grab = useRef<{ y: number; tall: number; moved: boolean }>(null);
  function pull(ev: PointerEvent) {
    const g = grab.current, el = more.current!;
    if (!g || (!g.moved && Math.abs(ev.clientY - g.y) < 6)) return;
    g.moved = true;
    el.style.height = "auto";
    el.style.visibility = "visible";
    el.style.height = `${Math.max(0, Math.min(el.offsetHeight, g.tall + g.y - ev.clientY))}px`;
  }
  function drop(ev: PointerEvent) {
    const g = grab.current;
    if (!g?.moved) return;
    more.current!.style.visibility = "";
    const by = ev.clientY - g.y;
    fold(Math.abs(by) > 24 ? by > 0 : shut);
  }
  /** The visitor's own location goes to the forecast page through this tab's storage, not the address. */
  function handOver(p: Pin) {
    if (p.own) save("link", { name: pinName(p), region: "", lat: p.lat, lon: p.lon, here: true }, true);
  }
  function toggle3d() {
    tap();
    setNote(solid ? "" : matchMedia("(pointer: coarse)").matches ? "Twist two fingers to turn, or slide them to tilt." : "Drag with the right button to turn and tilt the map, or hold Shift and use the arrow keys.");
    // Leaning far over the whole country would squeeze it against the horizon.
    const m = map.current!, pitch = solid ? 0 : m.getZoom() < 4 ? FAR_TILT : 55;
    setView((v) => ({ ...v, tilt: solid ? undefined : [pitch, 0] }));
    m.easeTo({ pitch, bearing: 0, duration: 1400 });
  }
  async function share() {
    // The link leads to what's on screen, except the visitor's own spot and a map that is still near their home.
    const query = shareView(view, home.current), hid = query !== writeView(view) && !query.includes("spot=");
    const link = `${native() ? `${SITE}/map.html` : location.origin + location.pathname}${query}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Snow map", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setNote(hid ? "Link copied. It leaves out the place, to keep your location private." : "Link copied.");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Couldn’t copy the link: the browser didn’t allow it.");
    }
  }

  const steps = LAYERS[layer][unit];
  const shown = pin && reading.key === keyOf(pin) ? reading : undefined;
  const time = meta && new Date(meta.time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric" });
  const make = pin && air.key === keyOf(pin) ? air : undefined;
  const range = from ? `Over ${steps[from]} ${unitName(unit)}` : "All snow";
  const off = state !== "ready";

  const legend = (
    <div className="smap-legend" style={{ "--ramp": RAMP.join(","), "--off": `${(from / (RAMP.length - 1)) * 100}%` } as CSSProperties}>
      <label htmlFor="smap-from">{LAYERS[layer].name}, {unit === "F" ? "inches" : "centimeters"} <b>{range}</b></label>
      <input id="smap-from" type="range" min={0} max={RAMP.length - 1} step={1} value={from} aria-valuetext={range} onChange={(e) => { tap("tick"); setView((v) => ({ ...v, from: Number(e.target.value) })); }} />
      <div className="smap-ticks" aria-hidden="true">{steps.map((v, i) => <span key={v} className={i < from ? "off" : undefined}>{i ? v : `≤${v}`}</span>)}</div>
    </div>
  );

  return (
    <main className={`smap${solid ? " smap-solid" : ""}${off ? "" : " smap-on"}`}>
      <h1 className="sr">Snow map of the lower 48 states</h1>
      <div className="smap-map" ref={box} />
      <div className="smap-tip" ref={tip} hidden aria-hidden="true" />
      {off && (
        <div className="smap-wait" role="status">
          {state === "loading" ? <p>Loading the snow map…</p> : (
            <>
              <p>The snow map didn’t load. Check your connection{native() ? "" : ", or try a different browser if it keeps happening"}.</p>
              <button className="solid" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </>
          )}
        </div>
      )}

      <div className="smap-top">
        <a className="smap-back" href={pageLink("")} aria-label="Back to the forecast" title="Back to the forecast" onClick={() => tap()}><Icon d="M14.5 5.5 8 12l6.5 6.5" /></a>
        <button ref={searchButton} className="place" aria-expanded={menu} aria-haspopup="dialog" disabled={off} onClick={() => (menu ? closeMenu() : setMenu(true))}>
          <Icon d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4" />
          <span>{pin?.name || "Search for a town"}</span>
        </button>
        {menu && (
          <>
            <div className="pp-scrim" onClick={closeMenu} aria-hidden="true" />
            <PlacePicker onPick={(p: Place) => goTo({ lat: p.lat, lon: p.lon, name: p.name })} onLocate={locate} msg={searchMsg} onClose={closeMenu} />
          </>
        )}
      </div>

      <div className="smap-tools">
        <button aria-label="3D" aria-pressed={solid} disabled={off} onClick={toggle3d}>3D</button>
        <button aria-label="Go to my location" title="Go to my location" disabled={off} onClick={locate}><Icon d="M20.5 3.5 3.5 10.6l7 2.9 2.9 7z" /></button>
        <button aria-label="Whole country" title="Whole country" disabled={off} onClick={wholeCountry}><Icon d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" /></button>
        <button aria-label="Share this view" title="Share this view" disabled={off} onClick={share}><Icon d="M12 15V4M8 7.5 12 3.5l4 4M6 11.5H5V20h14v-8.5h-1" /></button>
      </div>

      <section className={`smap-panel${shut ? " smap-shut" : ""}`} ref={panel} aria-label="Snow map controls">
        <p className="smap-credit">
          <a href="https://nsidc.org/data/g02158">NOAA</a> <a href="https://mapterhorn.com/attribution">© Mapterhorn</a> <a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        </p>
        <button className="smap-grab" aria-expanded={!shut} aria-label="More map controls"
          onPointerDown={(e) => { grab.current = { y: e.clientY, tall: more.current!.offsetHeight, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}
          onClick={(e) => { if (!e.detail || !grab.current?.moved) fold(!shut); grab.current = null; }} />

        {pin ? (
          <div className="smap-spot" aria-live="polite">
            <p className="smap-where">
              <b>{pinName(pin)}</b>
              <button aria-label="Clear this spot" onClick={() => { clear(); map.current?.easeTo({ padding: room() }); map.current?.getCanvas().focus({ preventScroll: true }); }}><Icon d="M6 6l12 12M18 6 6 18" /></button>
            </p>
            <div className="smap-read">
              {shown?.failed ? <p>Couldn’t read the snow there. Pick the spot again to retry.</p>
              : !shown?.mm ? <p>Reading the snow…</p>
              : shown.mm.depth === null ? <p>No snow data here. It covers land in the lower 48 states.</p>
              : shown.mm.depth === ODD ? <p>NOAA’s number can’t be right here: it’s deeper than any snow measured in the US.</p>
              : (
                <dl>
                  {IDS.filter((id) => id === "depth" || shown.mm!.depth).map((id) => <div key={id}><dd>{amount(shown.mm![id] ?? 0, unit)}</dd><dt>{LAYERS[id].name}</dt></div>)}
                </dl>
              )}
            </div>
            {shown?.mm?.depth !== null && (
              <a className="smap-make" href={pageLink("") + (pin.own ? "" : `?${new URLSearchParams({ name: pinName(pin), region: "", lat: pin.lat.toFixed(4), lon: pin.lon.toFixed(4) })}`)}
                onClick={() => handOver(pin)} style={{ "--c": make?.data ? `var(--q${make.data.now.q})` : "var(--mute)" } as CSSProperties}>
                <span>{make?.data ? snowmaking(make.data) : make?.failed ? "Couldn’t check the snowmaking weather" : "Checking the snowmaking weather…"}</span>
                <b>Forecast</b>
              </a>
            )}
          </div>
        ) : legend}

        <div className="smap-more" ref={more}>
          {pin && legend}
          <div className="smap-row">
            <div className="seg" role="group" aria-label="What to show">
              {IDS.map((id) => <button key={id} aria-pressed={layer === id} onClick={() => { tap("tick"); setView((v) => ({ ...v, layer: id })); }}>{LAYERS[id].name}</button>)}
            </div>
            <div className="seg" role="group" aria-label="Units">
              {(["F", "C"] as const).map((u) => <button key={u} aria-pressed={unit === u} onClick={() => { tap("tick"); setUnit(u); save("unit", u); }}>{unitName(u)}</button>)}
            </div>
          </div>
          {!!meta?.spots?.length && (
            <ul className="smap-spots" aria-label="Fly to a snowy place">
              {meta.spots.map((p) => (
                <li key={p.name}><button disabled={off} onClick={() => goTo({ lat: p.lat, lon: p.lon, name: p.name }, false, [66, -15])}>{p.name} <b>{amount(p.mm, unit)}{layer === "water" && " deep"}</b></button></li>
              ))}
            </ul>
          )}
          <p className="smap-when">
            {time && <>{stale ? "NOAA hasn’t sent a newer map since" : "Snow as of"} {time}. </>}
            {solid ? (close ? "The mountains stand a little taller than life. " : "Height is the amount of snow, exaggerated. ") : ""}
            {close ? "NOAA’s squares are about 1 km. The finer detail is estimated from the terrain." : "On a grid of about 1 km, so your yard can differ."}
          </p>
        </div>
        {/* The key restarts its fade for each new message. */}
        <div className="smap-note" role="status">{note && <p key={note}>{note}</p>}</div>
      </section>
    </main>
  );
}
