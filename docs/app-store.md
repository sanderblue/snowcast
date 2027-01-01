# Snowgun on the App Store

The app and website were called Snowcast until December 19, 2026; the domain, repository and bundle ID still say snowcast.

The iOS app is the website wrapped with [Capacitor](https://capacitorjs.com) 9 (`apps/web/ios`, Swift Package Manager, no CocoaPods).
Bundle ID `com.sanderblue.snowcast`, iPhone only, version 1.1.0 (7), iOS 16.4 or later (the oldest Next.js supports; up to 1.0.3 it asked for 16.0).

## Status

| Step | Who | Status |
|---|---|---|
| Privacy policy at a public URL | Claude | Done: https://snowcast.sanderblue.com/privacy |
| iOS project: name, icon, launch screen, location prompt text, portrait, light status bar, export-compliance flag | Claude | Done |
| Native location through iOS (BigDataCloud's terms ask native apps to use the platform's location service) | Claude | Done, tested in the Simulator |
| Install Xcode | You | Done (Xcode 27.3) |
| Join the Apple Developer Program | You | Done (renewed December 19, 2026; individual, team MY72AYKYL4) |
| Build, run in the Simulator, fix what breaks | Claude | Done (iPhone 18 Pro Max, iOS 27.3) |
| Home-screen widget ("Good to go · 17°") | Claude | Done, small size, tested in the Simulator |
| Privacy manifests (`PrivacyInfo.xcprivacy`, app and widget) | Claude | Done |
| Screenshots (6.9-inch iPhone) | Claude | New set for 1.1.0, taken January 1, 2027: `docs/app-store-screenshots/`, 1320 × 2868 JPEG. Replace the 1.0 set with these, in order 1 to 8 |
| Archive and upload the build | Claude | Done: 1.0 (1), uploaded December 19, 2026 |
| Create the app in App Store Connect, fill in the listing, privacy, age rating (4+), price (free), availability (174 countries, not China mainland, not on Macs), EU non-trader declaration, and submit | Claude, with your OK | Submitted for review December 19, 2026 (App Store Connect app ID 6849682715) |
| Answer App Review's 2.1 "Information Needed" (screen recording on a real iPhone + 7 questions) | You recorded, Claude replied | Replied December 20, 2026; the same answers are in App Review Information → Notes. Resubmitted with build 1.0 (2) on December 22, 2026 |
| App Review approval and release | Apple | Approved December 24, 2026: iOS 1.0 (2) Ready for Distribution, released automatically the same day. Live at https://apps.apple.com/us/app/id6849682715; App Store search can take a few days to list a new app |
| Update 1.0.1 (3D snowmaker and build-your-own pages, bottom menu, forecast refresh when you come back to the app, rating prompt) | Claude, you sign in | Build 3 was submitted December 25, 2026, then removed from review and replaced by build 4, submitted December 26, 2026. Approved and live the same day. Checked in the Simulator and on a real iPhone. Screenshots are still the 1.0 set |
| Update 1.0.2 (How it works: the picture stays in view while you change the controls) | Claude, you sign in | Build 5 submitted December 28, 2026; approved and live by December 30. Checked in the Simulator, not on a real iPhone. Screenshots are still the 1.0 set |
| Cold-enough alerts (push notifications sent by `apps/alerts`) | Claude, you for the push key and Droplet | Alert server live December 29, 2026. Tested on an iPhone 13 Pro through TestFlight, then submitted as version 1.0.3 (6) on December 30, 2026; approved and live the same day. The App Privacy answers, description and review notes below are in App Store Connect |
| Update 1.1.0 (snow map, snow on the ground in the forecast, iOS 16.4 or later) | Claude, you sign in | Build 7 uploaded to App Store Connect January 1, 2027, for TestFlight; not submitted for review yet. Checked in the Simulator, not on a real iPhone. The website with the snow data has been live since that day. The listing text, screenshots and review notes below are ready to paste |
| TestFlight internal group "Me" (automatic distribution, build 1.0 (1)) | Claude | Done December 20, 2026 |

## What you need to do

1. **Install Xcode** from the Mac App Store, open it once and let it install its components. Then run, in Terminal (each asks for your Mac password):
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
   ```bash
   sudo xcodebuild -license accept
   ```
   ```bash
   xcodebuild -downloadPlatform iOS
   ```
2. **Join the Apple Developer Program** at https://developer.apple.com/programs/enroll/ as an individual (US$99 a year; check the current price). Approval can take a day or two.
3. **Sign in to Xcode**: Xcode → Settings → Accounts → add your Apple ID. Then open the project (`npx cap open ios`), and for both the **App** and **SnowWidgetExtension** targets pick your team under Signing & Capabilities. Both targets already ask for the App Group `group.com.sanderblue.snowcast` (the widget reads the chosen place through it); Xcode should register it under your team. If signing complains, add **App Groups** under Signing & Capabilities on both targets and tick that group.
4. **In App Store Connect** (https://appstoreconnect.apple.com): accept the agreements, then My Apps → + → New App, with the details below.
5. **Tell Claude** when 1 to 3 are done; Claude builds, tests, adds the widget, takes screenshots and uploads the build.
6. **Submit**: in App Store Connect, pick the uploaded build, check the listing, and press Submit for Review.

## Listing (paste into App Store Connect)

- **Name** (30 max): `Snowgun: Snowmaking Forecast`
  App Store Connect confirms a name is free only when the app is created. If this is refused, try `Snowgun: When to Make Snow`.
- **Subtitle** (30 max): `Know when to make snow`
- **Bundle ID**: `com.sanderblue.snowcast` · **SKU**: `snowcast-ios` · **Primary language**: English (U.S.)
- **Category**: Weather · **Secondary**: Utilities
- **Price**: Free · **Age rating**: 4+ (answer "None" to every question)
- **Privacy policy URL**: https://snowcast.sanderblue.com/privacy
- **Support URL**: https://github.com/sanderblue/snowcast/issues
- **Marketing URL**: https://snowcast.sanderblue.com
- **Copyright**: `2026 Sander Blue` (the seller shown on the App Store is the membership's legal name, William Blue; copyright can differ)
- **Keywords** (100 max, comma-separated, no spaces):
  `snow cannon,snowmaker,wet bulb,backyard,ski,sledding,humidity,winter,snowpack,snow depth,rink,powder`
- **Promotional text** (170 max):
  `Know the minute it's cold enough to make snow, and see today's snowpack across the lower 48 in 3D. A wet-bulb forecast for backyard snow guns, hour by hour.`
- **Description**:

  ```
  Can you make snow tonight? Snowgun answers in one line.

  Backyard snow guns need air that is cold and dry enough for sprayed water to freeze before it lands. That is measured by the wet-bulb temperature, which combines temperature and humidity. Snowgun turns the forecast for where you are into a plain answer:

  • Good to go, worth a try, or too warm, and how long the cold lasts
  • Today's wet bulb on a simple scale: Ideal, Good, Marginal or Too warm
  • The next 48 hours, hour by hour
  • A 7-day chart with every snowmaking window
  • Your own thermometer: enter a temperature and humidity from your yard
  • A wet-bulb chart that shows why dry air makes snow at higher temperatures
  • Last 12 months of snowmaking days
  • A home-screen widget with the current answer
  • A 3D snow map of the lower 48 US states: how deep the snow is today, and whether you could make snow at any spot
  • An optional alert when it gets cold enough, at 27°F, 24°F or 20°F wet bulb

  Snowmaking needs a wet bulb of 27°F (−3°C) or colder; the best, driest snow comes at 20°F (−7°C) and below.

  Private by design: no account, no ads, no tracking. Your location is rounded to about 1 km and stays on your phone, apart from the forecast, town-name and map lookups and, if you turn on alerts, the server that sends them.

  Weather data by Open-Meteo.com. Snow depth by NOAA. Map by OpenFreeMap, OpenMapTiles, OpenStreetMap and Mapterhorn.
  ```

- **What's New** (version 1.1.0):

  ```
  New: the snow map.

  • See how deep the snow is today anywhere in the lower 48 states, in 3D
  • Tap a spot for its snow depth, how much water the snow holds, and whether you could make snow there
  • To open it, tap "On the ground" or the mountain picture on the Forecast screen

  Also new: the forecast shows how much snow is on the ground at your place, and the widget stays on the place you chose when you look somewhere else.

  Needs iOS 16.4 or later.
  ```

## App Privacy answers ("nutrition label")

- **Do you or your third-party partners collect data from this app?** Yes (the weather and place-name services receive coarse location).
- **Data type**: Location → **Coarse Location**
  - Used for: **App Functionality** only
  - Linked to the user's identity: **Yes** from the version with alerts on (**No** before): the alert server keeps the place next to the phone's push token, and Apple counts a link through a device
  - Used for tracking: **No**
- **Data type** (from the version with alerts on): Identifiers → **Device ID**, for the push token. App Functionality only, linked **Yes**, tracking **No**
- Nothing else: no contact info, usage data, diagnostics or purchases.
- The website uses Google Analytics; the app does not (`apps/web/src/lib/analytics.ts` stops there). Turning it on in the app would mean declaring Usage Data here and in the privacy manifests.
- The snow map (1.1.0) changes none of these answers: the map services see which area is asked for, which the Coarse Location answer covers, and get no identifier.
- Town searches go to Open-Meteo to find places. They are not stored or linked to anyone; if a reviewer asks, they fall under "Search History, not linked, app functionality".

## Notes for App Review

```
Snowgun needs no account. On first launch it asks for location to show the local snowmaking forecast; if you decline, tap the place button (top right) and search any town, e.g. "Denver" or "Burlington, Vermont". The home-screen widget shows the current answer for the last place viewed. Weather data comes from Open-Meteo's free API and place names from BigDataCloud, both called directly from the device.
```

Added above the 1.0 answers in App Store Connect on December 26, 2026, while 1.0.1 (4) waited for review:

```
NEW IN 1.0.1
A menu at the bottom of every screen leads to: Forecast, How it works, 3D model, Build yours. No account, hardware or setup is needed to view any of it.

- 3D model: a 3D view of a homemade snowmaker. Explore shows the parts, Build goes through assembly step by step, and Run lists the start and shutdown steps.
- Build yours: a calculator. It takes a pressure washer and an air compressor (typical values are filled in) and shows whether they can make snow and which parts are still needed.
- Both pages are reference guides only. The app does not connect to or control any equipment. They show safety warnings on screen, including that high pressure can cut skin, that every fitting must be rated above the washer's maximum, and that the design is calculated and not yet tested.
- Parts lists link to McMaster-Carr, Zoro, National Hardlines and Lowe's, which open in Safari. These are physical goods sold by those stores. Nothing is sold in the app and the links carry no affiliate codes.
- These pages save progress (build step, ticked parts, washer and compressor numbers) on the device only. No new services or data collection.
- After good snowmaking weather on three different days, the app may show Apple's standard rating prompt, once.

The answers below were written for version 1.0 and still apply. The screen recording mentioned in answer 1 is of 1.0, so it does not show the new pages.
```

Added above those on December 30, 2026, for 1.0.3 (6):

```
NEW: COLD-ENOUGH ALERTS
Optional push notifications, off by default. Tap the place button (top right), then choose a temperature next to "Alert me at"; iOS asks for permission at that point. Alerts are for the place shown when they are turned on. The server sends one notification when the wet-bulb temperature there is at or below that value, checking every 15 minutes. To see one during review, first choose a place that is cold right now (the forecast screen shows the current wet bulb): it arrives within about 15 minutes. Choosing "Off" deletes the phone's record from the server. This adds one service to answer 4 below: our own alert server (alerts.sanderblue.com), contacted only when alerts are used.
```

To add above those for 1.1.0 (7):

```
NEW IN 1.1.0: SNOW MAP
A full-screen map of the snow on the ground in the contiguous United States. No account or setup is needed.

- To open it: on the Forecast screen, tap the "On the ground" number, or the mountain picture below the week's forecast. Both appear only for places in the lower 48 states: for example, tap the place button (top right) and choose Stowe, Vermont. A "Snow map" link is also at the bottom of the Forecast screen.
- The 3D button tilts the map. Tapping a spot shows its snow depth and whether snow could be made there now. The arrow at the top left goes back to the forecast.
- "Go to my location" on the map uses the same "While Using the App" permission as the forecast. The position is rounded to about 1 km, and is left out of links made with the share button.
- This adds three services to answer 4 below, all public and contacted directly from the device: snow depth is NOAA's public daily data, downloaded from our website (snowcast.sanderblue.com); the base map is from OpenFreeMap; the shape of the land is from Mapterhorn. They are credited on the map.
- The app now needs iOS 16.4 or later.
```

## Things to check once Xcode is installed

- The app loads the built site from its own files (no network needed to open), and the location prompt appears once, with the text from `Info.plist`.
- The header sits below the notch and Dynamic Island; the status bar is light on the dark page.
- Links to Open-Meteo, BigDataCloud and GitHub open in Safari, not inside the app.
- Pull past the top or bottom shows the page colour, not white.
- Widget: the app shares the last place and unit with the widget through an App Group (`SnowWidgetPlugin.swift`). The widget fetches Open-Meteo itself about once an hour, keeps the last forecast if a fetch fails, and never asks for location. Its snowmaking rules are a Swift copy of `packages/shared` (`ios/App/SnowWidget/Snow.swift`); check them with `swiftc SnowWidget/Snow.swift SnowWidgetCheck/main.swift -o /tmp/snowcheck && /tmp/snowcheck` from `apps/web/ios/App`.
- Apple may reject apps that are just a website (guideline 4.2). The widget is the native feature meant to clear that.

## Terms of the data services (read December 18, 2026)

- **Open-Meteo**: free for non-commercial use, including "private or non-profit websites or apps that do not have subscriptions or advertising". Attribution required next to the data ("Weather data by Open-Meteo.com", CC BY 4.0); the app's footer and description credit it. Free limits: 10,000 calls a day per IP.
- **BigDataCloud** (free client-side reverse geocoding): calls must come straight from the device with its own location, using the platform's native location service on mobile; no relaying through a server. Snowgun does exactly that.

Added for the snow map (read January 1, 2027):

- **NOAA SNODAS** (snow depth and water, from the National Snow and Ice Data Center's archive): US government data. The site's daily job turns it into tiles, so the app never calls NOAA.
- **OpenFreeMap** (base map): its public service is free, allows commercial use and sets no limit on views, but gives no uptime guarantee. Attribution is required; the map's credit line has it.
- **Mapterhorn** (shape of the land): public tiles from open data. Attribution is required; the map's credit line has it.

## Building the app

The Capacitor CLI needs Node 24 or newer (the website builds on Node 22).

```bash
pnpm build
```

```bash
cd apps/web && nvm exec 24 npx cap sync ios && npx cap open ios
```
