import { Injectable, Logger } from '@nestjs/common';
import { coldHoursPerDay, type Place } from '@snow/shared';
import sample from './sample-data.json' with { type: 'json' };

/** Weather as the upstream gives it, before snowmaking analysis. */
export interface RawForecast {
  lat: number;
  lon: number;
  timezone: string;
  now: { time: string; tempC: number; rh: number; code: number; windMph: number };
  hourly: { time: string[]; tempC: number[]; rh: number[]; code: number[]; windMph: number[] };
}
export interface RawHistory {
  start: string;
  hours: number[];
}

export abstract class WeatherSource {
  abstract readonly kind: 'live' | 'sample';
  abstract forecast(lat: number, lon: number): Promise<RawForecast>;
  abstract history(lat: number, lon: number): Promise<RawHistory>;
  abstract search(q: string): Promise<Place[]>;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Open-Meteo. With OPEN_METEO_API_KEY set it uses the commercial hosts, which the free tier's terms require for business use. */
@Injectable()
export class OpenMeteoSource extends WeatherSource {
  readonly kind = 'live';
  private readonly log = new Logger('OpenMeteo');
  private readonly key = process.env.OPEN_METEO_API_KEY;

  private async get<T>(host: string, path: string, params: Record<string, string | number>): Promise<T> {
    const url = new URL(`https://${this.key ? 'customer-' : ''}${host}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    if (this.key) url.searchParams.set('apikey', this.key);
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      this.log.warn(`${host}${path} answered ${res.status}`);
      throw new Error(`Open-Meteo ${res.status}`);
    }
    return (await res.json()) as T;
  }

  async forecast(lat: number, lon: number): Promise<RawForecast> {
    type R = {
      latitude: number;
      longitude: number;
      timezone: string;
      current: Record<string, number> & { time: string };
      hourly: { time: string[] } & Record<string, (number | null)[]>;
    };
    const vars = 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m';
    const r = await this.get<R>('api.open-meteo.com', '/v1/forecast', {
      latitude: lat, longitude: lon, current: vars, hourly: vars, forecast_days: 7, timezone: 'auto', wind_speed_unit: 'mph',
    });
    const h = r.hourly;
    // Missing values only occur at the far end of a forecast: cut there so every hour is complete.
    let n = h.time.length;
    for (const k of ['temperature_2m', 'relative_humidity_2m']) {
      const i = h[k].findIndex((v) => v == null);
      if (i >= 0) n = Math.min(n, i);
    }
    const nums = (k: string) => h[k].slice(0, n).map((v) => v ?? 0);
    return {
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
      hourly: {
        time: h.time.slice(0, n),
        tempC: nums('temperature_2m'),
        rh: nums('relative_humidity_2m'),
        code: nums('weather_code'),
        windMph: nums('wind_speed_10m'),
      },
    };
  }

  async history(lat: number, lon: number): Promise<RawHistory> {
    const day = 864e5;
    // The archive trails real time by about 5 days.
    const r = await this.get<{ hourly: { time: string[]; temperature_2m: (number | null)[]; relative_humidity_2m: (number | null)[] } }>(
      'archive-api.open-meteo.com', '/v1/archive', {
        latitude: lat, longitude: lon, timezone: 'auto', hourly: 'temperature_2m,relative_humidity_2m',
        start_date: isoDate(new Date(Date.now() - 365 * day)), end_date: isoDate(new Date(Date.now() - 6 * day)),
      });
    return coldHoursPerDay(r.hourly.time, r.hourly.temperature_2m, r.hourly.relative_humidity_2m);
  }

  async search(q: string): Promise<Place[]> {
    const r = await this.get<{ results?: { name: string; latitude: number; longitude: number; admin1?: string; country_code?: string }[] }>(
      'geocoding-api.open-meteo.com', '/v1/search', { name: q, count: 6, language: 'en', format: 'json' });
    return (r.results ?? []).map((g) => ({
      name: g.name,
      region: [g.admin1, g.country_code].filter(Boolean).join(', '),
      lat: g.latitude,
      lon: g.longitude,
    }));
  }
}

/** Saved Open-Meteo data for four places (17 Dec 2026), for demos, tests and working offline. */
@Injectable()
export class SampleSource extends WeatherSource {
  readonly kind = 'sample';
  static readonly places: Place[] = sample.map((s) => s.place);

  private nearest(lat: number, lon: number) {
    const d = (s: (typeof sample)[number]) => (s.place.lat - lat) ** 2 + (s.place.lon - lon) ** 2;
    return sample.reduce((a, b) => (d(b) < d(a) ? b : a));
  }

  forecast(lat: number, lon: number): Promise<RawForecast> {
    const s = this.nearest(lat, lon);
    const start = Date.parse(s.hourly.start + 'Z');
    const time = s.hourly.tempC.map((_, i) => new Date(start + i * 36e5).toISOString().slice(0, 16));
    return Promise.resolve({ lat: s.place.lat, lon: s.place.lon, timezone: s.timezone, now: s.now, hourly: { ...s.hourly, time } });
  }

  history(lat: number, lon: number): Promise<RawHistory> {
    return Promise.resolve(this.nearest(lat, lon).history);
  }

  search(q: string): Promise<Place[]> {
    const t = q.toLowerCase();
    return Promise.resolve(SampleSource.places.filter((p) => `${p.name} ${p.region}`.toLowerCase().includes(t)));
  }
}
