import { expect, it } from "vitest";
import { between, rules } from "./sharpen";

/** Ten squares by ten: a slope that climbs 100 m a square to the east, with 100 mm more snow on each. */
const N = 10, land = Array.from({ length: N * N }, (_, i) => 1000 + (i % N) * 100);
const snow = land.map((m) => m - 1000);

it("keeps NOAA's own number in the middle of a square", () => {
  const r = rules(snow, land, N);
  for (const [c, row] of [[2, 3], [5, 5], [8, 1]]) expect(between(r, c, row, land[row * N + c])).toBe(c * 100);
});

it("gives a ridge more snow than the valley beside it, but only half as much as the slope suggests", () => {
  const r = rules(snow, land, N), at = (height: number) => between(r, 5, 5, height);
  expect(at(1700)).toBeGreaterThan(at(1500));
  expect(at(1700) - at(1500)).toBeGreaterThan(80);
  expect(at(1700) - at(1500)).toBeLessThan(95);
});

it("only smooths flat land, and where the height isn't known", () => {
  // A metre a square to the east, with the same snow: taken at its word, four metres up would be 200 mm more.
  const bumpy = land.map((_, i) => 200 + (i % N)), r = rules(snow, bumpy, N);
  expect(Math.abs(between(r, 5, 5, 204) - between(r, 5, 5, 200))).toBeLessThan(20);
  expect(between(rules(snow, land, N), 5.5, 5, undefined)).toBe(550);
});

it("puts the snow line halfway between a white square and a bare one, whatever the height", () => {
  const half = snow.map((_, i) => (i % N < 5 ? 0 : 300)), r = rules(half, land, N);
  expect(between(r, 4.4, 5, 3000)).toBe(0);
  expect(between(r, 4.6, 5, 0)).toBeGreaterThan(0);
});

it("reaches across a lake's edge, and leaves the open sea empty", () => {
  const shore = snow.map((v, i) => (i % N < 5 ? NaN : v)), r = rules(shore, land, N);
  expect(between(r, 4, 5, 1400)).toBeGreaterThan(0);
  expect(between(r, 1, 5, 1100)).toBe(0);
});
