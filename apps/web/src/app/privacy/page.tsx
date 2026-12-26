import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Snowgun", description: "What Snowgun does with your data." };

/** Plain privacy policy. The App Store requires one at a public address; the iOS app links here too. */
export default function Privacy() {
  return (
    <main className="band legal">
      <div className="wrap">
        <p className="eyebrow"><a href="./">← Snowgun</a></p>
        <h1>Privacy</h1>
        <p className="mute">Last updated December 26, 2026. This covers the Snowgun website and the Snowgun iOS app.</p>

        <h2>The short version</h2>
        <p>
          Snowgun has no accounts, no ads, no analytics and no tracking, and no server of its own. Nothing you do in it is
          sent to us. To show a forecast, your device asks two weather and map services directly, as described below.
        </p>

        <h2>Your location</h2>
        <ul>
          <li>Snowgun asks for your location only to show the forecast where you are. You can say no and search for a town instead.</li>
          <li>Your coordinates are rounded to about 1 km (0.01°) before they are used for anything.</li>
          <li>
            The rounded coordinates are sent to <a href="https://open-meteo.com/">Open-Meteo</a>, to get the weather, and to{" "}
            <a href="https://www.bigdatacloud.com/">BigDataCloud</a>, to look up the name of your town.
          </li>
          <li>Your location is kept only on your device, and is never added to a link you can share.</li>
          <li>
            If you add the Snowgun widget to your iPhone home screen, it asks Open-Meteo for the forecast at your last-shown
            place (the same rounded coordinates) about once an hour, even while the app is closed. Remove the widget to stop this.
          </li>
        </ul>

        <h2>Town searches</h2>
        <p>The text you type into the town search is sent to Open-Meteo to find matching places.</p>

        <h2>What is stored on your device</h2>
        <p>
          Your chosen place, °F or °C, and recent forecasts (so the app opens quickly and makes fewer requests) are saved
          in your device’s local storage. A town you open from a shared link is kept only until you close the tab. The
          iPhone app also notes the days it showed good snowmaking weather, and whether it has asked you for an App Store
          rating, so that it asks only once. The 3D model and Build yours pages save your place in the steps, what you
          ticked and the washer and compressor numbers you entered. None of this leaves your device except as described
          above. Deleting the app, or clearing this site’s data in your browser, removes them.
        </p>

        <h2>The services Snowgun uses</h2>
        <p>
          Like any web request, calls to these services include your device’s IP address. Their own policies apply:{" "}
          <a href="https://open-meteo.com/en/terms">Open-Meteo terms</a> and{" "}
          <a href="https://www.bigdatacloud.com/privacy-policy">BigDataCloud privacy policy</a>. The website is hosted on{" "}
          <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub Pages</a>.
        </p>

        <h2>Children</h2>
        <p>Snowgun collects no personal information from anyone, including children.</p>

        <h2>Questions</h2>
        <p>
          Open an issue at <a href="https://github.com/sanderblue/snowcast/issues">github.com/sanderblue/snowcast/issues</a>.
          If this policy changes, the date at the top will change with it.
        </p>
      </div>
    </main>
  );
}
