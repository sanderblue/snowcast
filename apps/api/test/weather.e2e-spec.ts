import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { setup } from '../src/setup.js';
import { SampleSource, WeatherSource } from '../src/weather/sources.js';

describe('Weather API (sample data)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(WeatherSource)
      .useClass(SampleSource)
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    process.env.TRUST_PROXY = '1'; // as if behind one hosting proxy
    setup(app);
    await app.init();
  });
  afterAll(() => app.close());

  const get = (path: string) => request(app.getHttpServer()).get(`/api${path}`);

  it('reports health and source', () => get('/health').expect(200, { ok: true, source: 'sample' }));

  it('lists featured places', async () => {
    const r = await get('/places/featured').expect(200);
    expect(r.body.map((p: { name: string }) => p.name)).toEqual(['Minnetonka', 'Bristol', 'Denver', 'Burlington']);
  });

  it('searches places', async () => {
    const r = await get('/places?q=denv').expect(200);
    expect(r.body).toEqual([expect.objectContaining({ name: 'Denver', region: 'Colorado, US' })]);
  });

  it('returns a forecast with caching headers', async () => {
    const r = await get('/forecast?lat=39.74&lon=-104.99').expect(200);
    expect(r.headers['cache-control']).toContain('max-age=600');
    expect(r.body).toMatchObject({ source: 'sample', timezone: 'America/Denver' });
    expect(r.body.hours).toHaveLength(168);
  });

  it('returns a year of history', async () => {
    const r = await get('/history?lat=44.91&lon=-93.5').expect(200);
    expect(r.body.hours.filter((h: number) => h >= r.body.minHours)).toHaveLength(99);
  });

  it.each([
    '/forecast',
    '/forecast?lat=91&lon=0',
    '/forecast?lat=0&lon=-181',
    '/forecast?lat=abc&lon=0',
    '/history?lat=&lon=0',
    '/places?q=a',
    `/places?q=${'x'.repeat(81)}`,
    '/forecast?lat=1&lat=2&lon=0',
    '/places?q=ab&q=cd',
  ])('rejects bad input without a cache header: %s', async (path) => {
    const r = await get(path).expect(400);
    expect(r.headers['cache-control']).toBeUndefined();
  });

  it('rate-limits a client that sweeps the API, even with a forged X-Forwarded-For', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 70; i++) {
      // The client forges the first entry each time; the hosting proxy appends the real address last.
      const xff = `10.0.0.${i}, 203.0.113.9`;
      codes.push((await get(`/forecast?lat=${i}&lon=0`).set('X-Forwarded-For', xff)).status);
    }
    expect(codes.slice(0, 40).every((c) => c === 200)).toBe(true);
    expect(codes.at(-1)).toBe(429);
  });

  it('counts a different visitor (as seen by the proxy) separately', () =>
    get('/forecast?lat=1&lon=0').set('X-Forwarded-For', '198.51.100.7').expect(200));
});
