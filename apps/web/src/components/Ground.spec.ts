import { expect, it, vi } from "vitest";
import { toMap } from "./Ground";

const stored = new Map<string, string>();
vi.stubGlobal("sessionStorage", { setItem: (k: string, v: string) => stored.set(k, v) });
const town = { name: "Burlington", region: "Vermont, US", lat: 44.48, lon: -73.21 };

it("puts a town you picked in the map's address", () => {
  const link = toMap(town);
  link.onClick();
  expect(link.href).toMatch(/spot=44\.48%2C-73\.21&name=Burlington$/);
  expect(stored.size).toBe(0);
});

it("never puts your own location there: it goes through the tab's storage", () => {
  const link = toMap({ ...town, here: true });
  expect(link.href).not.toMatch(/[?\d]/);
  link.onClick();
  expect(JSON.parse(stored.get("snowcast:map")!)).toEqual({ query: "?spot=44.48%2C-73.21&name=Burlington", home: { lat: 44.48, lon: -73.21 } });
});
