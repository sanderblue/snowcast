// Snowmaking rules, forecast analysis and data shapes for the web app.
// The iOS widget has a Swift copy of the rules (apps/web/ios/App/SnowWidget/Snow.swift): change both together.

export const toF = (c: number) => (c * 9) / 5 + 32;
export const toC = (f: number) => ((f - 32) * 5) / 9;

/**
 * Warmest wet bulb, in °F, that still makes snow with home equipment. From Snow at Home's wet-bulb chart:
 * best at 20 and below, wet snow from 21 to 27, no snowmaking from 28 up.
 */
const SNOW_LINE_F = 27;
export const SNOW_LINE_C = toC(SNOW_LINE_F);

/** Cold hours a day needs before it counts as a snowmaking day in the yearly history. */
export const MIN_HOURS_PER_DAY = 4;

/** Saturation vapour pressure over water in hPa at `t` °C (Magnus form, WMO coefficients). */
const satVp = (t: number) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));

/**
 * Wet-bulb temperature in °C from air °C and relative humidity %: the temperature Tw that balances the
 * psychrometric equation e = es(Tw) - A * P * (T - Tw), found by bisection. This is the calculation printed
 * wet-bulb charts are built from; a curve-fit formula (Stull, 2011) used before read about 0.5°F too cold.
 * shortcut: sea-level pressure for every place, so high towns read up to about 1°F warm; pass real pressure if that matters.
 */
export function wetBulbC(tempC: number, rh: number): number {
  const gamma = 0.000662 * 1013.25;
  const e = (Math.max(0, Math.min(100, rh)) / 100) * satVp(tempC);
  let lo = tempC - 60;
  let hi = tempC;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (satVp(mid) - gamma * (tempC - mid) > e) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export type Quality = 0 | 1 | 2 | 3;

/** Quality bands by wet bulb in °F, coldest first. `hi` is inclusive. */
export const QUALITY = [
  { name: 'Ideal', loF: 5, hiF: 20, about: 'Dry, light powder. Best coverage per gallon.' },
  { name: 'Good', loF: 20, hiF: 24, about: 'Solid, packable snow.' },
  { name: 'Marginal', loF: 24, hiF: SNOW_LINE_F, about: 'Wet, heavy snow. Runs slow and can ice up.' },
  { name: 'Too warm', loF: SNOW_LINE_F, hiF: 45, about: 'Droplets land as water.' },
] as const;

/** Classifies on the whole-degree °F value people see, so "27°" is never labelled too warm. */
export function quality(wbC: number): Quality {
  const f = Math.round(toF(wbC));
  return f <= 20 ? 0 : f <= 24 ? 1 : f <= SNOW_LINE_F ? 2 : 3;
}

/** At or below the snow line (27°F wet bulb, as displayed). */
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

export interface Forecast {
  /** Coordinates of the forecast's grid point. */
  lat: number;
  lon: number;
  timezone: string;
  now: Omit<Hour, 'q'> & { q: Quality };
  /** Hourly from local midnight today, about 7 days. */
  hours: Hour[];
  /** Index of the hour that contains `now`. */
  nowIndex: number;
  /** Snowmaking runs from `nowIndex` on, in time order. */
  windows: SnowWindow[];
  /** Sunrise and sunset per day, local wall-clock times. Missing from forecasts saved before it was added. */
  sun?: Sun[];
}

/** One day's sunrise and sunset at the place, local "YYYY-MM-DDTHH:mm". */
export interface Sun {
  rise: string;
  set: string;
}

/** Whether the sun is up at local wall-clock time `wall` ("YYYY-MM-DDTHH:mm"). No data for that day, or polar night: no. */
export function daylight(sun: Sun[] | undefined, wall: string): boolean {
  const today = sun?.find((d) => d.rise.slice(0, 10) === wall.slice(0, 10));
  return !!today && today.rise <= wall && wall < today.set;
}

export interface History {
  /** Local date of `hours[0]`, "YYYY-MM-DD". */
  start: string;
  /** Hours at or below the snow line, one entry per day. */
  hours: number[];
  minHours: number;
}

/** Weather as Open-Meteo gives it, before snowmaking analysis. */
export interface RawForecast {
  lat: number;
  lon: number;
  timezone: string;
  now: { time: string; tempC: number; rh: number; code: number; windMph: number };
  hourly: { time: string[]; tempC: number[]; rh: number[]; code: number[]; windMph: number[] };
  sun?: Sun[];
}

/** Adds wet bulb and quality to every hour, finds the current hour and the snowmaking windows from it on. */
export function analyseForecast(r: RawForecast): Forecast {
  if (r.hourly.time.length < 2) throw new Error(`forecast has only ${r.hourly.time.length} complete hours`);
  const hours: Hour[] = r.hourly.time.map((time, i) => {
    const wbC = wetBulbC(r.hourly.tempC[i], r.hourly.rh[i]);
    return { time, tempC: r.hourly.tempC[i], rh: r.hourly.rh[i], wbC, q: quality(wbC), windMph: r.hourly.windMph[i], code: r.hourly.code[i] };
  });
  // Hour containing "now": the last hour that starts at or before it (times are same-format local strings).
  const nowIndex = Math.max(0, hours.findLastIndex((h) => h.time <= r.now.time));
  const nowWb = wetBulbC(r.now.tempC, r.now.rh);
  return {
    lat: r.lat,
    lon: r.lon,
    timezone: r.timezone,
    now: { ...r.now, wbC: nowWb, q: quality(nowWb) },
    hours,
    nowIndex,
    windows: findWindows(hours, nowIndex),
    sun: r.sun,
  };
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
