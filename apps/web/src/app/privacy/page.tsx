import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Snowgun", description: "What Snowgun does with your data." };

/** Plain privacy policy. The App Store requires one at a public address; the iOS app links here too. */
export default function Privacy() {
  return (
    <main className="band legal">
      <div className="wrap">
        <p className="eyebrow"><a href="./">← Snowgun</a></p>
        <h1>Privacy</h1>
        <p className="mute">Last updated December 31, 2026. This covers the Snowgun website and the Snowgun iOS app.</p>

        <h2>The short version</h2>
        <p>
          Snowgun has no accounts and no ads. To show a forecast, your device asks a few weather and map services directly, as
          described below. Only if you turn on alerts in the iPhone app does Snowgun keep anything on a server of its own:
          what it needs to send them. The website uses Google Analytics to count visits and see which controls
          get used. The iOS app has no analytics and no tracking.
        </p>

        <h2>Analytics on the website</h2>
        <ul>
          <li>
            The website, but not the iOS app, uses Google Analytics. It tells us which pages are viewed and scrolled, which
            links to other sites are followed, and which buttons and sliders are used on the 3D model, How it works and Build
            yours pages.
          </li>
          <li>
            Google also receives your IP address, your browser and device type, your approximate area (worked out from the IP
            address) and the page that linked you here. It sets cookies to tell a new visit from a returning one.
          </li>
          <li>We do not send Google your forecast location, the town you chose, or anything you type.</li>
          <li>Ad features are off. In the European Economic Area, the UK and Switzerland, analytics cookies are off too.</li>
          <li>
            To opt out, use <a href="https://tools.google.com/dlpage/gaoptout">Google’s opt-out add-on</a> or any tracker
            blocker. The site works the same. See{" "}
            <a href="https://policies.google.com/technologies/partner-sites">how Google uses this data</a>.
          </li>
        </ul>

        <h2>Your location</h2>
        <ul>
          <li>Snowgun asks for your location only to show the forecast where you are. You can say no and search for a town instead.</li>
          <li>Your coordinates are rounded to about 1 km (0.01°) before they are used for anything.</li>
          <li>
            The rounded coordinates are sent to <a href="https://open-meteo.com/">Open-Meteo</a>, to get the weather, and to{" "}
            <a href="https://www.bigdatacloud.com/">BigDataCloud</a>, to look up the name of your town.
          </li>
          <li>Your location is kept only on your device, unless you turn on alerts, and is never added to a link you can share.</li>
          <li>
            If you add the Snowgun widget to your iPhone home screen, it asks Open-Meteo for the forecast at the place you
            chose (the same rounded coordinates) about once an hour, even while the app is closed. Remove the widget to stop this.
          </li>
        </ul>

        <h2>Alerts in the iPhone app</h2>
        <ul>
          <li>
            Alerts are off until you turn them on. Snowgun’s server then keeps the address Apple gives your iPhone for
            notifications (a push token), the place you turned them on for (its name and the same rounded coordinates), the
            temperature you chose, and °F or °C. It has no name, email address or account to go with them.
          </li>
          <li>
            It uses them only to check the weather at that place, by asking Open-Meteo every 15 minutes, and to send your
            alerts through Apple. They are not shared with anyone else. The server is hosted by{" "}
            <a href="https://www.digitalocean.com/legal/privacy-policy">DigitalOcean</a>.
          </li>
          <li>
            Choosing Off in the app deletes them from the server straight away. If you delete the app instead, they are deleted
            when Apple reports that your iPhone no longer accepts Snowgun’s alerts, which happens the next time one is sent.
          </li>
        </ul>

        <h2>The snow map</h2>
        <ul>
          <li>
            The map is drawn from pieces your device downloads as you move it: the base map from{" "}
            <a href="https://openfreemap.org/">OpenFreeMap</a>, the shape of the land from{" "}
            <a href="https://mapterhorn.com/">Mapterhorn</a>, and the snow from this website. Each can see which parts of the map
            were asked for. The forecast page also downloads one piece of the snow, about 200 km across, to show how deep it is
            at your place.
          </li>
          <li>When you pick a spot, its coordinates, rounded to about 1 km, are sent to Open-Meteo to check the weather there.</li>
          <li>
            Once the map has been to your own location, a link you share leaves out that place, a spot you pick within about 100 km
            of it, and where the map is while it is that near. A town or mountain you chose by name is shared as it is.
          </li>
        </ul>

        <h2>Town searches</h2>
        <p>The text you type into the town search is sent to Open-Meteo to find matching places.</p>

        <h2>What is stored on your device</h2>
        <p>
          Your chosen place, °F or °C, your alert setting, and recent forecasts (so the app opens quickly and makes fewer requests) are saved
          in your device’s local storage. Whether you folded the snow map’s controls away is saved too. A town you open from a shared link, and
          where the snow map was, are kept only until you close the tab. The
          iPhone app also notes the days it showed good snowmaking weather, and whether it has asked you for an App Store
          rating, so that it asks only once. The 3D model and Build yours pages save your place in the steps, what you
          ticked and the washer and compressor numbers you entered. None of this leaves your device except as described
          above. Deleting the app, or clearing this site’s data in your browser, removes them.
        </p>

        <h2>The services Snowgun uses</h2>
        <p>
          Like any web request, calls to these services include your device’s IP address. Their own policies apply:{" "}
          <a href="https://open-meteo.com/en/terms">Open-Meteo terms</a>,{" "}
          <a href="https://www.bigdatacloud.com/privacy-policy">BigDataCloud privacy policy</a> and{" "}
          <a href="https://openfreemap.org/privacy/">OpenFreeMap privacy policy</a>. The website is hosted on{" "}
          <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub Pages</a>.
        </p>

        <h2>Children</h2>
        <p>Snowgun is not aimed at children, and never asks anyone for their name, contact details or age.</p>

        <h2>Questions</h2>
        <p>
          Open an issue at <a href="https://github.com/sanderblue/snowcast/issues">github.com/sanderblue/snowcast/issues</a>.
          If this policy changes, the date at the top will change with it.
        </p>
      </div>
    </main>
  );
}
