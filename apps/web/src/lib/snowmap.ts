// The snow map's layers, colors, links and number reading. The tiles come from scripts/snow-tiles.mjs.
import { QUALITY, type Forecast } from "@snow/shared";
import type { ExpressionSpecification } from "maplibre-gl";
import { wall, when, type Unit } from "./format";
import { native } from "./location";

export type LayerId = "depth" | "water";
/** What the tile script writes beside the tiles. */
export interface Meta { time: string; bounds: [number, number, number, number]; zooms: [number, number]; spots?: Spot[] }
/** A famous snowy place, with NOAA's depth there in millimetres. */
export interface Spot { name: string; lat: number; lon: number; mm: number }

/** Where each color sits on the legend. The two units' lists line up, so a filter keeps its place when the unit changes. */
export const LAYERS: Record<LayerId, { name: string; what: string } & Record<Unit, number[]>> = {
  depth: { name: "Snow depth", what: "How deep the snow is on the ground.", F: [1, 3, 6, 12, 24, 48, 96, 144], C: [2, 8, 15, 30, 60, 120, 240, 360] },
  water: { name: "Water in snow", what: "How much water you’d get if the snow melted.", F: [0.1, 0.5, 1, 2, 5, 10, 20, 40], C: [0.2, 1, 2, 5, 12, 25, 50, 100] },
};
/** One hue, and brighter always means more, so it reads the same with any kind of color vision. */
export const RAMP = ["#27568f", "#3a70b0", "#4f8ccd", "#6aa8e2", "#8dc3f0", "#b3daf7", "#d8edfc", "#ffffff"];

const mmPer = (u: Unit) => (u === "F" ? 25.4 : 10);
export const unitName = (u: Unit) => (u === "F" ? "in" : "cm");

/** Colors for every depth. `from` is the legend step the visitor filtered to: anything under it is see-through. */
export function paint(layer: LayerId, unit: Unit, from: number): ExpressionSpecification {
  const mm = LAYERS[layer][unit].map((v) => v * mmPer(unit));
  const start = from ? mm[from] : 1; // Any snow at all, down to a millimetre.
  const steps = mm.flatMap((v, i) => (i >= from && v > start ? [v, RAMP[i]] : []));
  return ["interpolate", ["linear"], ["elevation"], start - 0.5, "rgba(0,0,0,0)", start, RAMP[from], ...steps] as ExpressionSpecification;
}

/** The zoom where 3D changes from the shape of the snow to the real mountains. Both lie flat there, so nothing jumps. */
export const NEAR = 8.4;
/**
 * How many times taller than life the ground stands in 3D. Zoomed out it is the snow that stands up: a metre of it can't
 * be seen on a map of a country, so the height shrinks as you zoom in and stays about the same size on screen. Each
 * layer's brightest color stands equally high. Closer in it is the land, a little taller than it really is. Both grow
 * with the tilt, from flat when seen from above.
 */
export function lift(layer: LayerId, zoom: number, pitch: number): { land: boolean; times: number } {
  const land = zoom >= NEAR, lean = pitch < 1 ? 0 : Math.min(1, pitch / 45);
  return { land, times: lean * (land ? 1.3 * Math.min(1, zoom - NEAR) : (4e6 * 2 ** (-0.9 * zoom) * Math.min(1, NEAR - zoom)) / top(layer)) };
}

/** Millimetres as people read them: "No snow", "under 0.1 in", "3.4 in", "27 in". */
export function amount(mm: number, unit: Unit): string {
  if (!mm) return "No snow";
  if (mm === ODD) return "Not reliable";
  const v = mm / mmPer(unit);
  if (v < 0.1) return `under 0.1 ${unitName(unit)}`;
  return `${v < 9.95 ? Number(v.toFixed(1)) : Math.round(v).toLocaleString("en-US")} ${unitName(unit)}`;
}

/** Whether you could make snow at a spot, in one line. */
export function snowmaking(f: Forecast): string {
  const now = wall(f.now.time), w = f.windows[0];
  if (f.now.q === 3)
    return !w ? "Too warm to make snow all week" : w.start === f.nowIndex ? "Just too warm to make snow right now" : `Too warm to make snow until ${when(wall(f.hours[w.start].time), now)}`;
  const good = `${QUALITY[f.now.q].name} for making snow now`;
  if (w?.start !== f.nowIndex) return `${good}, but warming up`;
  return w.open ? `${good}, and cold enough all week` : `${good}, until ${when(wall(f.hours[w.end].time), now).replace(" around ", " at ")}`;
}

