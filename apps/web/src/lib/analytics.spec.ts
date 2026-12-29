import { beforeEach, expect, it, vi } from "vitest";

const native = vi.hoisted(() => vi.fn(() => false));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: native } }));
import { startAnalytics } from "./analytics";

let on: Record<string, (e: unknown) => void>, scripts: unknown[], win: { dataLayer?: ArrayLike<unknown>[] };
beforeEach(() => {
  on = {}; scripts = []; win = {};
  native.mockReturnValue(false);
  vi.stubGlobal("window", win);
  vi.stubGlobal("location", { href: "https://x.test/?name=Bristol&lat=41.67&lon=-72.95", pathname: "/snowmaker.html" });
  vi.stubGlobal("document", {
    referrer: "https://x.test/?name=Bristol&lat=41.67&lon=-72.95",
    addEventListener: (type: string, f: (e: unknown) => void) => { on[type] = f; },
    createElement: () => ({}),
    head: { append: (s: unknown) => scripts.push(s) },
  });
});
const sent = () => (win.dataLayer ?? []).map((a) => Array.from(a));

it("stays off in the iOS app and without an ID", () => {
  startAnalytics("");
  native.mockReturnValue(true);
  startAnalytics("G-TEST");
  expect(scripts).toEqual([]);
  expect(win.dataLayer).toBeUndefined();
});

it("never sends the town or its coordinates", () => {
  startAnalytics("G-TEST");
  expect(scripts).toHaveLength(1);
  const names = sent().map((a) => a[0]);
  expect(names.indexOf("set")).toBeLessThan(names.indexOf("js"));
  expect(sent().find((a) => a[0] === "set")![1]).toMatchObject({ page_location: "https://x.test/", page_referrer: "https://x.test/" });
  expect(JSON.stringify(sent())).not.toMatch(/Bristol|41\.67/);
});

it("keeps campaign tags, so a tagged link shows which post brought someone, but still drops the town", () => {
  vi.stubGlobal("location", { href: "https://x.test/?utm_source=reddit&name=Bristol&lat=41.67&utm_campaign=first%20snow&lon=-72.95#top", pathname: "/" });
  startAnalytics("G-TEST");
  expect(sent().find((a) => a[0] === "set")![1]).toMatchObject({ page_location: "https://x.test/?utm_source=reddit&utm_campaign=first%20snow" });
  expect(JSON.stringify(sent())).not.toMatch(/Bristol|41\.67/);
});

it("counts each control once, by name, and only on the pages it covers", () => {
  startAnalytics("G-TEST");
  const button = (text: string, page: object | null) => {
    const el = { getAttribute: () => null, textContent: text, closest: (s: string) => (s === "button" ? el : page) };
    return { type: "click", target: el };
  };
  const gun = { matches: () => true };
  on.click(button("Water on", gun));
  on.click(button("Water off", gun));
  on.click(button("Bristol", null));
  expect(sent().filter((a) => a[0] === "event")).toEqual([["event", "model_control", { control: "Water" }]]);
});

it("doesn't say which box was ticked", () => {
  startAnalytics("G-TEST");
  const box = { type: "checkbox", getAttribute: () => "I have the check valve", closest: (s: string) => (s === "input" ? box : { matches: () => true }) };
  on.change({ type: "change", target: box });
  expect(sent().at(-1)).toEqual(["event", "model_control", { control: "Checklist" }]);
});
