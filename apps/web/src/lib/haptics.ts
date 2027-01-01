import { native } from "./location";
import { SnowWidget } from "./widget";

/** A tiny tap from the iPhone itself, in the iOS app: "light" when something lands, "tick" as a control passes a step. */
export function tap(style: "light" | "tick" = "light") {
  if (native()) SnowWidget.tap({ style }).catch(() => {}); // Versions of the app from before this don't have it.
}