export const SITE = "https://snowcast.sanderblue.com";
/** Where the snow is. The iOS app carries its pages with it, but the snow changes daily, so there it comes from the website. */
export const tilesAt = () => (native() && process.env.NODE_ENV === "production" ? `${SITE}/snow` : `${location.origin}${process.env.BASE_PATH ?? ""}/snow`);
/** The date in the address makes each day's tiles new to the browser's cache. */
export const tileUrl = (root: string, meta: Meta) => (id: LayerId) => (z: number, x: number, y: number) => `${root}/${id}/${z}/${x}/${y}.png?${meta.time.slice(0, 13)}`;
/** Millimetres of snow on the ground at a place, or null where that isn't known. */
export async function depthAt(lat: number, lon: number): Promise<number | null> {
  const root = tilesAt(), res = await fetch(`${root}/meta.json`, { cache: "no-cache" });
  if (!res.ok) return null;
  const meta = (await res.json()) as Meta;
  // The forecast shows this without a date, so not once the map has gone a week without new snow from NOAA.
  if (Date.now() - Date.parse(meta.time) > 7 * 864e5) return null;
  const mm = await valueAt(tileUrl(root, meta)("depth"), meta, lat, lon);
  return mm === ODD ? null : mm;
}

export const SIZE = 512;
/** NOAA's grid: 120 squares to a degree. */
export const PER_DEGREE = 120;
/** Marks a pixel NOAA gives no value for. No snow is that deep: the data stops at 32,767. */
export const NONE = 0xffff;
/** Marks one where its number can't be right: deeper than any snow measured in the US. */
export const ODD = 0xfffe;

/** Which tile holds a point, and which of its pixels. */
export function pixelAt(lat: number, lon: number, z: number) {
  const n = SIZE * 2 ** z;
  const px = Math.floor(((lon + 180) / 360) * n);
  const py = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return { x: Math.floor(px / SIZE), y: Math.floor(py / SIZE), i: (py % SIZE) * SIZE + (px % SIZE) };
}

/** A tile's pixels as millimetres: red * 256 + green, or what blue marks instead. */
export function decode(rgba: ArrayLike<number>): Uint16Array {
  const mm = new Uint16Array(rgba.length / 4);
  for (let i = 0, o = 0; i < mm.length; i++, o += 4) mm[i] = !rgba[o + 2] ? rgba[o] * 256 + rgba[o + 1] : rgba[o + 2] === 2 ? ODD : NONE;
  return mm;
}

/**
 * One of our own tiles, byte for byte, as red, green, blue and alpha. Reading it back from a canvas is less code, but
 * Brave, Firefox and Safari's private windows alter what a page reads from one, so that it can't be used to tell
 * visitors apart. In Brave that made one depth in a thousand wrong, some by ten inches.
 */
