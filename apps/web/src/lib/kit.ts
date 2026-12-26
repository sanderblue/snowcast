// Sizing rules for the "Build your own" page. Calculated, not yet proven on a built gun: see docs/snow-gun-3d.html.
import type { Quality } from "@snow/shared";

/** Rated figures, not the "max" ones on the box: washer flow (GPM) and maximum pressure, compressor air (CFM at 90 psi). */
export interface Gear { gpm: number; psi: number; cfm: number }

/** What the design can handle. Outside these the page explains why instead of giving a parts list. */
export const LIMITS = { gpm: [0.8, 3], psi: [1300, 3600], cfm: [2, 20] } as const;

/** Water that goes to the ice-seed nozzle instead of the mist, in GPM. */
const TRICKLE = 0.08;
const SIZES = [1, 1.5, 2, 2.5, 3];

/** A nozzle's size is its flow at 4,000 psi, so ten times its flow at 40 psi. Flow grows with the square root of pressure. */
export const mistPsi = (gpm: number, sizes: number[]) => 40 * (((gpm - TRICKLE) * 10) / sizes.reduce((a, b) => a + b, 0)) ** 2;

/** Every set of one to three nozzles, all the same size or with one a step larger. */
const SETS = [1, 2, 3].flatMap((n) => SIZES.flatMap((s, i) => [
  Array<number>(n).fill(s),
  ...(n > 1 && SIZES[i + 1] ? [[...Array<number>(n - 1).fill(s), SIZES[i + 1]]] : []),
]));

/** The set that runs closest to 1,000 psi (fine mist), leaning towards more nozzles (better spread) of one size (simpler to buy). */
export function pickMist({ gpm, psi }: Gear): number[] {
  const miss = (set: number[]) => {
    const p = mistPsi(gpm, set);
    const out = p < 700 || p > Math.min(1500, psi * 0.9) ? 9 : 0;
    return out + Math.abs(Math.log(p / 1000)) + (3 - set.length) * 0.25 + (set[0] !== set.at(-1) ? 0.25 : 0);
  };
  return SETS.reduce((a, b) => (miss(b) < miss(a) ? b : a));
}

/** Ice-seed nozzle size: Snow State's rule is one size per CFM. Rounded down, so the compressor can keep up. */
export const seedSize = (cfm: number) => Math.min(6, Math.floor(cfm));

/** Pounds of snow in a cubic foot by snow quality: warmer nights make denser, wetter snow. Estimates. */
const DENSITY: Record<Exclude<Quality, 3>, number> = { 0: 27, 1: 34, 2: 40 };
/** Cubic feet of snow an hour. A gallon of water weighs 8.34 lb. */
export const snowPerHour = (gpm: number, q: Exclude<Quality, 3>) => ((gpm - TRICKLE) * 60 * 8.34) / DENSITY[q];

export interface Part { id: string; name: string; why: string; spec: string; qty: number; cost: number }

