// Draws the snow finer than NOAA's 1 km squares by following the lay of the land. The squares around a spot show how much
// more snow there is higher up, and each point between them is then colored by its own height. It is an estimate, for the
// picture only: every number the page gives is NOAA's own.
import { canvasIsExact, decode, NONE, ODD, PER_DEGREE, pixelAt, pixels, SIZE, type Meta } from "./snowmap";

/**
 * How much of that difference to believe. Tested on December 30, 2026 in nine mountain areas, by averaging NOAA's squares
 * over 4 and 8 km and rebuilding them: half was closer to the real squares than plain smoothing in all nine (depth was off
 * by 2% to 35% less at 8 km), and all of it was often worse.
 */
const STRENGTH = 0.5;
/** Hills lower than about this many metres say nothing about the snow, so flat land is only smoothed. */
const HILL = 30;
/** Glaciers aside, no square holds more than this many millimetres of depth: the legend's top. */
const TOP = 3658;

/** What a patch of squares says about the points between them. `cover` is 1 where NOAA has snow. */
export interface Rules { cols: number; snow: Float32Array; land: Float32Array; slope: Float32Array; cover: Float32Array }

/** Works out the rules from each square and the eight around it. `snow` is NaN where NOAA has no value: lakes, the sea, abroad. */
export function rules(snow: ArrayLike<number>, land: ArrayLike<number>, cols: number): Rules {
  const n = snow.length, rows = n / cols;
  const out: Rules = { cols, snow: new Float32Array(n), land: new Float32Array(n), slope: new Float32Array(n), cover: new Float32Array(n) };
  for (let r = 0, o = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, o++) {
      let k = 0, s = 0, h = 0, hh = 0, sh = 0, white = 0;
      for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++) {
        for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) {
          const v = snow[y * cols + x], up = land[y * cols + x];
          if (Number.isNaN(v) || Number.isNaN(up)) continue;
          k++; s += v; h += up; hh += up * up; sh += v * up; white += v > 0 ? 1 : 0;
        }
      }
      if (!k) continue; // All zeros: no snow.
      // A square without a value takes its neighbours' average, so the snow reaches the shore.
      const own = !Number.isNaN(snow[o]) && !Number.isNaN(land[o]);
      out.snow[o] = own ? snow[o] : s / k;
      out.land[o] = own ? land[o] : h / k;
      out.cover[o] = own ? (snow[o] > 0 ? 1 : 0) : white / k;
      out.slope[o] = (STRENGTH * (sh / k - (s / k) * (h / k))) / (hh / k - (h / k) ** 2 + HILL * HILL);
    }
  }
  return out;
}

/** Millimetres of snow at a point `u` squares across and `v` down from the middle of the first one, `height` metres up. */
export function between({ cols, snow, land, slope, cover }: Rules, u: number, v: number, height: number | undefined): number {
  const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, a = y * cols + x, c = a + cols;
  const nw = (1 - fx) * (1 - fy), ne = fx * (1 - fy), sw = (1 - fx) * fy, se = fx * fy;
  const mix = (t: Float32Array) => t[a] * nw + t[a + 1] * ne + t[c] * sw + t[c + 1] * se;
  if (!(mix(cover) >= 0.5)) return 0; // The snow line.
  return Math.max(1, Math.round(mix(snow) + (height === undefined ? 0 : mix(slope) * (height - mix(land)))));
}

/** Height in metres, from the red, green and blue of a terrain tile. */
export function metres(rgba: ArrayLike<number>) {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0, o = 0; i < out.length; i++, o += 4) out[i] = rgba[o] * 256 + rgba[o + 1] + rgba[o + 2] / 256 - 32768;
  return out;
}

/** Keeps the last few of something slow to make. A failure isn't kept, so it can be tried again. */
function keep<T>(most: number, make: (key: string) => Promise<T>) {
  const kept = new Map<string, Promise<T>>();
  return (key: string) => {
    const got = kept.get(key) ?? make(key);
    kept.delete(key);
    kept.set(key, got);
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    got.catch(() => kept.get(key) === got && kept.delete(key));
    return got;
  };
}
const snowTile = keep(12, async (url) => {
  const mm = decode(await pixels(url));
  return Float32Array.from(mm, (v) => (v === NONE ? NaN : v === ODD ? TOP : Math.min(v, TOP)));
});
const landTile = keep(12, async (url) => metres(await pixels(url, AbortSignal.timeout?.(8000))));

