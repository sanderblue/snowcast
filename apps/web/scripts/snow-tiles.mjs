// Turns NOAA's latest daily snow analysis (SNODAS, about 20 MB from NSIDC's public archive) into the map page's tiles:
// public/snow/{depth,water}/{z}/{x}/{y}.png plus meta.json. The deploy workflow runs it every day.
// Run it by hand with: node scripts/snow-tiles.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync, gunzipSync } from "node:zlib";

const ARCHIVE = "https://noaadata.apps.nsidc.org/NOAA/G02158/masked";
const OUT = fileURLToPath(new URL("../public/snow", import.meta.url));
/** Part of the file name NOAA gives each layer. Both hold whole millimetres. */
const LAYERS = { depth: "11036tS", water: "11034tS" };
/** Deeper than any snow measured in the US: 451 inches, at Tamarack, California, in 1911. NOAA's model goes past it on a few glaciers. */
const RECORD = 11_455;
/** Places people know for snow, offered on the map as somewhere to fly to. */
const SPOTS = [
  ["Paradise, Mt. Rainier", 46.786, -121.735], ["Mt. Baker Ski Area", 48.857, -121.665], ["Timberline, Mt. Hood", 45.331, -121.711], ["Crater Lake", 42.909, -122.142],
  ["Donner Pass", 39.317, -120.327], ["Mammoth Mountain", 37.631, -119.033], ["Logan Pass", 48.696, -113.718], ["Jackson Hole Resort", 43.597, -110.87],
  ["Alta", 40.588, -111.638], ["Berthoud Pass", 39.798, -105.777], ["Wolf Creek Pass", 37.483, -106.802], ["Mount Mansfield", 44.543, -72.814],
  ["Mount Washington", 44.27, -71.303], ["Tug Hill", 43.74, -75.63], ["Keweenaw", 47.36, -88.05], ["Lutsen", 47.664, -90.716],
];
const SIZE = 512;
/** 3D takes its shape from one or two zooms below the one on screen, so these start at the whole world. Zoom 7 is the first level finer than the data's 1/120° grid. */
const ZOOMS = [0, 1, 2, 3, 4, 5, 6, 7];

/** A tar is 512-byte headers, each followed by its file padded to 512. */
export function untar(tar) {
  /** @type {Record<string, Buffer>} */
  const files = {};
  for (let at = 0; tar[at];) {
    const text = (from, to) => tar.toString("latin1", at + from, at + to).replace(/\0.*/s, "").trim();
    const size = parseInt(text(124, 136), 8);
    files[text(0, 100)] = tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

/** One layer's grid, north-west corner first, with its position read from the header NOAA ships beside it. */
export function readGrid(files, code) {
  const file = (ext) => {
    const name = Object.keys(files).find((n) => n.includes(code) && n.endsWith(ext));
    if (!name) throw new Error(`The archive has no ${code} ${ext} file`);
    return gunzipSync(files[name]);
  };
  const head = Object.fromEntries(file(".txt.gz").toString().split("\n").map((l) => l.split(/:\s(.*)/s).map((s) => s?.trim())));
  const num = (k) => {
    const n = parseFloat(head[k]);
    if (!Number.isFinite(n)) throw new Error(`The header of ${code} has no "${k}"`);
    return n;
  };
  if (!head["Data units"]?.startsWith("Meters / 1000")) throw new Error(`${code} is no longer in millimetres: ${head["Data units"]}`);
  const cols = num("Number of columns"), rows = num("Number of rows");
  const data = file(".dat.gz");
  if (data.length !== cols * rows * 2) throw new Error(`${code} is cut short`);
  data.swap16(); // Big-endian in the file.
  return {
    cols, rows, none: num("No data value"),
    west: num("Minimum x-axis coordinate"), east: num("Maximum x-axis coordinate"),
    south: num("Minimum y-axis coordinate"), north: num("Maximum y-axis coordinate"),
    cells: new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)),
    time: new Date(Date.UTC(num("Stop year"), num("Stop month") - 1, num("Stop day"), num("Stop hour"))).toISOString(),
  };
}

const lonOf = (x) => x * 360 - 180;
const latOf = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const xOf = (lon) => (lon + 180) / 360;
const yOf = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

/** For each pixel along one side of a tile, the grid cells it covers: [first, last], or none when off the grid. */
function spans(tile, z, count, toCell) {
  const n = SIZE * 2 ** z;
  return Array.from({ length: SIZE }, (_, i) => {
    const a = toCell((tile * SIZE + i) / n), b = toCell((tile * SIZE + i + 1) / n);
    // Zoomed out, a pixel averages the cells whose centres it holds; zoomed in, it is the one cell under its centre.
    const first = Math.ceil(a - 0.5), last = Math.ceil(b - 0.5) - 1;
    const mid = Math.floor((a + b) / 2);
    const [f, l] = last < first ? [mid, mid] : [first, last];
    return l < 0 || f >= count ? null : [Math.max(f, 0), Math.min(l, count - 1)];
  });
}

/**
 * RGB pixels: millimetres = red * 256 + green. Blue is 1 where NOAA has no value (sea, lakes, outside the US), and 2
 * where its depth can't be right (`g.odd`, one flag per cell). Those cells stay out of the averages.
 */
