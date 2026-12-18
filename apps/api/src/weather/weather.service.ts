import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { findWindows, MIN_HOURS_PER_DAY, quality, wetBulbC, type Forecast, type History, type Hour, type Place } from '@snow/shared';
import { WeatherSource } from './sources.js';

const MIN = 60_000;
const MAX_ENTRIES = 2_000;

@Injectable()
export class WeatherService {
  private readonly log = new Logger('Weather');
  // Promises are cached so simultaneous requests for one place share a single upstream call.
  private readonly cache = new Map<string, { until: number; value: Promise<unknown> }>();

  constructor(private readonly source: WeatherSource) {}

  get kind() {
    return this.source.kind;
  }

  private cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
    const value = load().catch((err: unknown) => {
      this.cache.delete(key);
      this.log.error(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      throw new BadGatewayException('The weather service is not answering. Try again in a minute.');
    });
    this.cache.delete(key);
    this.cache.set(key, { until: Date.now() + ttl, value });
    if (this.cache.size > MAX_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    return value;
  }

  forecast(lat: number, lon: number): Promise<Forecast> {
    return this.cached(`f:${lat},${lon}`, 30 * MIN, async () => {
      const r = await this.source.forecast(lat, lon);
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
        source: this.source.kind,
        timezone: r.timezone,
        now: { ...r.now, wbC: nowWb, q: quality(nowWb) },
        hours,
        nowIndex,
        windows: findWindows(hours, nowIndex),
      };
    });
  }

  history(lat: number, lon: number): Promise<History> {
    return this.cached(`h:${lat},${lon}`, 24 * 60 * MIN, async () => ({
      source: this.source.kind,
      ...(await this.source.history(lat, lon)),
      minHours: MIN_HOURS_PER_DAY,
    }));
  }

  search(q: string): Promise<Place[]> {
    return this.cached(`s:${q.toLowerCase()}`, 24 * 60 * MIN, () => this.source.search(q));
  }
}
