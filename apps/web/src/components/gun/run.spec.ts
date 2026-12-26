import { expect, it } from "vitest";
import data from "./gun.json";
import { BUILD_CHECKS, RUN_CHECKS, START_STEPS, STOP_STEPS, WASHER_OFF } from "./run";

it("only lights up parts that are on the gun", () => {
  const ids = data.pieces.map((p) => p.id);
  for (const s of [...START_STEPS, ...STOP_STEPS]) if (s.part) expect(ids).toContain(s.part);
});

it("starts the air before the washer, and stops in the safe order", () => {
  const at = (steps: typeof START_STEPS, title: string) => {
    const i = steps.findIndex((s) => s.title === title);
    expect(i, title).toBeGreaterThanOrEqual(0);
    return i;
  };
  expect(at(START_STEPS, "Close the trickle valve")).toBe(0);
  expect(at(START_STEPS, "Turn on the garden hose")).toBeLessThan(at(START_STEPS, "Switch on the washer"));
  expect(at(START_STEPS, "Start the air")).toBeLessThan(at(START_STEPS, "Switch on the washer"));

  expect(at(STOP_STEPS, "Switch off the washer")).toBe(WASHER_OFF);
  const order = ["Switch off the washer", "Wait for zero", "Unsnap the water hose", "Stop the compressor"].map((t) => at(STOP_STEPS, t));
  expect(order).toEqual([...order].sort((a, b) => a - b));
});

it("gives every check its own id, since ticks are saved by id", () => {
  for (const list of [BUILD_CHECKS, RUN_CHECKS]) expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
});

it("asks for a weighted stand and staked hoses before every run", () => {
  const ids = RUN_CHECKS.map((c) => c.id);
  for (const id of ["weight", "stakes", "tight"]) expect(ids).toContain(id);
});