export function tilePixels(g, z, x, y) {
  const cols = spans(x, z, g.cols, (t) => ((lonOf(t) - g.west) / (g.east - g.west)) * g.cols);
  const rows = spans(y, z, g.rows, (t) => ((g.north - latOf(t)) / (g.north - g.south)) * g.rows);
  const px = Buffer.alloc(SIZE * SIZE * 3);
  for (let j = 0, o = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++, o += 3) {
      let sum = 0, n = 0, odd = 0;
      if (rows[j] && cols[i]) {
        for (let r = rows[j][0]; r <= rows[j][1]; r++) {
          for (let c = cols[i][0]; c <= cols[i][1]; c++) {
            const at = r * g.cols + c, v = g.cells[at];
            // No value is -9999. Nothing else below zero is a measurement either, and it couldn't be stored.
            if (v === g.none || v < 0) continue;
            if (g.odd[at]) odd = v;
            else { sum += v; n++; }
          }
        }
      }
      if (n || odd) px.writeUInt16BE(n ? Math.round(sum / n) : odd, o);
      if (!n) px[o + 2] = odd ? 2 : 1;
    }
  }
  return px;
}

/**
 * The famous places on one tile that have snow, read from its pixels, so each shows the number a tap on the map gives:
 * like a tap, in the middle of the place's cell (see `valueAt` in src/lib/snowmap.ts).
 */
export function spotsIn(g, px, z, x, y) {
  const n = SIZE * 2 ** z, per = g.cols / (g.east - g.west), mid = (cells) => (Math.floor(cells) + 0.5) / per;
  return SPOTS.flatMap(([name, lat, lon]) => {
    const i = Math.floor(xOf(g.west + mid((lon - g.west) * per)) * n) - x * SIZE, j = Math.floor(yOf(g.north - mid((g.north - lat) * per)) * n) - y * SIZE;
    if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) return [];
    const o = (j * SIZE + i) * 3, mm = px.readUInt16BE(o);
    return px[o + 2] || !mm ? [] : [{ name, lat, lon, mm }];
  });
}

/** A minimal 8-bit RGB PNG. Each row is stored as its difference from the row above, which suits smooth data. */
export function png(px) {
  const chunk = (type, body) => {
    const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), body, Buffer.alloc(4)]);
    b.writeUInt32BE(body.length);
    b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4);
    return b;
  };
  const row = SIZE * 3, raw = Buffer.alloc((row + 1) * SIZE);
  for (let j = 0; j < SIZE; j++) {
    raw[j * (row + 1)] = 2;
    for (let i = 0; i < row; i++) raw[j * (row + 1) + 1 + i] = px[j * row + i] - (j ? px[(j - 1) * row + i] : 0);
  }
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

async function get(url) {
  for (let left = 2; ; left--) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} from ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (!left) throw e;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/** The newest day in the archive, going back up to a week. */
async function latest() {
  for (let back = 0; back < 7; back++) {
    const d = new Date(Date.now() - back * 864e5);
    const day = d.toISOString().slice(0, 10).replaceAll("-", "");
    const month = `${day.slice(4, 6)}_${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}`;
    const tar = await get(`${ARCHIVE}/${day.slice(0, 4)}/${month}/SNODAS_${day}.tar`);
    if (tar) return tar;
  }
  throw new Error("NOAA's archive has nothing from the past week");
}

async function main() {
  const files = untar(await latest());
  const tmp = `${OUT}.new`;
  rmSync(tmp, { recursive: true, force: true });
  const odd = Uint8Array.from(readGrid(files, LAYERS.depth).cells, (v) => (v > RECORD ? 1 : 0));
  const spots = [];
  let meta;
  for (const [name, code] of Object.entries(LAYERS)) {
    const g = { ...readGrid(files, code), odd };
    assert(!meta || meta.time === g.time, "Depth and water are from different times");
    assert(g.cells.length === odd.length, "Depth and water are on different grids");
    meta = { time: g.time, bounds: [g.west, g.south, g.east, g.north], zooms: [ZOOMS[0], ZOOMS.at(-1)], spots };
    let bytes = 0, count = 0;
    for (const z of ZOOMS) {
      const n = 2 ** z;
      for (let x = Math.floor(xOf(g.west) * n); x <= Math.floor(xOf(g.east) * n); x++) {
        mkdirSync(`${tmp}/${name}/${z}/${x}`, { recursive: true });
        for (let y = Math.floor(yOf(g.north) * n); y <= Math.floor(yOf(g.south) * n); y++) {
          const px = tilePixels(g, z, x, y);
          if (name === "depth" && z === ZOOMS.at(-1)) spots.push(...spotsIn(g, px, z, x, y));
          const image = png(px);
          writeFileSync(`${tmp}/${name}/${z}/${x}/${y}.png`, image);
          bytes += image.length;
          count++;
        }
      }
    }
    console.log(`${name}: ${count} tiles, ${(bytes / 1e6).toFixed(1)} MB, ${g.time}`);
  }
  spots.sort((a, b) => b.mm - a.mm);
  writeFileSync(`${tmp}/meta.json`, JSON.stringify(meta));
  // Swapped in whole, so a failed run never leaves half a map.
  rmSync(OUT, { recursive: true, force: true });
  renameSync(tmp, OUT);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main().catch((e) => {
    rmSync(`${OUT}.new`, { recursive: true, force: true }); // Else the build would publish the half-made map too.
    // A code release must not wait for NOAA: with tiles left from an earlier run, publish those. The page shows their date.
    // The twice-daily run is only there for the new snow, so it fails instead: the site stays as it is and GitHub says so
    // by mail. Otherwise a fault in this script would keep publishing the old snow for ever, unnoticed.
    if (process.env.GITHUB_EVENT_NAME === "schedule" || !existsSync(`${OUT}/meta.json`)) throw e;
    console.warn(`::warning::Keeping the snow map from ${JSON.parse(readFileSync(`${OUT}/meta.json`)).time}: ${e.message}`);
  });
}