/** The shopping list. Costs are December 2026 prices for real parts that fit the description, rounded. */
export function parts(g: Gear): Part[] {
  const mist = pickMist(g), n = mist.length;
  const strong = `Rated ${g.psi <= 3000 ? "above 3,000" : "4,000 or more"} psi`;
  const list: Part[] = [
    ...[...new Set(mist)].map((s) => ({
      id: `mist${s}`, name: `Mist nozzle, size ${s.toFixed(1)}`, why: "Turns the water into fine mist.",
      spec: `40° flat fan, 1/4" male thread. ${strong}.`, qty: mist.filter((x) => x === s).length, cost: 9,
    })),
    { id: "seed", name: `Ice-seed nozzle, size ${seedSize(g.cfm)}.0`, why: "Sprays air and a little water, which freezes into ice seeds.", spec: `65° flat fan, 1/4" male thread. ${strong}.`, qty: 1, cost: 12 },
    { id: "tees", name: "Tee fittings", why: "Join the nozzles, hoses and gauge into one column.", spec: `1/4" pipe thread, stainless. One all-female, the rest "street" tees with one male end. ${strong}.`, qty: n + 2, cost: 51 },
    ...(n > 1 ? [{ id: "long", name: "4-inch pipe nipple", why: "Spaces the mist nozzles apart.", spec: `1/4" pipe thread, stainless. ${strong}.`, qty: n - 1, cost: 27 }] : []),
    { id: "nip", name: "Short pipe nipple", why: "Joins the trickle valve to the bottom tee.", spec: `1/4" pipe thread, about 1 1/2" long. ${strong}.`, qty: 1, cost: 14 },
    { id: "valve", name: "Needle valve", why: "Lets a trickle of water down to the ice-seed nozzle.", spec: `1/4" female both ends, fine adjustment. ${strong}.`, qty: 1, cost: 96 },
    { id: "check", name: "Check valve", why: "Helps keep water out of your compressor.", spec: `1/4" female both ends. ${strong}, even though it sits on the air side.`, qty: 1, cost: 92 },
    { id: "gauge", name: "Pressure gauge", why: "Shows whether the nozzles are the right size.", spec: `0 to 5,000 psi, liquid filled, 1/4" male thread.`, qty: 1, cost: 30 },
    { id: "water", name: "Water quick-connect, both halves", why: "Snaps the washer hose on and off.", spec: `1/4", made for pressure washers. ${strong}.`, qty: 1, cost: 29 },
    { id: "hose", name: "Washer hose and adapter", why: "Runs from the washer to the snow gun, with no trigger gun.", spec: `Must match your washer's outlet: check its thread first. The far end adapts to 1/4" pipe thread. ${strong}.`, qty: 1, cost: 43 },
    { id: "air", name: "Air quick-connect", why: "Snaps the air hose on.", spec: `1/4" industrial style, male thread.`, qty: 1, cost: 9 },
    { id: "filter", name: "Garden hose filter, 100 mesh", why: "Keeps grit out of the tiny openings.", spec: "Fits between the garden hose and the washer.", qty: 1, cost: 19 },
    { id: "tape", name: "Thread tape and hose washers", why: "Seal the joints.", spec: "Tape goes on pipe threads only.", qty: 1, cost: 6 },
  ];
  return list;
}

export type Verdict = { tone: string; title: string; body: string; ok: boolean };

/** One plain answer, naming the upgrade that helps most. The first problem that rules the gear out wins. */
export function verdict(g: Gear): Verdict {
  const no = (title: string, body: string): Verdict => ({ tone: "var(--stop)", title, body, ok: false });
  if (g.psi > LIMITS.psi[1]) return no("Too powerful for this design", "The parts here are rated 4,000 psi, which leaves too little margin for your washer. Use one with a maximum of 3,600 psi or less.");
  if (g.gpm > LIMITS.gpm[1]) return no("More water than this design handles", "It tops out at 3 gallons a minute. Check that you entered the rated flow, not the “max” one.");
  if (g.psi < LIMITS.psi[0]) return no("Not enough pressure", "The mist would be too coarse to freeze well. Look for a washer with a maximum of 1,300 psi or more.");
  if (g.gpm < LIMITS.gpm[0]) return no("Not enough water", "You’d get very little snow. Look for a washer rated at 1 gallon a minute or more.");
  if (g.cfm < LIMITS.cfm[0]) return no("Not enough air", "Without enough air there are no ice seeds, and the mist lands as slush. Look for a compressor that makes 4 CFM or more at 90 psi.");
  if (g.cfm < 4) return { ok: true, tone: "var(--maybe)", title: "Worth trying on very cold nights", body: "Your compressor is on the small side, so expect wet snow when it’s only just cold enough. A compressor with 4 CFM or more at 90 psi is the upgrade that helps most." };
  if (g.gpm >= 1.8 && g.cfm < 5) return { ok: true, tone: "var(--go)", title: "Good for cold nights", body: "You have plenty of water. If the snow comes out wet, more air is the next upgrade: look for 5 CFM or more at 90 psi." };
  if (g.gpm < 1.8) return { ok: true, tone: "var(--go)", title: "Your gear should work", body: "Your washer’s flow sets how much snow you get. If you want more later, a washer rated at 2 gallons a minute is the upgrade that helps most." };
  return { ok: true, tone: "var(--go)", title: "A strong match", body: "You have plenty of water and enough air to go with it." };
}

/**
 * A link to one of our pages, or home for "". From the site's root, so it also works on the "not found" page, whatever the
 * address. Built pages are files ending in .html, but `next dev` serves them without it.
 */
export const pageLink = (name: string) => `${process.env.BASE_PATH ?? ""}/${name}${name && process.env.NODE_ENV !== "development" ? ".html" : ""}`;
