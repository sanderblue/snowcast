import { Capacitor, registerPlugin } from "@capacitor/core";
import type { Place } from "@snow/shared";
import type { Unit } from "./format";

/** The wet bulb, in °F, to be alerted at; 0 is off. The alert server accepts only these (apps/alerts/src/alerts.ts). */
export const ALERT_LINES = [0, 27, 24, 20] as const;
export type AlertLine = (typeof ALERT_LINES)[number];
/** Alerts that are on: the place they were turned on for, whatever the app shows since, and the wet bulb. */
export type Alert = Place & { line: AlertLine };

// The iOS app's own plugin (ios/App/App/SnowWidgetPlugin.swift); it does not exist in a browser.
export const SnowWidget = registerPlugin<{
  setPlace(p: { name: string; lat: number; lon: number; unit: Unit }): Promise<void>;
  askForRating(): Promise<void>;
  tap(t: { style: "light" | "tick" }): Promise<void>;
  setAlerts(a: { line: AlertLine; name: string; lat: number; lon: number; unit: Unit }): Promise<void>;
}>("SnowWidget");

/** Tells the home-screen widget which place to show. Does nothing outside the iOS app; a failure only leaves the widget as it was. */
export function shareWithWidget(p: Place, unit: Unit) {
  if (Capacitor.isNativePlatform()) SnowWidget.setPlace({ name: p.name, lat: p.lat, lon: p.lon, unit }).catch(() => {});
}

let last: Promise<unknown> = Promise.resolve();
/** Tells the alert server what this phone wants. One at a time, so the newest choice is the one that stays. */
export function setAlerts(a: Alert | null, unit: Unit): Promise<void> {
  const { line, name, lat, lon } = a ?? { line: 0 as const, name: "", lat: 0, lon: 0 };
  const mine = last.then(() => SnowWidget.setAlerts({ line, name, lat, lon, unit }));
  last = mine.catch(() => {});
  return mine;
}

/** Why alerts could not be changed, in words for the menu. */
export const alertProblem = (e: unknown) =>
  (e as { code?: string } | null)?.code === "DENIED"
    ? "Notifications are off for Snowgun. Turn them on in Settings → Notifications."
    : "Couldn’t reach the alert service. Check your connection and try again.";
