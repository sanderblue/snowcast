// Snowgun's alert server: phones register here, and every 15 minutes it checks their wet bulb and sends pushes through Apple.
// Settings come from the environment; see README.md.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { connect, type ClientHttp2Session } from 'node:http2';
import { DatabaseSync } from 'node:sqlite';
import { isToken, message, parse, step, wetBulbNow, type Device, type Weather } from './alerts.ts';

const need = (k: string) => process.env[k] ?? (() => { throw new Error(`${k} is not set`); })();
const KEY = createPrivateKey(readFileSync(need('APNS_KEY_FILE')));
const KEY_ID = need('APNS_KEY_ID');
const TEAM_ID = need('APNS_TEAM_ID');
const PORT = Number(process.env.PORT ?? 8787);
const TOPIC = 'com.sanderblue.snowcast';
const WEATHER = process.env.WEATHER_URL ?? 'https://api.open-meteo.com/v1/forecast';
// APNS_URL points both at a stand-in when testing.
const APPLE = [process.env.APNS_URL ?? 'https://api.push.apple.com', process.env.APNS_URL ?? 'https://api.sandbox.push.apple.com'];
const EVERY = 15 * 60_000;
/** When a check last went through without a problem. /health fails once three in a row have not, for the uptime monitor. */
let lastGood = 0;
// shortcut: 100 phones, in case each has its own place and Open-Meteo counts every place against its free 10,000 calls a day
// (96 checks x 100), and no per-caller limit; get a paid weather plan, and limit callers, if Snowgun gets more popular.
const MAX_PHONES = 100;

const db = new DatabaseSync(process.env.DB_FILE ?? 'alerts.db');
db.exec(`CREATE TABLE IF NOT EXISTS devices (
  token TEXT PRIMARY KEY, sandbox INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
  name TEXT NOT NULL, unit TEXT NOT NULL, line INTEGER NOT NULL, armed INTEGER)`);
// The app registers again on every launch: that must not repeat an alert, so only a new place or temperature starts over.
const upsert = db.prepare(`INSERT INTO devices (token, sandbox, lat, lon, name, unit, line) VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (token) DO UPDATE SET
    armed = CASE WHEN lat = excluded.lat AND lon = excluded.lon AND line = excluded.line THEN armed END,
    sandbox = excluded.sandbox, lat = excluded.lat, lon = excluded.lon, name = excluded.name, unit = excluded.unit, line = excluded.line`);
const remove = db.prepare('DELETE FROM devices WHERE token = ?');
const known = db.prepare('SELECT 1 FROM devices WHERE token = ?');
const count = db.prepare('SELECT count(*) AS n FROM devices');
const all = db.prepare('SELECT * FROM devices');
// The phone may have changed its settings while its push was being sent.
const setArmed = db.prepare('UPDATE devices SET armed = ? WHERE token = ? AND lat = ? AND lon = ? AND line = ?');

/** Apple wants a signed token reused for 20 to 60 minutes. */
let jwt = { value: '', at: 0 };
function bearer(): string {
  if (Date.now() - jwt.at > 40 * 60_000) {
    const part = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
    const at = Date.now();
    const head = `${part({ alg: 'ES256', kid: KEY_ID })}.${part({ iss: TEAM_ID, iat: Math.floor(at / 1000) })}`;
    jwt = { value: `${head}.${sign('sha256', Buffer.from(head), { key: KEY, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`, at };
  }
  return `bearer ${jwt.value}`;
}

function push(session: ClientHttp2Session, token: string, alert: { title: string; body: string }): Promise<{ status: number; reason: string }> {
  return new Promise((ok, no) => {
    const req = session.request({
      ':method': 'POST', ':path': `/3/device/${token}`, authorization: bearer(),
      'apns-topic': TOPIC, 'apns-push-type': 'alert', 'apns-priority': '10',
      // A phone that is off for longer than an hour should not be told "now" about the past.
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
    });
    let status = 0;
    let body = '';
    req.setTimeout(15_000, () => req.destroy(new Error('Apple did not answer')));
    req.setEncoding('utf8');
    req.on('response', (h) => { status = Number(h[':status']); });
    req.on('data', (d) => { body += d; });
    req.on('end', () => ok({ status, reason: /"reason"\s*:\s*"(\w+)"/.exec(body)?.[1] ?? '' }));
    req.on('error', no);
    req.end(JSON.stringify({ aps: { alert, sound: 'default' } }));
  });
}