export async function unpng(file: ArrayBuffer): Promise<Uint8ClampedArray<ArrayBuffer>> {
  // shortcut: reads only what scripts/snow-tiles.mjs writes (8-bit RGB, each row as its difference from the row above); any other image goes to the canvas.
  const odd = new Error("Not one of our tiles"), at = new DataView(file), parts: Uint8Array<ArrayBuffer>[] = [];
  if (at.getUint32(16) !== SIZE || at.getUint32(20) !== SIZE || at.getUint16(24) !== 0x0802 || at.getUint8(28)) throw odd;
  for (let o = 8; o < file.byteLength; o += at.getUint32(o) + 12)
    if (at.getUint32(o + 4) === 0x49444154) parts.push(new Uint8Array(file, o + 8, at.getUint32(o))); // "IDAT"
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  const row = SIZE * 3 + 1, above = SIZE * 4, out = new Uint8ClampedArray(SIZE * above);
  if (raw.length !== row * SIZE) throw odd;
  for (let j = 0, o = 0; j < SIZE; j++) {
    if (raw[j * row] !== 2) throw odd;
    for (let i = j * row + 1; i < (j + 1) * row; i += 3, o += 4) {
      for (let k = 0; k < 3; k++) out[o + k] = (raw[i + k] + (j ? out[o + k - above] : 0)) & 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

let scratch: CanvasRenderingContext2D | undefined;
/** Any other image's pixels, read from a canvas. One canvas serves them all: iPhones limit how much canvas a page may hold. */
async function drawn(file: Blob) {
  const image = await createImageBitmap(file, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  if (!scratch) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    scratch = canvas.getContext("2d", { willReadFrequently: true })!;
  }
  scratch.clearRect(0, 0, SIZE, SIZE);
  scratch.drawImage(image, 0, 0);
  image.close();
  return scratch.getImageData(0, 0, SIZE, SIZE).data;
}
let exact: Promise<boolean> | undefined;
/**
 * Whether a canvas here gives back an image's own pixels (see `unpng`). The first of our tiles is read both ways to find
 * out. Until then it is taken to, as it is on iPhones before iOS 16.4, which can't unpack a tile themselves.
 */
export const canvasIsExact = () => exact ?? Promise.resolve(true);

/** A 512-pixel tile's red, green, blue and alpha. */
export async function pixels(url: string, signal?: AbortSignal): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  const file = await res.blob();
  let rgba;
  try {
    rgba = await unpng(await file.arrayBuffer());
  } catch {
    return drawn(file);
  }
  if (!exact) {
    const own = rgba.slice(); // The caller may change what it is handed before the canvas has been read.
    exact = drawn(file).then((seen) => seen.every((v, i) => v === own[i]), () => false);
  }
  return rgba;
}

/** Decoded tiles take half a megabyte each, so only the last few are kept. */
const KEEP = 16;
const tiles = new Map<string, Promise<Uint16Array>>();
const load = async (url: string) => decode(await pixels(url));

/** One of NOAA's tiles as it is. The numbers are in its colors, so the browser must not adjust them. */
export async function plainTile(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

/** The most a layer's snow is worth in height, in millimetres: the legend's brightest color. */
const top = (layer: LayerId) => LAYERS[layer].F[RAMP.length - 1] * mmPer("F");

/**
 * A tile for the 3D shape, no higher than the legend goes. In NOAA's data a few glaciers, such as Mount Rainier's, hold
 * up to 32,767 mm, the most its files can store, and would stand over the map like towers.
 */
export async function shapeTile(url: string, layer: LayerId, signal: AbortSignal): Promise<ImageBitmap> {
  const rgba = await pixels(url, signal);
  cap(rgba, top(layer));
  return createImageBitmap(new ImageData(rgba, SIZE));
}
export function cap(rgba: Uint8ClampedArray, max: number) {
  const most = Math.round(max);
  for (let o = 0; o < rgba.length; o += 4)
    if (rgba[o] * 256 + rgba[o + 1] > most) { rgba[o] = most >> 8; rgba[o + 1] = most & 255; }
}

/** Millimetres at a point, ODD where they can't be right, or null where NOAA has none: lakes, the sea, and outside the lower 48. */
export async function valueAt(url: (z: number, x: number, y: number) => string, meta: Meta, lat: number, lon: number, zoom = Infinity): Promise<number | null> {
  const [w, s, e, n] = meta.bounds;
  if (lon < w || lon > e || lat < s || lat > n) return null;
  const z = Math.max(meta.zooms[0], Math.min(meta.zooms[1], Math.floor(zoom)));
  // A pixel of the closest tiles is smaller than one of NOAA's squares and holds the square under its own middle. Near
  // a square's edge that is the one next door, so the point is read at the middle of its own square.
  if (z === meta.zooms[1]) {
    lon = w + (Math.floor((lon - w) * PER_DEGREE) + 0.5) / PER_DEGREE;
    lat = n - (Math.floor((n - lat) * PER_DEGREE) + 0.5) / PER_DEGREE;
  }
  const { x, y, i } = pixelAt(lat, lon, z);
  const key = url(z, x, y);
  const tile = tiles.get(key) ?? load(key);
  tiles.delete(key);
  tiles.set(key, tile);
  if (tiles.size > KEEP) tiles.delete(tiles.keys().next().value!);
  try {
    const mm = (await tile)[i];
    return mm === NONE ? null : mm;
  } catch (err) {
    tiles.delete(key);
    throw err;
  }
}

/** `own` marks the visitor's own location, or a spot they picked near it (see `ownSpot`): it never goes in an address. */
export interface Pin { lat: number; lon: number; name: string; own?: boolean }
/** What to call a spot that isn't a town: "39.64°N 106.37°W". */
export const pinName = (p: Pin) =>
  p.name || `${Math.abs(p.lat).toFixed(2)}°${p.lat < 0 ? "S" : "N"} ${Math.abs(p.lon).toFixed(2)}°${p.lon < 0 ? "W" : "E"}`;
/** Everything a shared link carries. `at` is latitude, longitude and zoom; `tilt` is there in 3D: degrees from straight down, and from north. */
export interface View { layer: LayerId; from: number; at?: [number, number, number]; tilt?: [number, number]; pin?: Pin }

export function writeView(v: View): string {
  const q = new URLSearchParams();
  if (v.layer !== "depth") q.set("layer", v.layer);
  if (v.from) q.set("over", String(v.from));
  if (v.at) q.set("at", v.at.map((n, i) => n.toFixed(i < 2 ? 3 : 1)).join(","));
  if (v.tilt) q.set("tilt", v.tilt.map((n) => n.toFixed(0)).join(","));
  if (v.pin) {
    q.set("spot", `${v.pin.lat.toFixed(4)},${v.pin.lon.toFixed(4)}`);
    if (v.pin.name) q.set("name", v.pin.name);
  }
  const text = q.toString(); // Not q.size: iPhones before iOS 17 don't have it.
  return text ? `?${text.replaceAll("%2C", ",")}` : "";
}

type Point = { lat: number; lon: number };
/** Whether a point would give the visitor's own location away. One degree is about 100 km. */
export const nearHome = (home: Point, p: Point) => Math.hypot(p.lat - home.lat, p.lon - home.lon) <= 1;
/**
 * Whether a spot is the visitor's own: their location itself, whatever it is called, or a spot they picked on the map
 * near it. A town or mountain they chose by name is theirs to share, however near.
 */
export const ownSpot = (home: Point, p: Pin) => Math.hypot(p.lat - home.lat, p.lon - home.lon) < 0.001 || (!p.name && nearHome(home, p));
/**
 * What a shared link says: everything on screen, but never the visitor's own spot, nor where the map is while that is
 * near their home. `home` is their location once the map has been told it, for the rest of the visit: a flight away from
 * it can be cut short, and they can come back.
 */
export const shareView = (v: View, home: Point | null) =>
  writeView({ ...v, at: home && v.at && nearHome(home, { lat: v.at[0], lon: v.at[1] }) ? undefined : v.at, pin: v.pin?.own ? undefined : v.pin });

/** As far as the map leans, in degrees from straight down. */
export const MAX_TILT = 70;
/** And as far as it leans over the whole country: further squeezes it against the horizon. */
export const FAR_TILT = 40;

/** Reads a link back. Anyone can edit one, so whatever doesn't make sense is ignored. */
export function readView(search: string): View {
  const q = new URLSearchParams(search);
  const nums = (k: string, count: number) => {
    const n = (q.get(k) ?? "").split(",").map((s) => (s.trim() ? Number(s) : NaN));
    return n.length === count && n.every(Number.isFinite) && Math.abs(n[0]) <= 85 && Math.abs(n[1]) <= 180 ? n : undefined;
  };
  const from = Number(q.get("over"));
  const at = nums("at", 3), tilt = nums("tilt", 2), pin = nums("spot", 2);
  const lean = tilt && tilt[0] >= 0 && tilt[0] <= MAX_TILT ? tilt : undefined;
  return {
    layer: q.get("layer") === "water" ? "water" : "depth",
    from: Number.isInteger(from) && from > 0 && from < RAMP.length ? from : 0,
    ...(at && { at: at as [number, number, number] }),
    // A lean without a place is over the whole country, north up: a link that left the visitor's own place out is one.
    ...(lean && { tilt: (at || pin ? lean : [Math.min(FAR_TILT, lean[0]), 0]) as [number, number] }),
    ...(pin && { pin: { lat: pin[0], lon: pin[1], name: (q.get("name") ?? "").slice(0, 80) } }),
  };
}
