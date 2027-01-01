import { analyseForecast } from "@snow/shared";
import { expect, it, vi } from "vitest";
import { png, spotsIn, tilePixels, untar } from "../../scripts/snow-tiles.mjs";
import { amount, cap, decode, LAYERS, lift, NEAR, nearHome, NONE, ODD, ownSpot, paint, pinName, pixelAt, RAMP, readView, shareView, snowmaking, unpng, valueAt, writeView, type LayerId, type Meta } from "./snowmap";

/** A made-up 1/120° grid around Vail, each cell with its own depth, and one lake cell. */
const grid = (() => {
  const cols = 240, rows = 240;
  const cells = Int16Array.from({ length: cols * rows }, (_, i) => i % 20_000);
  cells[100 * cols + 100] = -9999;
  return { cols, rows, none: -9999, west: -107, east: -105, south: 39, north: 41, cells, odd: new Uint8Array(cells.length), time: "" };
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

/** The page's own way of reading a point, from tiles the script makes of the made-up grid. */
const meta: Meta = { time: "", bounds: [grid.west, grid.south, grid.east, grid.north], zooms: [0, 7] };
const tap = async (lat: number, lon: number) => {
  vi.stubGlobal("fetch", async (url: string) => new Response(png(tilePixels(grid, ...(url.split("/").map(Number) as [number, number, number])))));
  try {
    return await valueAt((z, x, y) => `${z}/${x}/${y}`, meta, lat, lon);
  } finally {
    vi.unstubAllGlobals();
  }
};

it("reads a point anywhere in one of NOAA's squares as that square, not the one next door", async () => {
  // The closest tiles' pixels are smaller than a square, and each holds the square under its own middle.
  for (const [r, c] of [[0, 0], [17, 203], [120, 120], [239, 239]])
    for (const [down, across] of [[0.02, 0.02], [0.5, 0.97], [0.98, 0.03], [0.97, 0.97], [0.03, 0.5]])
      expect(await tap(41 - (r + down) / 120, -107 + (c + across) / 120), `row ${r}, column ${c}, ${down} down and ${across} across`).toBe((r * 240 + c) % 20_000);
  expect(await tap(41 - 100.9 / 120, -107 + 100.1 / 120), "lake").toBeNull();
});

it("lists a famous place with the depth a tap there reads", async () => {
  // Berthoud Pass, the only one on the made-up grid with a value. It is near the corner of its square.
  const [lat, lon] = [39.798, -105.777], { x, y } = pixelAt(lat, lon, 7);
  const mm = grid.cells[Math.floor((41 - lat) * 120) * 240 + Math.floor((lon + 107) * 120)];
  expect(spotsIn(grid, tilePixels(grid, 7, x, y), 7, x, y)).toEqual([{ name: "Berthoud Pass", lat, lon, mm }]);
  expect(await tap(lat, lon)).toBe(mm);
});

it("leaves out a value below zero instead of failing, and a square whose depth is wrong but has no water", () => {
  const cells = grid.cells.slice(), odd = new Uint8Array(cells.length), at = 50 * 240 + 50;
  cells[at] = -1;
  cells[at + 1] = -9999;
  odd[at + 1] = 1;
  for (const c of [50, 51]) {
    const { x, y, i } = pixelAt(41 - 50.5 / 120, -107 + (c + 0.5) / 120, 7), rgb = tilePixels({ ...grid, cells, odd }, 7, x, y);
    expect([...rgb.subarray(i * 3, i * 3 + 3)], `column ${c}`).toEqual([0, 0, 1]);
  }
});

it("tells a canvas that gives back what was drawn from one that alters it, even when the first tile is one the 3D shape caps", async () => {
  // Every square is over the legend's top, so the 3D shape changes each pixel it was handed.
  const { x, y } = pixelAt(40, -106, 7), file = png(tilePixels({ ...grid, cells: grid.cells.map(() => 9000) }, 7, x, y));
  for (const alters of [false, true]) {
    vi.resetModules();
    const fresh = await import("./snowmap");
    let on = new Uint8ClampedArray();
    vi.stubGlobal("fetch", async () => new Response(file));
    vi.stubGlobal("ImageData", class { constructor(public data: Uint8ClampedArray) {} });
    vi.stubGlobal("createImageBitmap", async (from: Blob | { data: Uint8ClampedArray }) => ({ data: from instanceof Blob ? await fresh.unpng(await from.arrayBuffer()) : from.data, close() {} }));
    // Brave's canvas flips a bit here and there.
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ clearRect() {}, drawImage(image: { data: Uint8ClampedArray }) { on = image.data.slice(); if (alters) on[5] ^= 1; }, getImageData: () => ({ data: on }) }) }) });
    await fresh.shapeTile("tile", "depth", new AbortController().signal);
    expect(await fresh.canvasIsExact(), alters ? "altered" : "exact").toBe(!alters);
    vi.unstubAllGlobals();
  }
});

