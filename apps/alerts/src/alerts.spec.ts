import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createH2 } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { howLong, parse, step, type Weather } from './alerts.ts';

const C = (f: number) => ((f - 32) * 5) / 9;
const token = 'ab'.repeat(32);
const phone = { lat: 44.9133, lon: -93.5033, name: 'Minnetonka', unit: 'F', line: 27, sandbox: true };

test('one alert per cold spell, and none for a wobble around the line', () => {
  let armed: number | null = null;
  const sent = [30, 27.6, 27.4, 26, 28, 27, 29, 27, 20].map((f) => {
    const r = step(armed, C(f), 27);
    armed = r.armed;
    return r.send;
  });
  // 27.4 shows as 27: cold enough. 28 is a wobble; 29 is a new spell's start.
  expect(sent).toEqual([false, false, true, false, false, false, false, true, false]);
});

test('turning alerts on while it is already cold alerts at the first check', () => {
  expect(step(null, C(20), 27)).toEqual({ armed: 0, send: true });
  expect(step(null, C(28), 27)).toEqual({ armed: 1, send: false });
});

const air = (now: string, hours: [string, number | null][]): Weather => ({
  // Saturated air: the wet bulb is the air temperature.
  current: { time: now, temperature_2m: -5, relative_humidity_2m: 100 },
  hourly: { time: hours.map((h) => h[0]), temperature_2m: hours.map((h) => h[1]), relative_humidity_2m: hours.map(() => 100) },
});

test('says how long the cold lasts, in the place’s own time', () => {
  expect(howLong(air('2026-12-29T02:15', [['2026-12-29T02:00', 1], ['2026-12-29T03:00', null], ['2026-12-29T09:00', 1]]), 27)).toBe('until 9 AM');
  expect(howLong(air('2026-12-31T21:15', [['2027-01-01T00:00', 1]]), 27)).toBe('until 12 AM tomorrow');
  expect(howLong(air('2026-12-29T21:15', [['2026-12-31T13:00', 1]]), 27)).toBe('until 1 PM Thursday');
  expect(howLong(air('2026-12-29T21:15', [['2026-12-31T13:00', -9]]), 27)).toBe('for at least two more days');
});

test('refuses anything that is not a phone', () => {
  expect(parse(token, phone)).toMatchObject({ lat: 44.91, lon: -93.5, sandbox: 1 });
  for (const bad of [null, [], { ...phone, line: 80 }, { ...phone, lat: 91 }, { ...phone, lat: '44' }, { ...phone, unit: 'K' }, { ...phone, name: 3 }]) {
    expect(parse(token, bad)).toBeNull();
  }
  expect(parse('../x', phone)).toBeNull();
});

let stop: (() => void)[] = [];
afterEach(() => {
  stop.forEach((f) => f());
  stop = [];
});

test('a registered phone gets one push when it turns cold, and is forgotten once Apple says it is gone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'alerts-'));
  stop.push(() => rmSync(dir, { recursive: true, force: true }));
  const key = join(dir, 'key.p8');
  execFileSync('openssl', ['genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256', '-out', key]);

  let tempC = 5;
  let skyStatus = 200;
  const sky = createServer((_, res) => res.writeHead(skyStatus).end(JSON.stringify({ ...air('2026-12-29T02:15', [['2026-12-29T09:00', 1]]), current: { time: '2026-12-29T02:15', temperature_2m: tempC, relative_humidity_2m: 100 } })));
  const pushes: { path: string; auth: string; body: string }[] = [];
  let answer = 200;
  const apple = createH2();
  apple.on('stream', (s, h) => {
    let body = '';
    s.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => {
      pushes.push({ path: String(h[':path']), auth: String(h.authorization), body });
      s.respond({ ':status': answer });
      s.end(answer === 200 ? '' : '{"reason":"Unregistered"}');
    });
  });
  const listen = async (s: typeof sky | typeof apple) => {
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    stop.push(() => s.close());
    return (s.address() as AddressInfo).port;
  };
  const env = {
    ...process.env, APNS_KEY_FILE: key, APNS_KEY_ID: 'KEY', APNS_TEAM_ID: 'TEAM', DB_FILE: join(dir, 'a.db'), PORT: '18787',
    WEATHER_URL: `http://127.0.0.1:${await listen(sky)}/`, APNS_URL: `http://127.0.0.1:${await listen(apple)}`,
  };
  // It checks once as it starts, so each run is one check.
  const run = async (ask?: () => Promise<Response>) => {
    const p: ChildProcess = spawn(process.execPath, [join(import.meta.dirname, 'server.ts')], { env });
    stop.push(() => p.kill());
    let log = '';
    await new Promise<void>((ok, no) => {
      const seen = (d: Buffer) => { log += d; if (/checked \d/.test(log) && /listening/.test(log)) ok(); };
      p.stdout!.on('data', seen);
      p.stderr!.on('data', seen);
      p.on('exit', () => no(new Error(log)));
    });
    const status = ask && (await ask()).status;
    p.removeAllListeners('exit');
    await new Promise((ok) => { p.on('exit', ok); p.kill(); });
    return { log, status };
  };
  const health = () => fetch('http://127.0.0.1:18787/health');
  const register = () => fetch(`http://127.0.0.1:18787/devices/${token}`, { method: 'PUT', body: JSON.stringify(phone) });

  expect((await run(register)).status).toBe(204);
  expect((await run(health)).status).toBe(204);
  expect(pushes).toHaveLength(0);
  skyStatus = 500;
  expect((await run(health)).status).toBe(503);
  skyStatus = 200;
  tempC = -5;
  await run(register);
  await run();
  expect(pushes).toHaveLength(1);
  expect(pushes[0].path).toBe(`/3/device/${token}`);
  expect(pushes[0].auth).toMatch(/^bearer [\w-]+\.[\w-]+\.[\w-]{86}$/);
  expect(JSON.parse(pushes[0].body).aps.alert).toEqual({ title: 'Cold enough to make snow', body: 'Minnetonka: 23°F wet bulb. Cold enough until 9 AM.' });

  tempC = 5;
  await run();
  tempC = -5;
  answer = 410;
  await run();
  expect(pushes).toHaveLength(2);
  expect((await run()).log).toContain('checked 0 places');
}, 30_000);
