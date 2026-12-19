import { describe, expect, it } from 'vitest';
import { analyseForecast, coldHoursPerDay, daylight, findWindows, quality, snowable, SNOW_LINE_C, toC, toF, wetBulbC, type RawForecast } from './index.js';
import sample from './sample-data.json' with { type: 'json' };

describe('wetBulbC', () => {
  it('matches a psychrometric table (20°C, 50% → 13.8°C) and equals the air temperature at 100%', () => {
    expect(wetBulbC(20, 50)).toBeCloseTo(13.8, 1);
    expect(wetBulbC(-5, 100)).toBeCloseTo(-5, 3);
  });
  it('agrees with Snow at Home’s wet-bulb chart', () => {
    // [air °F, humidity %, wet bulb °F printed on their chart]. Their numbers are whole degrees: allow rounding.
    for (const [t, rh, chart] of [[20, 10, 14], [24, 50, 20], [28, 40, 23], [32, 60, 28], [36, 30, 28], [40, 100, 40]]) {
      expect(Math.abs(toF(wetBulbC(toC(t), rh)) - chart)).toBeLessThan(0.75);
    }
    // The cell the old curve-fit formula got wrong: freezing air at 60% humidity is just too warm for snow.
    expect(snowable(wetBulbC(toC(32), 60))).toBe(false);
  });
  it('makes dry air snowable and humid air not, at the same temperature', () => {
    expect(wetBulbC(toC(30), 40)).toBeLessThan(SNOW_LINE_C);
    expect(wetBulbC(toC(30), 90)).toBeGreaterThan(SNOW_LINE_C);
  });
});

describe('quality', () => {
  it('puts band edges in the colder band', () => {
    expect(quality(toC(20))).toBe(0);
    expect(quality(toC(24))).toBe(1);
    expect(quality(toC(27))).toBe(2);
    expect(quality(toC(27.4))).toBe(2); // shows as 27°
    expect(quality(toC(27.5))).toBe(3); // shows as 28°: no snowmaking on Snow at Home's chart
  });
});

describe('findWindows', () => {
  const h = (f: number) => ({ wbC: toC(f) });
  it('finds runs, their coldest point, and an open-ended last run', () => {
    const w = findWindows([30, 27, 18, 29, 26, 25].map(h));
    expect(w.map(({ start, end, open }) => [start, end, open])).toEqual([
      [1, 3, false],
      [4, 6, true],
    ]);
    expect(w[0].q).toBe(0);
    expect(w[1].hours).toBe(2);
  });
  it('starts at `from`, cutting a run that began earlier', () => {
    expect(findWindows([20, 20, 20, 30].map(h), 1)[0]).toMatchObject({ start: 1, end: 3 });
  });
  it('returns nothing when it never gets cold', () => {
    expect(findWindows([40, 35].map(h))).toEqual([]);
  });
});

describe('coldHoursPerDay', () => {
  it('counts cold hours per date and skips missing readings', () => {
    const r = coldHoursPerDay(
      ['2026-01-01T00:00', '2026-01-01T01:00', '2026-01-02T00:00', '2026-01-02T01:00'],
      [-10, 5, null, -10],
      [50, 50, 50, 50],
    );
    expect(r).toEqual({ start: '2026-01-01', hours: [1, 1] });
  });
});

describe('analyseForecast', () => {
  // Saved Open-Meteo forecast for Minnetonka, MN, taken 17 Dec 2026 at 15:45 local time.
  const m = sample[0];
  const start = Date.parse(m.hourly.start + 'Z');
  const raw: RawForecast = {
    lat: m.place.lat, lon: m.place.lon, timezone: m.timezone, now: m.now,
    hourly: { ...m.hourly, time: m.hourly.tempC.map((_, i) => new Date(start + i * 36e5).toISOString().slice(0, 16)) },
  };

  it('finds the current hour and the snowmaking windows', () => {
    const f = analyseForecast(raw);
    expect(f.hours).toHaveLength(168);
    expect(f.hours[f.nowIndex].time).toBe('2026-12-17T15:00');
    expect(f.now.q).toBe(3); // too warm at the time of the sample
    expect(f.windows[0]).toMatchObject({ start: 20, hours: 29, q: 0, open: false });
    for (const w of f.windows) {
      expect(f.hours.slice(w.start, w.end).every((h) => snowable(h.wbC))).toBe(true);
      if (w.start > f.nowIndex) expect(snowable(f.hours[w.start - 1].wbC)).toBe(false);
      if (!w.open) expect(snowable(f.hours[w.end].wbC)).toBe(false);
    }
  });

  it('puts "now" in the right hour when the forecast starts mid-day', () => {
    const f = analyseForecast({
      lat: 0, lon: 0, timezone: 'UTC',
      now: { time: '2026-01-01T02:30', tempC: -10, rh: 50, code: 0, windMph: 0 },
      hourly: { time: ['2026-01-01T00:00', '2026-01-01T01:00', '2026-01-01T02:00', '2026-01-01T03:00'], tempC: [-10, -10, 5, -10], rh: [50, 50, 50, 50], code: [0, 0, 0, 0], windMph: [0, 0, 0, 0] },
    });
    expect(f.nowIndex).toBe(2);
    expect(f.windows).toEqual([expect.objectContaining({ start: 3, end: 4, open: true })]);
  });

  it('refuses a forecast too short to chart', () => {
    expect(() => analyseForecast({ ...raw, hourly: { time: ['2026-01-01T00:00'], tempC: [0], rh: [0], code: [0], windMph: [0] } })).toThrow();
  });
});

describe('daylight', () => {
  const sun = [{ rise: '2026-12-19T07:45', set: '2026-12-19T16:30' }, { rise: '2026-12-20T07:46', set: '2026-12-20T16:31' }];
  it('is day between sunrise and sunset of the same date', () => {
    expect(daylight(sun, '2026-12-19T07:44')).toBe(false);
    expect(daylight(sun, '2026-12-19T07:45')).toBe(true);
    expect(daylight(sun, '2026-12-20T12:00')).toBe(true);
    expect(daylight(sun, '2026-12-19T16:30')).toBe(false);
  });
  it('is night with no data for the day, or in polar night', () => {
    expect(daylight(sun, '2026-12-25T12:00')).toBe(false);
    expect(daylight(undefined, '2026-12-19T12:00')).toBe(false);
    expect(daylight([{ rise: '2026-12-19T00:00', set: '2026-12-19T00:00' }], '2026-12-19T12:00')).toBe(false);
  });
});