it("averages cells when zoomed out, without counting the ones that have no value", () => {
  const flat = { ...grid, cells: grid.cells.map((v, i) => (i % 2 ? -9999 : v === -9999 ? v : 500)) };
  const { x, y, i } = pixelAt(40, -106, 4);
  const rgb = tilePixels(flat, 4, x, y);
  expect(rgb[i * 3] * 256 + rgb[i * 3 + 1]).toBe(500);
});

it("reads a tile back byte for byte, without a canvas, and turns down any other image", async () => {
  const { x, y } = pixelAt(39.6, -106.35, 7), px = tilePixels(grid, 7, x, y), file = png(px);
  const rgba = await unpng(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer);
  expect(Buffer.from(rgba.filter((_, i) => i % 4 < 3)).equals(px)).toBe(true);
  expect(rgba.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
  const gray = Buffer.from(file);
  gray[25] = 0; // An image of another kind, which the canvas reads instead.
  await expect(unpng(gray.buffer.slice(gray.byteOffset, gray.byteOffset + gray.length) as ArrayBuffer)).rejects.toThrow("Not one of our tiles");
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

it("leaves every trace of the visitor's own location out of a shared link", () => {
  const home = { lat: 44.48, lon: -73.21 }, far = { lat: 39.7, lon: -105 };
  expect(nearHome(home, { lat: 44.9, lon: -73.6 })).toBe(true);
  expect(nearHome(home, far)).toBe(false);
  // The forecast page names the visitor's own place by its town, so a name alone doesn't make a spot shareable.
  expect(ownSpot(home, { ...home, name: "Burlington" }), "home itself").toBe(true);
  expect(ownSpot(home, { lat: 44.9, lon: -73.6, name: "" }), "a spot picked near home").toBe(true);
  expect(ownSpot(home, { lat: 44.53, lon: -72.78, name: "Stowe" }), "a town chosen by name").toBe(false);
  expect(ownSpot(home, { ...far, name: "" }), "a spot picked far away").toBe(false);

  const link = "?layer=water&over=3&at=44.480,-73.210,9.0&tilt=60,-15&spot=44.4800,-73.2100&name=Burlington", view = readView(link);
  const mine = { ...view, pin: { ...view.pin!, own: true } };
  expect(shareView(view, null), "nobody's home").toBe(writeView(view));
  expect(shareView(mine, home)).toBe("?layer=water&over=3&tilt=60,-15");
  // Such a link opens on the whole country, which is squeezed against the horizon if it leans as far as a close-up does.
  expect(readView(shareView(mine, home))).toEqual({ layer: "water", from: 3, tilt: [40, 0] });
  expect(readView(shareView(view, null)).tilt).toEqual([60, -15]);
  // A flight away from home that was cut short: the place it was headed for is said, where the map still is isn't.
  const stowe = { lat: 44.53, lon: -72.78, name: "Stowe" };
  expect(shareView({ ...view, at: [44.5, -73.1, 8.3], pin: stowe }, home)).toBe("?layer=water&over=3&tilt=60,-15&spot=44.5300,-72.7800&name=Stowe");
  // Far from home again, everything is shared, except a spot picked back near home.
  expect(shareView({ ...view, at: [39.7, -105, 9], pin: { ...far, name: "" } }, home)).toBe("?layer=water&over=3&at=39.700,-105.000,9.0&tilt=60,-15&spot=39.7000,-105.0000");
  expect(shareView({ ...view, at: [39.7, -105, 4], pin: { lat: 44.9, lon: -73.6, name: "", own: true } }, home)).toBe("?layer=water&over=3&at=39.700,-105.000,4.0&tilt=60,-15");
});

it("stands the snow up as the map tilts, about as tall on screen at any zoom", () => {
  const tall = (layer: LayerId, zoom: number, pitch: number) => lift(layer, zoom, pitch).times;
  expect(tall("depth", 5, 0)).toBe(0);
  expect(tall("depth", 5, 20)).toBeLessThan(tall("depth", 5, 45));
  expect(tall("depth", 5, 60)).toBe(tall("depth", 5, 45));
  const onScreen = (z: number) => tall("depth", z, 55) * 2 ** z;
  expect(onScreen(7) / onScreen(2)).toBeLessThan(2);
  // The top of both legends is equally tall.
  expect(tall("water", 5, 55) * LAYERS.water.F[7]).toBeCloseTo(tall("depth", 5, 55) * LAYERS.depth.F[7]);
});

it("changes from snow to real mountains while both lie flat", () => {
  expect(lift("depth", NEAR - 0.01, 55)).toMatchObject({ land: false });
  expect(lift("depth", NEAR, 55)).toEqual({ land: true, times: 0 });
  // At most a hundredth of the snow's full height is left when it goes.
  expect(lift("depth", NEAR - 0.01, 55).times).toBeLessThan(lift("depth", NEAR - 1, 55).times / 50);
  expect(lift("depth", 12, 55).times).toBeCloseTo(1.3);
});

it("keeps the few glaciers with impossible depths from towering over the 3D map", () => {
  const rgba = Uint8ClampedArray.from([127, 255, 0, 255, 3, 232, 0, 255, 0, 0, 1, 255]);
  cap(rgba, 3657.6);
  expect([...decode(rgba)]).toEqual([3658, 1000, NONE]);
});

it("flags a depth that can't be right, and leaves it out of the averages", () => {
  const odd = new Uint8Array(grid.cells.length);
  const at = 60 * 240 + 60;
  odd[at] = 1;
  const cells = grid.cells.map((_, i) => (i === at ? 32_767 : 500));
  const seen = (z: number) => {
    const { x, y, i } = pixelAt(41 - 60.5 / 120, -107 + 60.5 / 120, z);
    const rgb = tilePixels({ ...grid, cells, odd }, z, x, y);
    return decode([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], 255])[0];
  };
  expect(seen(7)).toBe(ODD);
  expect(seen(4)).toBe(500);
  expect(amount(ODD, "F")).toBe("Not reliable");
});

it("says in one line whether a spot can make snow", () => {
  /** Noon on a Friday, then one hour per letter: c is cold enough, w is too warm. */
  const say = (now: "c" | "w", hours: string) => {
    const temp = (k: string) => (k === "c" ? -12 : 10);
    const time = [...hours].map((_, i) => new Date(Date.UTC(2027, 0, 1, 12 + i)).toISOString().slice(0, 16));
    const flat = time.map(() => 50);
    return snowmaking(analyseForecast({
      lat: 0, lon: 0, timezone: "UTC", now: { time: "2027-01-01T12:15", tempC: temp(now), rh: 50, code: 0, windMph: 0 },
      hourly: { time, tempC: [...hours].map(temp), rh: flat, code: flat, windMph: flat },
    }));
  };
  expect(say("c", "cccw")).toBe("Ideal for making snow now, until today at 3 PM");
  expect(say("c", "cccc")).toBe("Ideal for making snow now, and cold enough all week");
  expect(say("c", "wwcc")).toBe("Ideal for making snow now, but warming up");
  expect(say("w", "wwwwwwc")).toBe("Too warm to make snow until tonight around 6 PM");
  expect(say("w", "ccw")).toBe("Just too warm to make snow right now");
  expect(say("w", "www")).toBe("Too warm to make snow all week");
});

it("names a spot that isn't a town by its position", () => {
  expect(pinName({ lat: 39.6403, lon: -106.3742, name: "" })).toBe("39.64°N 106.37°W");
  expect(pinName({ lat: 39.6403, lon: -106.3742, name: "Vail" })).toBe("Vail");
});
