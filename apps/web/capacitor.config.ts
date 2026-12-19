import type { CapacitorConfig } from "@capacitor/cli";

// The iOS app wraps the static site in out/ (run `pnpm ios:sync` after `pnpm build`).
const config: CapacitorConfig = {
  appId: "com.sanderblue.snowcast",
  appName: "Snowcast",
  webDir: "out",
  // Matches the page, so there is no white flash while the app starts or scrolls past its edges.
  backgroundColor: "#08172e",
  ios: { contentInset: "never" },
};

export default config;
