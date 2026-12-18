# Snowcast

A snowmaking forecast for backyard snow guns. Pick a town and it answers: **can I make snow right now, and when is the next cold window?**

- **Right now:** a yes/no verdict, the current wet-bulb temperature on a quality gauge (Ideal / Good / Marginal / Too warm), and an illustrated snow gun that sprays harder as it gets colder.
- **Next 7 days:** an hourly wet-bulb chart against the 28°F snowmaking line, with every snowmaking window listed on the same timeline.
- **Your own thermometer:** enter a yard reading of temperature and humidity and get the wet bulb and a quality rating.
- **Last 12 months:** a day-by-day calendar of snowmaking weather.
- Town search, °F/°C, and shareable links (`?name=…&lat=…&lon=…`). Remembers your place and unit.

## Run it

Needs Node 22+ and pnpm.

```bash
pnpm install
```

```bash
pnpm dev
```

Then open http://localhost:3000. This starts three things in parallel: the shared package in watch mode, the Nest API on port 3001, and the Next.js app on port 3000.

It uses live Open-Meteo data out of the box, with no key needed for development. To work offline or demo with fixed data:

```bash
WEATHER_SOURCE=sample pnpm dev
```

Other commands, run from the root: `pnpm test` (shared, API unit and API end-to-end tests), `pnpm lint`, `pnpm build`.

To run the production build locally (after `pnpm build`): `node apps/api/dist/main.js`, then open http://localhost:3001.

## How it's built

```
packages/shared   Snowmaking rules + API types, used by both apps
apps/api          Nest.js API: talks to Open-Meteo, caches, analyses
apps/web          Next.js app: the UI (a static export, served by the API in production)
prototype/        The original single-file design prototype
```

**packages/shared** holds the rules in one place: the wet-bulb formula (Stull, 2011), the quality bands, the 28°F snow line, the 4-hour minimum for a snowmaking day, and the code that finds snowmaking windows. The API uses them to analyse forecasts; the web app uses them for the calculator and labels.

**apps/api** (Nest 12, ESM, Vitest)

| Endpoint | Returns | Cached |
|---|---|---|
| `GET /api/forecast?lat&lon` | 7 days hourly with wet bulb and quality, the current hour, and snowmaking windows | 30 min |
| `GET /api/history?lat&lon` | Cold hours per day for the past year | 24 h |
| `GET /api/places?q=` | Town search (up to 6) | 24 h |
| `GET /api/places/featured` | Starter places | — |
| `GET /api/health` | `{ ok, source }` | — |

- Coordinates are rounded to 2 decimals (about 1 km), so nearby users share cache entries. The cache stores the in-flight promise, so simultaneous requests make one upstream call. Failures aren't cached and come back as `502`.
- `WeatherSource` is swappable: `OpenMeteoSource` (live) or `SampleSource` (saved data for four places from Dec 17, 2026). A different provider would be one more class.
- Inputs are validated at the controller: coordinate ranges and search length. Errors are never marked cacheable.
- Rate limit: 60 requests a minute per visitor per endpoint (a page visit uses about 3), so nobody can drain the Open-Meteo quota by sweeping coordinates. Set `TRUST_PROXY` to the number of proxies in front of the app (usually 1 on hosts like Railway, Render or Fly; confirm for yours) so the limiter sees each visitor's real IP. Only the proxy's own entry in `X-Forwarded-For` is trusted, so a visitor can't dodge the limit by forging the header. Limits are in memory, which is fine for one instance.
- In production the API also serves the web app's static files from `apps/web/out`: hashed assets are cached for a year, HTML is revalidated on every visit.

**apps/web** (Next.js 16.5, React 19). The page is a client component that calls `/api/*` on its own origin, so no CORS is needed and the API key never reaches the browser. `next build` produces a static export (`out/`), so production has no Next.js server; in development `next dev` proxies `/api/*` to the Nest dev server. The chart is hand-drawn SVG, so there's no chart library.

## Deploying

The whole app is one Docker image: one service, one port, one URL.

```bash
docker build -t snowcast .
```

```bash
docker run -p 3000:3000 snowcast
```

- **Hosts:** anything that builds from a Dockerfile, such as Railway, Render or Fly.io. Point it at the repo; it listens on `$PORT` (default 3000) and has a health check at `/api/health`.
- **Settings:** start with `TRUST_PROXY=1` on those hosts. If the count is too low, visitors share a rate-limit budget; too high and they can forge their IP, so don't guess upward. Leave it unset if nothing sits in front of the app, or visitors could forge their IP. All settings are in `apps/api/.env.example`.
- **One instance is enough.** The cache and rate limits live in memory, so running several instances would split them.

## Things to know

- **Open-Meteo's free API is for non-commercial use**, which covers a hobby site. The footer credits Open-Meteo, as their licence asks. If the site ever earns money, buy their API plan and set `OPEN_METEO_API_KEY`.
- Quality is judged on the wet bulb rounded to a whole °F, the number people see, so 28.4°F counts as 28° (snowmaking) and 28.5°F as 29° (too warm). The saved sample history was counted with the exact 28.0°F line, so it can differ by a day or two from a live count.
- The quality cutoffs (20 / 24 / 28°F wet bulb) and the 4-hour minimum are our choices, in `packages/shared/src/index.ts`. They haven't been checked against Snow at Home's own wet-bulb chart.
- Wet bulb is calculated, not measured. It's accurate to about 1°F for winter air, and a forecast is for a grid point, not your yard.
- The archive trails real time by about 5 days, so the yearly calendar ends a few days ago.
