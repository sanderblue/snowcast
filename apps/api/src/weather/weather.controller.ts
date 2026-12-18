import { BadRequestException, Controller, Get, Query, Res } from '@nestjs/common';
import type { Forecast, History, Place } from '@snow/shared';
import type { Response } from 'express';
import { SampleSource } from './sources.js';
import { WeatherService } from './weather.service.js';

/** Parses and range-checks a coordinate, rounded to ~1 km so nearby requests share the cache. */
function coord(raw: unknown, name: string, limit: number): number {
  const n = Number(raw);
  // A repeated parameter (?lat=1&lat=2) arrives as an array: reject anything that isn't one string.
  if (typeof raw !== 'string' || raw.trim() === '' || !Number.isFinite(n) || Math.abs(n) > limit) {
    throw new BadRequestException(`${name} must be a number between -${limit} and ${limit}`);
  }
  return Math.round(n * 100) / 100;
}

/** Sets a public cache lifetime only once the data exists, so errors are never cached by browsers or CDNs. */
async function cacheable<T>(res: Response, seconds: number, data: Promise<T>): Promise<T> {
  const value = await data;
  res.setHeader('Cache-Control', `public, max-age=${seconds}`);
  return value;
}

@Controller()
export class WeatherController {
  constructor(private readonly weather: WeatherService) {}

  @Get('health')
  health() {
    return { ok: true, source: this.weather.kind };
  }

  /** Starter places for the location picker. */
  @Get('places/featured')
  featured(@Res({ passthrough: true }) res: Response): Promise<Place[]> {
    return cacheable(res, 86400, Promise.resolve(SampleSource.places));
  }

  @Get('places')
  search(@Res({ passthrough: true }) res: Response, @Query('q') q?: unknown): Promise<Place[]> {
    const t = typeof q === 'string' ? q.trim() : '';
    if (t.length < 2 || t.length > 80) throw new BadRequestException('q must be 2 to 80 characters');
    return cacheable(res, 86400, this.weather.search(t));
  }

  @Get('forecast')
  forecast(@Res({ passthrough: true }) res: Response, @Query('lat') lat?: unknown, @Query('lon') lon?: unknown): Promise<Forecast> {
    return cacheable(res, 600, this.weather.forecast(coord(lat, 'lat', 90), coord(lon, 'lon', 180)));
  }

  @Get('history')
  history(@Res({ passthrough: true }) res: Response, @Query('lat') lat?: unknown, @Query('lon') lon?: unknown): Promise<History> {
    return cacheable(res, 21600, this.weather.history(coord(lat, 'lat', 90), coord(lon, 'lon', 180)));
  }
}
