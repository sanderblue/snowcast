import { analyseForecast, coldHoursPerDay, MIN_HOURS_PER_DAY, type Forecast, type History, type Place } from "@snow/shared";

/** Starter places for the location picker. */
export const FEATURED: Place[] = [
  { name: "Minnetonka", region: "Minnesota, US", lat: 44.9133, lon: -93.5033 },
  { name: "Bristol", region: "Connecticut, US", lat: 41.6718, lon: -72.9493 },
  { name: "Denver", region: "Colorado, US", lat: 39.7392, lon: -104.9903 },
  { name: "Burlington", region: "Vermont, US", lat: 44.4759, lon: -73.2121 },
];

/** Calls Open-Meteo's free API straight from the browser (it allows that and needs no key for non-commercial use). */
async function get<T>(host: string, path: string, params: Record<string, string | number>, signal?: AbortSignal): Promise<T> {
  const url = new URL(`https://${host}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  // Phones from before 2024 lack AbortSignal.any (and older ones .timeout): there the request simply has no time limit.
  const timeout: AbortSignal | undefined = AbortSignal.timeout?.(10_000);
  const both = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
  const res = await fetch(url, { signal: both }).catch((e: Error) => {
    if (signal?.aborted) throw e;
    return null;
  });
  if (!res?.ok) throw new Error("The weather service is not answering. Try again in a minute.");
  return (await res.json()) as T;
}

/**
 * Keeps a result in localStorage for `ttl` ms, so repeat visits load instantly and call Open-Meteo less.
 * Only finished results are stored (never errors), and a full or blocked storage just means no cache.
 */
async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  // Bump the version whenever the snowmaking rules change (v2: 27°F snow line; v3: exact wet-bulb calculation),
  // so results analysed under the old rules are not reused.
  const k = `snowcast:cache:v3:${key}`;
  try {
    const hit = JSON.parse(localStorage.getItem(k) ?? "null") as { until: number; value: T } | null;
    if (hit && hit.until > Date.now()) return hit.value;
  } catch {}
  const value = await load();
  try {
    for (const old of Object.keys(localStorage)) {
      if (old.startsWith("snowcast:cache:") && (JSON.parse(localStorage.getItem(old)!) as { until: number }).until <= Date.now()) localStorage.removeItem(old);
    }
    localStorage.setItem(k, JSON.stringify({ until: Date.now() + ttl, value }));
  } catch {}
  return value;
}
const MIN = 60_000;

// About 1 km: enough for a forecast grid point, and nearby places share the browser's cache.
const round = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const at = (p: Place) => `${round(p.lat)},${round(p.lon)}`;
const forecast = (p: Place, signal?: AbortSignal) => cached(`f:${at(p)}`, 30 * MIN, () => loadForecast(p, signal));
const history = (p: Place, signal?: AbortSignal) => cached(`h:${at(p)}`, 24 * 60 * MIN, () => loadHistory(p, signal));
// Searches run as the visitor types, so results are kept in memory for this visit only, not in localStorage.
const searches = new Map<string, Place[]>();
async function search(q: string, signal?: AbortSignal): Promise<Place[]> {
  const k = q.trim().toLowerCase();
  const hit = searches.get(k);
  if (hit) return hit;
  const found = await findTown(k, signal);
  searches.set(k, found);
  return found;
}

const STATES: Record<string, string> = {
  al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut", de: "delaware",
  fl: "florida", ga: "georgia", hi: "hawaii", id: "idaho", il: "illinois", in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky",
  la: "louisiana", me: "maine", md: "maryland", ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi",
  mo: "missouri", mt: "montana", ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico",
  ny: "new york", nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania",
  ri: "rhode island", sc: "south carolina", sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah", vt: "vermont",
  va: "virginia", wa: "washington", wv: "west virginia", wi: "wisconsin", wy: "wyoming",
};
/** Does "Vermont, US" match what was typed after the town: "vt", "verm", "us"? */
function inRegion(region: string, typed: string): boolean {
  const r = region.toLowerCase();
  const t = STATES[typed] ?? typed;
  return r.split(", ").some((part) => part.startsWith(t));
}

/**
 * The geocoder matches town names only, so "burlington, vt" and "burlington v" find nothing. Split off what follows
 * a comma (or, failing that, the last word) and use it to narrow the towns down by state, province or country.
 */
async function findTown(q: string, signal?: AbortSignal): Promise<Place[]> {
  const [name, ...rest] = q.split(",");
  const where = rest.join(" ").trim();
  if (where) return (await loadSearch(name.trim(), 20, signal)).filter((p) => inRegion(p.region, where)).slice(0, 8);
  const found = await loadSearch(name, 8, signal);
  const gap = name.lastIndexOf(" ");
  if (found.length || gap < 3) return found;
  return (await loadSearch(name.slice(0, gap), 20, signal)).filter((p) => inRegion(p.region, name.slice(gap + 1))).slice(0, 8);
}

async function loadForecast(p: Place, signal?: AbortSignal): Promise<Forecast> {
  type R = {
    latitude: number;
    longitude: number;
    timezone: string;
    current: Record<string, number> & { time: string };
    hourly: { time: string[] } & Record<string, (number | null)[]>;
    daily?: { sunrise: string[]; sunset: string[] };
  };
  const vars = "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m";
  const r = await get<R>("api.open-meteo.com", "/v1/forecast", {
    latitude: round(p.lat), longitude: round(p.lon), current: vars, hourly: vars, daily: "sunrise,sunset", forecast_days: 7, timezone: "auto", wind_speed_unit: "mph",
  }, signal);
  const h = r.hourly;
  // Missing values only occur at the far end of a forecast: cut there so every hour is complete.
  let n = h.time.length;
  for (const k of ["temperature_2m", "relative_humidity_2m"]) {
    const i = h[k].findIndex((v) => v == null);
    if (i >= 0) n = Math.min(n, i);
  }
  const nums = (k: string) => h[k].slice(0, n).map((v) => v ?? 0);
  try {
    return analyseForecast({
      lat: r.latitude,
      lon: r.longitude,
      timezone: r.timezone,
      now: {
        time: r.current.time,
        tempC: r.current.temperature_2m,
        rh: r.current.relative_humidity_2m,
        code: r.current.weather_code,
        windMph: r.current.wind_speed_10m,
      },
      hourly: { time: h.time.slice(0, n), tempC: nums("temperature_2m"), rh: nums("relative_humidity_2m"), code: nums("weather_code"), windMph: nums("wind_speed_10m") },
      sun: r.daily?.sunrise.map((rise, i) => ({ rise, set: r.daily!.sunset[i] })),
    });
  } catch {
    throw new Error("The forecast for this place is incomplete. Try again later.");
  }
}

async function loadHistory(p: Place, signal?: AbortSignal): Promise<History> {
  const day = 864e5;
  // The archive trails real time by about 5 days.
  const r = await get<{ hourly: { time: string[]; temperature_2m: (number | null)[]; relative_humidity_2m: (number | null)[] } }>(
    "archive-api.open-meteo.com", "/v1/archive", {
      latitude: round(p.lat), longitude: round(p.lon), timezone: "auto", hourly: "temperature_2m,relative_humidity_2m",
      start_date: isoDate(new Date(Date.now() - 365 * day)), end_date: isoDate(new Date(Date.now() - 6 * day)),
    }, signal);
  return { ...coldHoursPerDay(r.hourly.time, r.hourly.temperature_2m, r.hourly.relative_humidity_2m), minHours: MIN_HOURS_PER_DAY };
}

async function loadSearch(q: string, count: number, signal?: AbortSignal): Promise<Place[]> {
  const r = await get<{ results?: { name: string; latitude: number; longitude: number; admin1?: string; country_code?: string }[] }>(
    "geocoding-api.open-meteo.com", "/v1/search", { name: q.slice(0, 80), count, language: "en", format: "json" }, signal);
  return (r.results ?? []).map((g) => ({
    name: g.name,
    region: [g.admin1, g.country_code].filter(Boolean).join(", "),
    lat: g.latitude,
    lon: g.longitude,
  }));
}

/**
 * Town name for the visitor's own location. Open-Meteo can't look one up, so this asks BigDataCloud's free
 * client-side service, sending the same rounded (about 1 km) coordinates and nothing else.
 */
const nameOf = (p: Place, signal?: AbortSignal) =>
  cached(`n:${at(p)}`, 30 * 24 * 60 * MIN, async () => {
    const r = await get<{ city?: string; locality?: string; principalSubdivision?: string; countryCode?: string }>(
      "api-bdc.io", "/data/reverse-geocode-client", { latitude: round(p.lat), longitude: round(p.lon), localityLanguage: "en" }, signal);
    return { name: (r.city || r.locality || "").slice(0, 80), region: [r.principalSubdivision, r.countryCode].filter(Boolean).join(", ").slice(0, 80) };
  });

export const api = { forecast, history, search, nameOf };
