// Snowmaking rules and the API's response shapes, shared by the Nest API and the Next.js app.

export const toF = (c: number) => (c * 9) / 5 + 32;
export const toC = (f: number) => ((f - 32) * 5) / 9;

/** Wet bulb at or below this (28°F) means sprayed water freezes before it lands. */
export const SNOW_LINE_C = toC(28);

/** Cold hours a day needs before it counts as a snowmaking day in the yearly history. */
export const MIN_HOURS_PER_DAY = 4;

/** Wet-bulb temperature in °C from air °C and relative humidity % (Stull, 2011). */
export function wetBulbC(tempC: number, rh: number): number {
  return (
    tempC * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(tempC + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * rh ** 1.5 * Math.atan(0.023101 * rh) -
    4.686035
  );
}

export type Quality = 0 | 1 | 2 | 3;

/** Quality bands by wet bulb in °F, coldest first. `hi` is inclusive. */
export const QUALITY = [
  { name: 'Ideal', loF: 5, hiF: 20, about: 'Dry, light powder. Best coverage per gallon.' },
  { name: 'Good', loF: 20, hiF: 24, about: 'Solid, packable snow.' },
  { name: 'Marginal', loF: 24, hiF: 28, about: 'Wet, heavy snow. Runs slow and can ice up.' },
  { name: 'Too warm', loF: 28, hiF: 45, about: 'Droplets land as water.' },
] as const;

/** Classifies on the whole-degree °F value people see, so "28°" is never labelled too warm. */
export function quality(wbC: number): Quality {
  const f = Math.round(toF(wbC));
  return f <= 20 ? 0 : f <= 24 ? 1 : f <= 28 ? 2 : 3;
}

/** At or below the snow line (28°F wet bulb, as displayed). */
export const snowable = (wbC: number) => quality(wbC) < 3;

export interface Place {
  name: string;
  /** State or province and country, for telling same-named towns apart. */
  region: string;
  lat: number;
  lon: number;
}

export interface Hour {
  /** Local wall-clock time at the place, "YYYY-MM-DDTHH:mm", no offset. */
  time: string;
  tempC: number;
  rh: number;
  wbC: number;
  q: Quality;
  windMph: number;
  code: number;
}

export interface SnowWindow {
  /** Index into `hours` of the first cold hour. */
  start: number;
  /** Index just past the last cold hour. */
  end: number;
  hours: number;
  minWbC: number;
  q: Quality;
  /** True if the run continues past the end of the forecast. */
  open: boolean;
}

export type Source = 'live' | 'sample';

export interface Forecast {
  /** Coordinates the forecast is for (rounded; in sample mode, the nearest sample place). */
  lat: number;
  lon: number;
  source: Source;
  timezone: string;
  now: Omit<Hour, 'q'> & { q: Quality };
  /** Hourly from local midnight today, about 7 days. */
  hours: Hour[];
  /** Index of the hour that contains `now`. */
  nowIndex: number;
  /** Snowmaking runs from `nowIndex` on, in time order. */
  windows: SnowWindow[];
}

export interface History {
  source: Source;
  /** Local date of `hours[0]`, "YYYY-MM-DD". */
  start: string;
  /** Hours at or below the snow line, one entry per day. */
  hours: number[];
  minHours: number;
}

/** Runs of consecutive hours at or below the snow line, from `from` onward. */
export function findWindows(hours: Pick<Hour, 'wbC'>[], from = 0): SnowWindow[] {
  const out: SnowWindow[] = [];
  for (let i = Math.max(0, from); i < hours.length; i++) {
    if (!snowable(hours[i].wbC)) continue;
    let j = i;
    let min = Infinity;
    while (j < hours.length && snowable(hours[j].wbC)) min = Math.min(min, hours[j++].wbC);
    out.push({ start: i, end: j, hours: j - i, minWbC: min, q: quality(min), open: j === hours.length });
    i = j;
  }
  return out;
}

/** Cold hours per local day from hourly temperature and humidity; days start at `times[0]`'s date. */
export function coldHoursPerDay(times: string[], tempC: (number | null)[], rh: (number | null)[]): { start: string; hours: number[] } {
  const byDay = new Map<string, number>();
  times.forEach((t, i) => {
    const day = t.slice(0, 10);
    const T = tempC[i];
    const R = rh[i];
    const cold = T != null && R != null && snowable(wetBulbC(T, R)) ? 1 : 0;
    byDay.set(day, (byDay.get(day) ?? 0) + cold);
  });
  return { start: times[0]?.slice(0, 10) ?? '', hours: [...byDay.values()] };
}
