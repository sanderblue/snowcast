import { Capacitor, registerPlugin } from "@capacitor/core";
import type { Place } from "@snow/shared";
import type { Unit } from "./format";

// The iOS app's own plugin (ios/App/App/SnowWidgetPlugin.swift); it does not exist in a browser.
export const SnowWidget = registerPlugin<{
  setPlace(p: { name: string; lat: number; lon: number; unit: Unit }): Promise<void>;
  askForRating(): Promise<void>;
}>("SnowWidget");

/** Tells the home-screen widget which place to show. Does nothing outside the iOS app; a failure only leaves the widget as it was. */
export function shareWithWidget(p: Place, unit: Unit) {
  if (Capacitor.isNativePlatform()) SnowWidget.setPlace({ name: p.name, lat: p.lat, lon: p.lon, unit }).catch(() => {});
}
