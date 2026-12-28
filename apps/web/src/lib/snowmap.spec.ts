import { expect, it } from "vitest";
import { png, tilePixels, untar } from "../../scripts/snow-tiles.mjs";
import { amount, cap, decode, LAYERS, lift, NONE, paint, pixelAt, RAMP, readView, writeView } from "./snowmap";

/** A made-up 1/120° grid around Vail, each cell with its own depth, and one lake cell. */
const grid = (() => {
  const cols = 240, rows = 240;
  const cells = Int16Array.from({ length: cols * rows }, (_, i) => i % 20_000);
  cells[100 * cols + 100] = -9999;
  return { cols, rows, none: -9999, west: -107, east: -105, south: 39, north: 41, cells, time: "" };
})();
const read = (lat: number, lon: number, z: number) => {
  const { x, y, i } = pixelAt(lat, lon, z);
  const rgb = tilePixels(grid, z, x, y);
  return decode(Array.from({ length: rgb.length / 3 }, (_, p) => [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2], 255]).flat())[i];
};

it("reads back from a tile the exact cell that was written, at the closest zoom", () => {
  for (const [r, c] of [[0, 0], [17, 203], [120, 120], [239, 239]])
    expect(read(41 - (r + 0.5) / 120, -107 + (c + 0.5) / 120, 7), `row ${r}, column ${c}`).toBe((r * 240 + c) % 20_000);
  expect(read(41 - 100.5 / 120, -107 + 100.5 / 120, 7), "lake").toBe(NONE);
  expect(read(42, -106, 7), "off the grid").toBe(NONE);
});

it("averages cells when zoomed out, without counting the ones that have no value", () => {
  const flat = { ...grid, cells: grid.cells.map((v, i) => (i % 2 ? -9999 : v === -9999 ? v : 500)) };
  const { x, y, i } = pixelAt(40, -106, 4);
  const rgb = tilePixels(flat, 4, x, y);
  expect(rgb[i * 3] * 256 + rgb[i * 3 + 1]).toBe(500);
});

it("unpacks a tar and writes a PNG", () => {
  const head = Buffer.alloc(512);
  head.write("a.txt", 0);
  head.write("00000000003\0", 124);
  expect(untar(Buffer.concat([head, Buffer.from("abc".padEnd(512, "\0")), Buffer.alloc(1024)]))["a.txt"].toString()).toBe("abc");
  expect(png(Buffer.alloc(512 * 512 * 3)).subarray(1, 4).toString()).toBe("PNG");
});

it("only ever gets brighter as snow gets deeper, and hides what the filter leaves out", () => {
  const light = (hex: string) => [1, 3, 5].reduce((sum, at, i) => sum + (parseInt(hex.slice(at, at + 2), 16) / 255) ** 2.2 * [0.2126, 0.7152, 0.0722][i], 0);
  for (let i = 1; i < RAMP.length; i++) expect(light(RAMP[i])).toBeGreaterThan(light(RAMP[i - 1]));
  for (const layer of ["depth", "water"] as const)
    for (const unit of ["F", "C"] as const) {
      expect(LAYERS[layer][unit]).toHaveLength(RAMP.length);
      for (let from = 0; from < RAMP.length; from++) {
        const at = paint(layer, unit, from).slice(3).filter((_, i) => i % 2 === 0) as number[];
        expect(at, `${layer} ${unit} ${from}`).toEqual([...new Set(at)].sort((a, b) => a - b));
        expect(paint(layer, unit, from)[6]).toBe(RAMP[from]);
      }
    }
});

it("words amounts in the visitor's unit", () => {
  expect([0, 1, 86, 686].map((mm) => amount(mm, "F"))).toEqual(["No snow", "under 0.1 in", "3.4 in", "27 in"]);
  expect([1, 99.6, 1250].map((mm) => amount(mm, "C"))).toEqual(["0.1 cm", "10 cm", "125 cm"]);
});

it("carries a view through a link, and ignores a broken one", () => {
  const view = { layer: "water", from: 3, at: [39.5, -106.25, 7.5], tilt: [55, -20], pin: { lat: 39.64, lon: -106.37, name: "Vail & Beaver Creek" } } as const;
  expect(readView(writeView({ ...view, at: [...view.at], tilt: [...view.tilt] }))).toEqual(view);
  expect(writeView({ layer: "depth", from: 0 })).toBe("");
  expect(readView("?layer=lava&over=99&at=1,2&spot=,&name=x")).toEqual({ layer: "depth", from: 0 });
  expect(readView("?at=99,0,3&spot=40,-999&over=1.5&tilt=89,0")).toEqual({ layer: "depth", from: 0 });
});

it("stands the snow up as the map tilts, about as tall on screen at any zoom", () => {
  expect(lift("depth", 5, 0)).toBe(0);
  expect(lift("depth", 5, 20)).toBeLessThan(lift("depth", 5, 45));
  expect(lift("depth", 5, 60)).toBe(lift("depth", 5, 45));
  const onScreen = (z: number) => lift("depth", z, 55) * 2 ** z;
  expect(onScreen(10) / onScreen(4)).toBeLessThan(2);
  // The top of both legends is equally tall.
  expect(lift("water", 5, 55) * LAYERS.water.F[7]).toBeCloseTo(lift("depth", 5, 55) * LAYERS.depth.F[7]);
});

it("keeps the few glaciers with impossible depths from towering over the 3D map", () => {
  const rgba = Uint8ClampedArray.from([127, 255, 0, 255, 3, 232, 0, 255, 0, 0, 1, 255]);
  cap(rgba, 3657.6);
  expect([...decode(rgba)]).toEqual([3658, 1000, NONE]);
});