async function weather(places: Device[]): Promise<Weather[]> {
  const url = new URL(WEATHER);
  url.search = new URLSearchParams({
    latitude: places.map((p) => p.lat).join(), longitude: places.map((p) => p.lon).join(),
    current: 'temperature_2m,relative_humidity_2m', hourly: 'temperature_2m,relative_humidity_2m', forecast_hours: '48', timezone: 'auto',
  }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`weather service answered ${res.status}`);
  // One place comes back as an object, several as a list.
  const list = [await res.json()].flat() as Weather[];
  if (list.length !== places.length) throw new Error(`asked for ${places.length} places, got ${list.length}`);
  return list;
}

async function check() {
  const byPlace = Map.groupBy(all.all() as unknown as Device[], (d) => `${d.lat},${d.lon}`);
  const places = [...byPlace.values()];
  const sessions = new Map<number, ClientHttp2Session>();
  const open = (sandbox: number) => {
    let s = sessions.get(sandbox);
    if (!s || s.closed || s.destroyed) {
      s = connect(APPLE[sandbox]);
      // Each push also fails with this error, and is reported there.
      s.on('error', () => {});
      sessions.set(sandbox, s);
    }
    return s;
  };
  let sent = 0;
  let problems = 0;
  for (let i = 0; i < places.length; i += 50) {
    const batch = places.slice(i, i + 50);
    try {
      const list = await weather(batch.map((ds) => ds[0]));
      for (const [k, w] of list.entries()) {
        const wbC = wetBulbNow(w);
        if (wbC === null) continue;
        for (const d of batch[k]) {
          const next = step(d.armed, wbC, d.line);
          if (next.send) {
            const r = await push(open(d.sandbox), d.token, message(d, wbC, w)).catch((e: Error) => ({ status: 0, reason: e.message }));
            if (r.status === 410 || r.reason === 'BadDeviceToken' || r.reason === 'DeviceTokenNotForTopic') {
              remove.run(d.token);
              continue;
            }
            // Still armed, so the next check tries again.
            if (r.status !== 200) {
              console.error(`push failed: ${r.status} ${r.reason}`);
              problems++;
              continue;
            }
            sent++;
          }
          if (next.armed !== d.armed) setArmed.run(next.armed, d.token, d.lat, d.lon, d.line);
        }
      }
    } catch (e) {
      console.error(`check failed: ${(e as Error).message}`);
      problems++;
    }
  }
  if (!problems) lastGood = Date.now();
  for (const s of sessions.values()) s.close();
  console.log(`checked ${places.length} places, sent ${sent}`);
}

async function read(req: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 2000) return null;
  }
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** PUT /devices/<token> turns alerts on or changes them; DELETE turns them off. */
const server = createServer(async (req, res) => {
  const done = (status: number) => res.writeHead(status).end();
  try {
    if (req.url === '/health') return done(Date.now() - lastGood < 3 * EVERY + 60_000 ? 204 : 503);
    const token = /^\/devices\/([0-9a-f]+)$/.exec(req.url ?? '')?.[1] ?? '';
    if (!isToken(token)) return done(404);
    if (req.method === 'DELETE') {
      remove.run(token);
      return done(204);
    }
    if (req.method !== 'PUT') return done(405);
    const d = parse(token, await read(req));
    if (!d) return done(400);
    if (!known.get(token) && (count.get() as { n: number }).n >= MAX_PHONES) return done(503);
    upsert.run(d.token, d.sandbox, d.lat, d.lon, d.name, d.unit, d.line);
    done(204);
  } catch (e) {
    console.error(`request failed: ${(e as Error).message}`);
    if (!res.headersSent) done(500);
  }
});
// Only this machine, unless HOST says otherwise (compose.yml does): Caddy in front of it adds HTTPS.
server.listen(PORT, process.env.HOST ?? '127.0.0.1', () => console.log(`listening on ${PORT}`));

// The next wait starts when a check ends, so two never overlap.
async function loop() {
  const began = Date.now();
  await check().catch((e: Error) => console.error(`check failed: ${e.message}`));
  setTimeout(loop, Math.max(60_000, EVERY - (Date.now() - began)));
}
void loop();
