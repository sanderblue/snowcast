// When to alert, and what to say. The source is imported by path, not as @snow/shared, so the server runs from a plain
// checkout: no install and no build.
import { toF, wetBulbC } from '../../../packages/shared/src/index.ts';

/** Wet bulbs, in whole °F, that can be chosen: the top of Marginal, Good and Ideal. */
const LINES = [27, 24, 20];
/** Degrees F above the line before the next cold spell counts as a new one, so a wobble around the line stays quiet. */
const WARMED_UP = 2;

export interface Device {
  token: string;
  /** 1 for a build run from Xcode, whose token only works with Apple's sandbox. */
  sandbox: number;
  lat: number;
  lon: number;
  name: string;
  unit: string;
  line: number;
  /** 1 while waiting for a cold spell, 0 once told about this one, null until the first check (which counts as waiting). */
  armed: number | null;
}

/** Whole °F, as people see it and as quality() in the shared rules judges it. */
const shown = (wbC: number) => Math.round(toF(wbC));

/** One check of one phone. Turning alerts on while it is already cold alerts at once, which also shows that they work. */
export function step(armed: number | null, wbC: number, line: number): { armed: number; send: boolean } {
  const f = shown(wbC);
  if (armed !== 0 && f <= line) return { armed: 0, send: true };
  return { armed: armed !== 0 || f >= line + WARMED_UP ? 1 : 0, send: false };
}

export interface Weather {
  current: { time: string; temperature_2m: number | null; relative_humidity_2m: number | null };
  hourly: { time: string[]; temperature_2m: (number | null)[]; relative_humidity_2m: (number | null)[] };
}

/** The current wet bulb in °C, or null if the weather service left a gap. */
export function wetBulbNow({ current: c }: Weather): number | null {
  return c.temperature_2m === null || c.relative_humidity_2m === null ? null : wetBulbC(c.temperature_2m, c.relative_humidity_2m);
}

/** "until 9 AM", "until 9 AM tomorrow" or "until 9 AM Thursday", in the place's own time. */
export function howLong(w: Weather, line: number): string {
  const { time, temperature_2m: t, relative_humidity_2m: rh } = w.hourly;
  const end = time.find((at, i) => at > w.current.time && t[i] !== null && rh[i] !== null && shown(wetBulbC(t[i], rh[i])) > line);
  if (!end) return 'for at least two more days';
  const day = (s: string) => Date.parse(s.slice(0, 10));
  const days = (day(end) - day(w.current.time)) / 864e5;
  const h = Number(end.slice(11, 13));
  const which = days === 0 ? '' : days === 1 ? ' tomorrow' : ` ${new Date(day(end)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}`;
  return `until ${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}${which}`;
}

export function message(d: Device, wbC: number, w: Weather) {
  const degrees = d.unit === 'C' ? Math.round(wbC) : shown(wbC);
  return { title: 'Cold enough to make snow', body: `${d.name}: ${degrees}°${d.unit} wet bulb. Cold enough ${howLong(w, d.line)}.` };
}

export const isToken = (s: string) => /^[0-9a-f]{64,200}$/.test(s);

/** What a phone sent, checked; null if any of it is wrong. Anyone can call the server, so nothing is taken on trust. */
export function parse(token: string, body: unknown): Omit<Device, 'armed'> | null {
  if (typeof body !== 'object' || body === null || !isToken(token)) return null;
  const b = body as Record<string, unknown>;
  const { lat, lon, line, name, unit } = b;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  if (typeof line !== 'number' || !LINES.includes(line) || typeof name !== 'string' || (unit !== 'F' && unit !== 'C')) return null;
  // About 1 km, as the privacy page promises, whatever was sent.
  const round = (x: number) => Math.round(x * 100) / 100;
  return { token, sandbox: b.sandbox === true ? 1 : 0, lat: round(lat), lon: round(lon), name: name.slice(0, 80) || 'Your location', unit, line };
}