type At = (z: number, x: number, y: number) => string;
const latAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** A tile finer than NOAA's finest. If the land doesn't load, the snow is smoothed instead. */
export async function finerTile(snowAt: At, landAt: At, meta: Meta, z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  const most = meta.zooms[1], [west, south, east, north] = meta.bounds, n = SIZE * 2 ** z, whole = SIZE * 2 ** most;
  const cols = Math.round((east - west) * PER_DEGREE), rows = Math.round((north - south) * PER_DEGREE);
  /** Where this tile's pixels fall on NOAA's grid, in squares from the middle of the first. */
  const us = Array.from({ length: SIZE }, (_, i) => (((x * SIZE + i + 0.5) / n) * 360 - 180 - west) * PER_DEGREE - 0.5);
  const vs = Array.from({ length: SIZE }, (_, j) => (north - latAt((y * SIZE + j + 0.5) / n)) * PER_DEGREE - 0.5);
  const c0 = Math.floor(us[0]) - 1, r0 = Math.floor(vs[0]) - 1, wide = Math.floor(us[SIZE - 1]) + 3 - c0, tall = Math.floor(vs[SIZE - 1]) + 3 - r0;
  // Those squares and one more all round, read from the pixels of NOAA's finest tiles. A square is one to four of them.
  const px0 = Math.floor(((c0 / PER_DEGREE + west + 180) / 360) * whole), px1 = Math.ceil((((c0 + wide) / PER_DEGREE + west + 180) / 360) * whole);
  const rowOf = (py: number) => Math.floor((north - latAt((py + 0.5) / whole)) * PER_DEGREE) - r0;
  const scale = 2 ** (z - most);
  let py0 = Math.floor((y * SIZE) / scale), py1 = Math.ceil(((y + 1) * SIZE) / scale);
  while (rowOf(py0) >= 0) py0--;
  while (rowOf(py1) < tall) py1++;

  const nw = [Math.floor(px0 / SIZE), Math.floor(py0 / SIZE)], se = [Math.floor(px1 / SIZE), Math.floor(py1 / SIZE)];
  const each = async (get: (tx: number, ty: number) => Promise<Float32Array> | undefined) => {
    const jobs = [];
    for (let ty = nw[1]; ty <= se[1]; ty++) for (let tx = nw[0]; tx <= se[0]; tx++) jobs.push(get(tx, ty));
    return Promise.all(jobs);
  };
  const { x: tw, y: tn } = pixelAt(north, west, most), { x: te, y: ts } = pixelAt(south, east, most);
  const snows = await each((tx, ty) => (tx >= tw && tx <= te && ty >= tn && ty <= ts ? snowTile(snowAt(most, tx, ty)) : undefined));
  // A flight asks for tiles all along its way and drops most of them again. The downloads and the work from here on are for those still wanted.
  signal.throwIfAborted();
  // shortcut: where a canvas alters what it gives back, the land's heights would be off by up to 256 m, so there the snow is only smoothed; reading them through a VideoFrame would keep the detail.
  const [lands, high] = (await canvasIsExact())
    ? await Promise.all([each((tx, ty) => landTile(landAt(most, tx, ty))).catch(() => undefined), landTile(landAt(z, x, y)).catch(() => undefined)])
    : [];
  signal.throwIfAborted();
  const snow = new Float32Array(wide * tall).fill(NaN), land = new Float32Array(wide * tall), count = new Uint8Array(wide * tall);
  for (let py = py0; py <= py1; py++) {
    const r = rowOf(py), ty = Math.floor(py / SIZE);
    if (r < 0 || r >= tall) continue;
    for (let px = px0; px <= px1; px++) {
      const c = Math.floor((((px + 0.5) / whole) * 360 - 180 - west) * PER_DEGREE) - c0;
      if (c < 0 || c >= wide) continue;
      const tx = Math.floor(px / SIZE), t = (ty - nw[1]) * (se[0] - nw[0] + 1) + tx - nw[0], i = (py - ty * SIZE) * SIZE + px - tx * SIZE, o = r * wide + c;
      if (c + c0 >= 0 && c + c0 < cols && r + r0 >= 0 && r + r0 < rows) snow[o] = snows[t]?.[i] ?? NaN;
      land[o] += lands?.[t]?.[i] ?? 0;
      count[o]++;
    }
  }
  const got = rules(snow, land.map((v, o) => v / count[o]), wide), known = lands && high;
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let j = 0, o = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++, o++) {
      const mm = between(got, us[i] - c0, vs[j] - r0, known ? high[o] : undefined);
      rgba[o * 4] = mm >> 8;
      rgba[o * 4 + 1] = mm & 255;
      rgba[o * 4 + 3] = 255;
    }
  }
  return createImageBitmap(new ImageData(rgba, SIZE));
}
