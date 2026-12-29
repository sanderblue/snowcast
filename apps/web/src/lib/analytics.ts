import { Capacitor } from "@capacitor/core";

/** Google Analytics measurement ID ("G-…"). It is public, not a secret. Empty turns analytics off. */
const GA_ID: string = "G-K1ZCVS78WL";

/** Places that need a yes before analytics cookies: the EEA, the UK and Switzerland. Google sets none there. */
const ASK_FIRST = "AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK".split(" ");

/** What counts as using a control: a pressed button, a changed input (once a slider is let go), a finger on the 3D model. */
const USES: Record<string, string> = { click: "button", change: "input", pointerdown: ".gun-stage canvas" };

/** An address with only its utm_ campaign tags: the forecast page keeps the chosen town and its coordinates there too. */
const bare = (url: string) => {
  const [page, query = ""] = url.split("#")[0].split("?");
  const tags = query.split("&").filter((t) => t.startsWith("utm_"));
  return tags.length ? `${page}?${tags.join("&")}` : page;
};

/**
 * Counts page views, and which controls get used on the 3D model, How it works and Build yours pages, in Google Analytics.
 * Website only: the iOS app wraps these same pages, and its App Store privacy answers say it collects no usage data.
 */
export function startAnalytics(id = GA_ID) {
  if (!id || process.env.NODE_ENV === "development" || Capacitor.isNativePlatform()) return;
  const w = window as unknown as { dataLayer?: unknown[] };
  const queue = (w.dataLayer ??= []);
  // Google's script only reads real `arguments` objects, not arrays.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, prefer-rest-params
  function gtag(..._: unknown[]) { queue.push(arguments); }

  const ads = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
  gtag("consent", "default", { ...ads, analytics_storage: "granted" });
  gtag("consent", "default", { ...ads, analytics_storage: "denied", region: ASK_FIRST });
  // "set", and first: Google's script sets this property up by itself and ignores options passed to "config".
  gtag("set", {
    page_location: bare(location.href), page_referrer: bare(document.referrer),
    allow_google_signals: false, allow_ad_personalization_signals: false,
  });
  gtag("js", new Date());
  gtag("config", id);

  const sent = new Set<string>();
  const used = (e: Event) => {
    const el = (e.target as Element).closest<HTMLElement>(USES[e.type]);
    const page = el?.closest("main.gun, main.how");
    if (!el || !page) return;
    const model = page.matches(".gun"), touch = e.type === "pointerdown";
    const name = touch ? "model_touch" : model ? "model_control" : location.pathname.includes("/build") ? "build_control" : "lesson_control";
    // The control's name only: never a typed value, nor which box was ticked (the privacy page says ticks stay on the device).
    const label = touch ? "3D model" : (el as HTMLInputElement).type === "checkbox" ? "Checklist" : el.getAttribute("aria-label") ?? (el as HTMLInputElement).labels?.[0]?.textContent ?? el.textContent ?? "";
    const control = label.trim().replace(/ (on|off)$/, "").slice(0, 60);
    // Once per control per page load: the question is who uses what, not how many times they pressed it.
    if (sent.has(name + control)) return;
    sent.add(name + control);
    gtag("event", name, { control });
  };
  // Capture, so a button is read before the click changes it.
  for (const type of Object.keys(USES)) document.addEventListener(type, used, true);

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}
