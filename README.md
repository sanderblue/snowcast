# Snowgun

A snowmaking forecast for backyard snow guns. Pick a town and it answers: **can I make snow right now, and when is the next cold window?**

- **Right now:** a yes/no verdict, the current wet-bulb temperature on a quality gauge (Ideal / Good / Marginal / Too warm), and an illustrated snow gun that sprays harder as it gets colder.
- **Next 7 days:** an hourly wet-bulb chart against the 27°F snowmaking line, with every snowmaking window listed on the same timeline.
- **Your own thermometer:** enter a yard reading of temperature and humidity and get the wet bulb and a quality rating.
- **Last 12 months:** a day-by-day calendar of snowmaking weather.
- **Alerts (iPhone app):** a push notification when the wet bulb reaches 27, 24 or 20°F at the place you choose.
- **Where:** your current location if you allow it, shown by its town name. The coordinates are rounded to about 1 km, kept only in your browser (and on the alert server, if you turn alerts on) and never put in the URL; they are sent to Open-Meteo for the weather and to BigDataCloud's free reverse-geocoding service for the town name; otherwise a simple "Where are you making snow?" screen with a search box. A town you search for is remembered and gets a shareable link (`?name=…&lat=…&lon=…`). °F/°C is remembered too.

## Run it

Needs Node 22+ and pnpm.

```bash
pnpm install
```

```bash
pnpm dev
```

The snow map (`/map`) also needs a day of NOAA data, about 20 MB. Run this once, and again whenever you want newer snow:

```bash
node apps/web/scripts/snow-tiles.mjs
```

Unreleased draft pages (named `page.draft.tsx`) show up only in this dev mode, not in the built site.

Then open http://localhost:3000. This builds the shared package in watch mode and starts the Next.js dev server. The page calls Open-Meteo's free API straight from the browser, so the site needs no server and no key. Only the iPhone app's alerts use one: [apps/alerts](apps/alerts/README.md).

Other commands, run from the root: `pnpm test`, `pnpm lint`, `pnpm build` (the static site lands in `apps/web/out`).

## How it's built

```
packages/shared   Snowmaking rules, forecast analysis and types
apps/web          Next.js app: the UI, built as a static site
apps/alerts       The server that sends the iPhone app's cold-enough alerts
prototype/        The original single-file design prototype
```

**packages/shared** holds the rules in one place: the wet-bulb calculation (the psychrometric equation, solved by bisection), the quality bands, the 27°F snow line, the 4-hour minimum for a snowmaking day, finding the current hour and the snowmaking windows, and counting cold hours per day. Its tests use a saved Minnetonka forecast (`sample-data.json`).

**apps/web** (Next.js 16.5, React 19). `src/lib/api.ts` fetches from Open-Meteo (forecast, archive and town search) and runs the shared analysis in the browser. `next build` produces a static export, so it can be hosted anywhere that serves files. The chart is hand-drawn SVG, so there's no chart library.

**The snow map** (`src/components/map`, `src/lib/snowmap.ts`) shows NOAA's daily SNODAS analysis: snow depth and the water in the snow, on a grid of about 1 km, for the lower 48 states. `scripts/snow-tiles.mjs` turns NOAA's file into about 900 small PNG tiles (15 MB) in `public/snow`, which is not in git. Each pixel holds the amount in millimetres, so MapLibre colors it on the graphics card and the page can read the number under the pointer. In 3D the same numbers become the height of the map's surface, exaggerated, until you zoom in past zoom 8.4, where the real mountains take over. The base map comes from OpenFreeMap and the shape of the land from Mapterhorn; both are free and need no key.

Closer in than NOAA's 1 km squares, `src/lib/sharpen.ts` draws the snow finer by following the terrain. That is an estimate, for the picture only: the numbers the page shows are always NOAA's. Set `STRENGTH` there to 0 for plain smoothing.

The map isn't in the bottom menu. It opens full screen from the forecast page: the "On the ground" number, the picture under the week, or the footer.

Where the map was is kept in the tab's storage, not the address, because Google Analytics counts every address change as a page view. The iOS app doesn't carry the tiles; it loads them from the website.

## Deploying (GitHub Pages, free)

`.github/workflows/pages.yml` tests, builds and publishes the site on every push to `main`, and twice a day so the snow map stays current. If NOAA's archive is down, a push still publishes with the last tiles and the page shows their date; a twice-daily run fails instead and leaves the site as it is, so a map that has stopped updating doesn't go unnoticed. GitHub pauses scheduled runs after 60 days without a commit; the **Actions** tab turns them back on.

1. Push the repository to GitHub. It needs to be public for free Pages hosting.
2. In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run the workflow by hand from the **Actions** tab. The site appears at `https://<user>.github.io/<repo>/`.

**Custom domain (optional):** in **Settings → Pages**, enter the domain (for example `snowcast.example.com`), then add a `CNAME` record for it at your DNS provider pointing to `<user>.github.io`. Tick **Enforce HTTPS** once the certificate is ready, then run the workflow again so the site is rebuilt for the domain: the workflow reads the site's path from Pages (`/<repo>` without a domain, empty with one).

## iOS app

`apps/web/ios` is a Capacitor 9 wrapper around the same static site, on its way to the App Store. Status, the listing text and the remaining steps are in [docs/app-store.md](docs/app-store.md).

## Things to know

- **Open-Meteo's free API is for non-commercial use**, which covers a hobby site. The footer credits Open-Meteo, as their licence asks. Each visitor's browser calls Open-Meteo directly, so their limits apply per visitor. If the site ever earns money, it would need their paid plan, whose key must not sit in browser code, so it would need a small server again.
- Quality is judged on the wet bulb rounded to a whole °F, the number people see, so 27.4°F counts as 27° (snowmaking) and 27.5°F as 28° (too warm).
- The snow line (27°F wet bulb) and the "best snow" line (20°F) come from Snow at Home's wet-bulb chart: best at 20 and below, wet snow from 21 to 27, no snowmaking from 28 up. The split at 24°F between Good and Marginal and the 4-hour minimum are our own choices. All of it is in `packages/shared/src/index.ts`.
- Wet bulb comes from the psychrometric equation at sea-level pressure. Against all 399 cells of that chart it matches 369 exactly and is never more than 1°F off. Towns at high elevation read up to about 1°F warm, because real pressure there is lower.
- Wet bulb is calculated, not measured, and a forecast is for a grid point, not your yard.
- The archive trails real time by about 5 days, so the yearly calendar ends a few days ago.
