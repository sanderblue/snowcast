import { BadGatewayException } from '@nestjs/common';
import { snowable } from '@snow/shared';
import { SampleSource, WeatherSource, type RawForecast } from './sources.js';
import { WeatherService } from './weather.service.js';

describe('WeatherService', () => {
  it('turns sample data into a forecast with the current hour and snowmaking windows', async () => {
    const f = await new WeatherService(new SampleSource()).forecast(44.91, -93.5); // Minnetonka sample
    expect(f.source).toBe('sample');
    expect(f.hours).toHaveLength(168);
    expect(f.hours[f.nowIndex].time).toBe('2026-12-17T15:00'); // sample "now" is 15:45
    expect(f.now.q).toBe(3); // too warm at the time of the sample
    expect(f.windows[0]).toMatchObject({ start: 17, hours: 34, q: 0, open: false });
    for (const w of f.windows) {
      expect(f.hours.slice(w.start, w.end).every((h) => snowable(h.wbC))).toBe(true);
      if (w.start > f.nowIndex) expect(snowable(f.hours[w.start - 1].wbC)).toBe(false);
      if (!w.open) expect(snowable(f.hours[w.end].wbC)).toBe(false);
    }
  });

  it('calls the source once for simultaneous requests, then serves from cache', async () => {
    const src = new SampleSource();
    const spy = vi.spyOn(src, 'forecast');
    const svc = new WeatherService(src);
    await Promise.all([svc.forecast(1, 1), svc.forecast(1, 1)]);
    await svc.forecast(1, 1);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('reports upstream failure as 502 and retries on the next request', async () => {
    const src = new SampleSource();
    const spy = vi.spyOn(src, 'forecast').mockRejectedValueOnce(new Error('down'));
    const svc = new WeatherService(src as WeatherSource);
    await expect(svc.forecast(1, 1)).rejects.toBeInstanceOf(BadGatewayException);
    await expect(svc.forecast(1, 1)).resolves.toMatchObject({ source: 'sample' });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('refuses a forecast too short to chart, as a 502', async () => {
    const src = new SampleSource();
    const raw = await src.forecast(0, 0);
    vi.spyOn(src, 'forecast').mockResolvedValue({ ...raw, hourly: { time: [], tempC: [], rh: [], code: [], windMph: [] } });
    await expect(new WeatherService(src).forecast(0, 0)).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('puts "now" in the right hour when the forecast starts mid-day', async () => {
    const src = new SampleSource();
    const raw: RawForecast = {
      lat: 0, lon: 0, timezone: 'UTC',
      now: { time: '2026-01-01T02:30', tempC: -10, rh: 50, code: 0, windMph: 0 },
      hourly: { time: ['2026-01-01T00:00', '2026-01-01T01:00', '2026-01-01T02:00', '2026-01-01T03:00'], tempC: [-10, -10, 5, -10], rh: [50, 50, 50, 50], code: [0, 0, 0, 0], windMph: [0, 0, 0, 0] },
    };
    vi.spyOn(src, 'forecast').mockResolvedValue(raw);
    const f = await new WeatherService(src).forecast(0, 0);
    expect(f.nowIndex).toBe(2);
    expect(f.windows).toEqual([expect.objectContaining({ start: 3, end: 4, open: true })]);
  });
});
