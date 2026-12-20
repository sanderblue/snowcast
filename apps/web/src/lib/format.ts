import { toC, toF } from "@snow/shared";

export type Unit = "F" | "C";
export const isUnit = (x: unknown): x is Unit => x === "F" || x === "C";

/** A temperature in °C shown in the chosen unit, e.g. "27°". */
export const deg = (c: number, unit: Unit) => `${Math.round(unit === "F" ? toF(c) : c)}°`;
/** A °C value in the chosen unit, unrounded (for charts and inputs). */
export const inUnit = (c: number, unit: Unit) => (unit === "F" ? toF(c) : c);
export const fromUnit = (v: number, unit: Unit) => (unit === "F" ? toC(v) : v);

/** Parses the API's local wall-clock "YYYY-MM-DDTHH:mm" without any timezone shift. */
export function wall(s: string): Date {
  const [d, t = "00:00"] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  return new Date(y, m - 1, day, h, min);
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const hour = (d: Date) => `${d.getHours() % 12 || 12} ${d.getHours() < 12 ? "AM" : "PM"}`;
export const weekday = (d: Date) => d.toLocaleDateString("en-US", { weekday: "long" });
export const clock = (d: Date) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** "tonight around 6 PM", "tomorrow around 3 AM", "Saturday around 9 PM". */
export function when(d: Date, now: Date): string {
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5,
  );
  const night = d.getHours() >= 17;
  const day = days === 0 ? (night ? "tonight" : "today") : days === 1 ? (night ? "tomorrow night" : "tomorrow") : weekday(d);
  return `${day} around ${hour(d)}`;
}

export const sky = (code: number) =>
  code === 0 ? "Clear" : code <= 2 ? "Partly cloudy" : code === 3 ? "Cloudy" : code <= 48 ? "Fog" : code <= 57 ? "Drizzle"
  : code <= 67 ? "Rain" : code <= 77 ? "Snow" : code <= 82 ? "Showers" : code <= 86 ? "Snow showers" : "Storms";
