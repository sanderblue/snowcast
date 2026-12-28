// The snow map's layers, colors, links and number reading. The tiles come from scripts/snow-tiles.mjs.
import type { ExpressionSpecification } from "maplibre-gl";
import type { Unit } from "./format";

export type LayerId = "depth" | "water";
/** What the tile script writes beside the tiles. */
export interface Meta { time: string; bounds: [number, number, number, number]; zooms: [number, number] }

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

/**
 * How many times taller than life the snow stands in 3D. A metre of snow can't be seen on a map of a country, so the
 * height shrinks as you zoom in and stays about the same size on screen. It grows with the tilt, from flat when seen
 * from above. Each layer's brightest color stands equally high. Past zoom 9 single squares of NOAA's grid fill the
 * screen and would turn into cliffs, so it shrinks faster there.
 */
export function lift(layer: LayerId, zoom: number, pitch: number): number {
  return pitch < 1 ? 0 : ((4e6 * 2 ** (-0.9 * zoom - 0.6 * Math.max(0, zoom - 9))) / top(layer)) * Math.min(1, pitch / 45);
}

/** Millimetres as people read them: "No snow", "under 0.1 in", "3.4 in", "27 in". */
export function amount(mm: number, unit: Unit): string {
  if (!mm) return "No snow";
  const v = mm / mmPer(unit);
  if (v < 0.1) return `under 0.1 ${unitName(unit)}`;
  return `${v < 9.95 ? Number(v.toFixed(1)) : Math.round(v).toLocaleString("en-US")} ${unitName(unit)}`;
}

const SIZE = 512;
/** Marks a pixel NOAA gives no value for. No snow is that deep: the data stops at 32,767. */
export const NONE = 0xffff;

/** Which tile holds a point, and which of its pixels. */
export function pixelAt(lat: number, lon: number, z: number) {
  const n = SIZE * 2 ** z;
  const px = Math.floor(((lon + 180) / 360) * n);
  const py = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return { x: Math.floor(px / SIZE), y: Math.floor(py / SIZE), i: (py % SIZE) * SIZE + (px % SIZE) };
}

/** A tile's pixels as millimetres: red * 256 + green, or NONE where blue is set. */
export function decode(rgba: ArrayLike<number>): Uint16Array {
  const mm = new Uint16Array(rgba.length / 4);
  for (let i = 0, o = 0; i < mm.length; i++, o += 4) mm[i] = rgba[o + 2] ? NONE : rgba[o] * 256 + rgba[o + 1];
  return mm;
}

/** Decoded tiles take half a megabyte each, so only the last few are kept. */
const KEEP = 16;
const tiles = new Map<string, Promise<Uint16Array>>();
async function draw(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  return { ctx, image: ctx.getImageData(0, 0, SIZE, SIZE) };
}
const load = async (url: string) => decode((await draw(url)).image.data);

/** The most a layer's snow is worth in height, in millimetres: the legend's brightest color. */
const top = (layer: LayerId) => LAYERS[layer].F[RAMP.length - 1] * mmPer("F");

/**
 * A tile for the 3D shape, no higher than the legend goes. In NOAA's data a few glaciers, such as Mount Rainier's, hold
 * up to 32,767 mm, the most its files can store, and would stand over the map like towers.
 */
export async function shapeTile(url: string, layer: LayerId, signal: AbortSignal): Promise<ImageBitmap> {
  const { ctx, image } = await draw(url, signal);
  cap(image.data, top(layer));
  ctx.putImageData(image, 0, 0);
  return createImageBitmap(ctx.canvas);
}
export function cap(rgba: Uint8ClampedArray, max: number) {
  const most = Math.round(max);
  for (let o = 0; o < rgba.length; o += 4)
    if (rgba[o] * 256 + rgba[o + 1] > most) { rgba[o] = most >> 8; rgba[o + 1] = most & 255; }
}

/** Millimetres at a point, or null where NOAA has none: lakes, the sea, and outside the lower 48. */
export async function valueAt(url: (z: number, x: number, y: number) => string, meta: Meta, lat: number, lon: number, zoom = Infinity): Promise<number | null> {
  const [w, s, e, n] = meta.bounds;
  if (lon < w || lon > e || lat < s || lat > n) return null;
  const z = Math.max(meta.zooms[0], Math.min(meta.zooms[1], Math.floor(zoom)));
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

export interface Pin { lat: number; lon: number; name: string }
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
  return q.size ? `?${q.toString().replaceAll("%2C", ",")}` : "";
}

/** As far as the map leans, in degrees from straight down. */
export const MAX_TILT = 60;

/** Reads a link back. Anyone can edit one, so whatever doesn't make sense is ignored. */
export function readView(search: string): View {
  const q = new URLSearchParams(search);
  const nums = (k: string, count: number) => {
    const n = (q.get(k) ?? "").split(",").map((s) => (s.trim() ? Number(s) : NaN));
    return n.length === count && n.every(Number.isFinite) && Math.abs(n[0]) <= 85 && Math.abs(n[1]) <= 180 ? n : undefined;
  };
  const from = Number(q.get("over"));
  const at = nums("at", 3), tilt = nums("tilt", 2), pin = nums("spot", 2);
  return {
    layer: q.get("layer") === "water" ? "water" : "depth",
    from: Number.isInteger(from) && from > 0 && from < RAMP.length ? from : 0,
    ...(at && { at: at as [number, number, number] }),
    ...(tilt && tilt[0] >= 0 && tilt[0] <= MAX_TILT && { tilt: tilt as [number, number] }),
    ...(pin && { pin: { lat: pin[0], lon: pin[1], name: (q.get("name") ?? "").slice(0, 80) } }),
  };
}
