import { expect, it } from "vitest";
import data from "./gun.json";
import { before, BUILD_CHECKS, expired, FIXES, FRESH, HELP_STEPS, isPlace, NOAIR_STEPS, RUN_CHECKS, START_STEPS, STEPS, STOP_STEPS } from "./run";

it("only lights up parts that are on the gun", () => {
  const ids = data.pieces.map((p) => p.id);
  for (const s of Object.values(STEPS).flat()) if (s.part) expect(ids).toContain(s.part);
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

it("keeps people away from a gun in trouble until the washer is off and the gauge reads zero", () => {
  for (const steps of [HELP_STEPS, NOAIR_STEPS]) {
    expect(steps[0].title).toBe("Switch off the washer");
    const zero = steps.findIndex((s) => s.title === "Keep clear until zero");
    expect(zero).toBeGreaterThan(0);
    // Lighting up the gauge is fine. Any other part means touching the gun.
    for (const s of steps.slice(0, zero)) expect(s.part, s.title).toBeNull();
    expect(steps.findIndex((s) => s.title === "Unsnap the water hose")).toBeGreaterThan(zero);
  }
  for (const f of FIXES) if (/washer off/.test(f.fix)) expect(f.then, f.sign).toBeDefined();
  for (const sign of ["The gauge is above 1,500", "The gauge keeps climbing"]) expect(FIXES.find((f) => f.sign === sign)?.then).toBe("help");
});

it("never asks for air once the compressor has stopped", () => {
  expect(FIXES.find((f) => f.sign === "The compressor stopped")?.then).toBe("noair");
  expect(NOAIR_STEPS.map((s) => s.title)).not.toContain("Blow it dry");
  for (const s of NOAIR_STEPS) expect(s.text).not.toMatch(/leave the air on/i);
});

it("goes back from the emergency steps to where they were opened", () => {
  const from = { phase: "start", n: 1 } as const;
  const help = { ...FRESH, phase: "help", n: 1, from } as const;
  const first = { ...help, ...before(help) };
  expect(first).toMatchObject({ phase: "help", n: 0, from });
  expect(before(first)).toEqual({ ...from, from: null });
  expect(before({ ...FRESH, phase: "start", n: 0 })).toMatchObject({ phase: "check" });
  expect(before({ ...FRESH, phase: "stop", n: 0 })).toMatchObject({ phase: "on" });
});

it("drops old ticks and old runs", () => {
  const h = 3600_000, run = (phase: "check" | "on") => ({ ...FRESH, phase, at: 1000 });
  expect(expired(run("check"), 1000 + 5 * h)).toBe(false);
  expect(expired(run("check"), 1000 + 6 * h)).toBe(true);
  expect(expired(run("on"), 1000 + 17 * h)).toBe(false);
  expect(expired(run("on"), 1000 + 18 * h)).toBe(true);
});

it("keeps a shutdown until the water is unhooked, however long the gun takes to thaw", () => {
  const week = 7 * 24 * 3600_000;
  for (const phase of ["stop", "help", "noair"] as const) {
    const unsnap = STEPS[phase].findIndex((s) => s.title === "Unsnap the water hose");
    expect(unsnap).toBeGreaterThan(0);
    for (let n = 0; n < STEPS[phase].length; n++) expect(expired({ ...FRESH, phase, n, at: 1000 }, 1000 + week), `${phase} ${n}`).toBe(n > unsnap);
  }
});

it("keeps the air on until the water pressure is gone", () => {
  const titles = NOAIR_STEPS.map((s) => s.title);
  expect(titles.indexOf("Shut off the air")).toBeGreaterThan(titles.indexOf("Keep clear until zero"));
  expect(titles.indexOf("Shut off the air")).toBeLessThan(titles.indexOf("Unhook the air hose"));
});

it("never takes a zero on the gauge alone as safe", () => {
  for (const s of Object.values(STEPS).flat()) if (/until zero|for zero/.test(s.title)) expect(s.text).toMatch(/see the needle fall to zero/);
});

it("reads saved runs, old and new, and refuses broken ones", () => {
  expect(isPlace({ phase: "stop", n: 6, ticks: [], at: 1 })).toBe(true);
  expect(isPlace({ phase: "help", n: 0, ticks: ["cold"], at: 1, from: { phase: "on", n: 0 } })).toBe(true);
  for (const bad of [null, {}, { phase: "help", n: 99, ticks: [], at: 1 }, { phase: "on", n: 0, ticks: [], at: 1, from: { phase: "nope", n: 0 } }]) expect(isPlace(bad)).toBe(false);
});
