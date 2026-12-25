import { beforeEach, expect, it, vi } from "vitest";

const ask = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true }, registerPlugin: () => ({ askForRating: ask }) }));
import { rateAfterGoodDays } from "./rating";

let doc: EventTarget;
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.stubGlobal("document", (doc = new EventTarget()));
  vi.useFakeTimers();
  ask.mockClear();
});
const visit = (day: number, ms = 60_000) => {
  vi.setSystemTime(new Date(2026, 11, day, 9));
  const stop = rateAfterGoodDays();
  vi.advanceTimersByTime(ms);
  stop();
};

it("asks on the third different good day, then never again", () => {
  [1, 1, 1, 2, 2].forEach((d) => visit(d));
  expect(ask).not.toHaveBeenCalled();
  visit(5);
  expect(ask).toHaveBeenCalledTimes(1);
  [5, 6, 7, 20].forEach((d) => visit(d));
  expect(ask).toHaveBeenCalledTimes(1);
});

it("leaves a quick look alone, and stops waiting when the app is left", () => {
  [1, 2].forEach((d) => visit(d));
  visit(3, 19_000);
  vi.advanceTimersByTime(60_000);
  rateAfterGoodDays();
  doc.dispatchEvent(new Event("visibilitychange"));
  vi.advanceTimersByTime(60_000);
  expect(ask).not.toHaveBeenCalled();
});
