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
async function load(url: string): Promise<Uint16Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  image.close();
  return decode(ctx.getImageData(0, 0, SIZE, SIZE).data);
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
/** Everything a shared link carries. `at` is latitude, longitude and zoom. */
export interface View { layer: LayerId; from: number; at?: [number, number, number]; pin?: Pin }

export function writeView(v: View): string {
  const q = new URLSearchParams();
  if (v.layer !== "depth") q.set("layer", v.layer);
  if (v.from) q.set("over", String(v.from));
  if (v.at) q.set("at", v.at.map((n, i) => n.toFixed(i < 2 ? 3 : 1)).join(","));
  if (v.pin) {
    q.set("spot", `${v.pin.lat.toFixed(4)},${v.pin.lon.toFixed(4)}`);
    if (v.pin.name) q.set("name", v.pin.name);
  }
  return q.size ? `?${q.toString().replaceAll("%2C", ",")}` : "";
}

/** Reads a link back. Anyone can edit one, so whatever doesn't make sense is ignored. */
export function readView(search: string): View {
  const q = new URLSearchParams(search);
  const nums = (k: string, count: number) => {
    const n = (q.get(k) ?? "").split(",").map((s) => (s.trim() ? Number(s) : NaN));
    return n.length === count && n.every(Number.isFinite) && Math.abs(n[0]) <= 85 && Math.abs(n[1]) <= 180 ? n : undefined;
  };
  const from = Number(q.get("over"));
  const at = nums("at", 3), pin = nums("spot", 2);
  return {
    layer: q.get("layer") === "water" ? "water" : "depth",
    from: Number.isInteger(from) && from > 0 && from < RAMP.length ? from : 0,
    ...(at && { at: at as [number, number, number] }),
    ...(pin && { pin: { lat: pin[0], lon: pin[1], name: (q.get("name") ?? "").slice(0, 80) } }),
  };
}
