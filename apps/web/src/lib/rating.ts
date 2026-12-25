import { Capacitor } from "@capacitor/core";
import { load, save } from "./store";
import { SnowWidget } from "./widget";

const isDays = (x: unknown): x is string[] => Array.isArray(x);
const isTrue = (x: unknown): x is true => x === true;

/**
 * Call when the answer is "Good to go". Shows Apple's rating dialog in the iOS app once, ever: on the third different day
 * with good news at the earliest, and only after 20 quiet seconds, so it never greets anyone or interrupts a quick look.
 * Returns a function that cancels the wait; leaving the app cancels it too.
 */
export function rateAfterGoodDays(): () => void {
  if (!Capacitor.isNativePlatform() || load("ratingAsked", isTrue)) return () => {};
  const days = [...new Set([...(load("goodDays", isDays) ?? []), new Date().toDateString()])];
  save("goodDays", days);
  if (days.length < 3) return () => {};
  const wait = setTimeout(() => {
    save("ratingAsked", true);
    SnowWidget.askForRating().catch(() => {});
  }, 20_000);
  const cancel = () => clearTimeout(wait);
  document.addEventListener("visibilitychange", cancel, { once: true });
  return () => {
    cancel();
    document.removeEventListener("visibilitychange", cancel);
  };
}
