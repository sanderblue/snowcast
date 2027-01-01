import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import type { Place } from "@snow/shared";

/**
 * Where the device is. Inside the iOS app this uses iOS's own location service (one permission prompt, and
 * BigDataCloud's terms ask native apps to use it); in a browser, the browser's.
 */
export const native = () => Capacitor.isNativePlatform();
const GEO = { enableHighAccuracy: false, maximumAge: 600_000, timeout: 10_000 };
export function position(): Promise<{ lat: number; lon: number }> {
  if (native()) return Geolocation.getCurrentPosition(GEO).then(({ coords }) => ({ lat: coords.latitude, lon: coords.longitude }));
  if (!navigator.geolocation) return Promise.reject(new Error("unsupported"));
  return new Promise((ok, no) => navigator.geolocation.getCurrentPosition(({ coords }) => ok({ lat: coords.latitude, lon: coords.longitude }), no, GEO));
}
/** What the visitor's own location is called until (or unless) its town name has been looked up. */
export const HERE = "Your location";
/** A place to show. `here` marks the visitor's own location: it is re-read on each visit and never put in the URL. */
export type Spot = Place & { here?: boolean };
export const isHere = (p: Spot) => !!p.here || p.name === HERE;

/** False only when the visitor has already said no, so the page doesn't ask again on every visit. */
export function mayAsk(): Promise<boolean> {
  if (native()) return Geolocation.checkPermissions().then((s) => s.location !== "denied", () => true);
  if (!navigator.permissions) return Promise.resolve(true);
  return navigator.permissions.query({ name: "geolocation" }).then((s) => s.state !== "denied", () => true);
}
export async function denied(e: unknown): Promise<boolean> {
  if (native()) return (await Geolocation.checkPermissions().catch(() => null))?.location === "denied";
  return (e as GeolocationPositionError | null)?.code === 1;
}
