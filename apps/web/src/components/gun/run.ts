// The words behind the checklists and the Run tab. They follow the operating steps in docs/snow-gun-3d.html: change both together.
import { QUALITY } from "@snow/shared";

export interface Check { id: string; text: string; why: string }
/** `part` is the piece to light up on the model. */
export interface RunStep { title: string; text: string; part: string | null }
/** `then` names the steps to follow when the answer is to shut down. */
export interface Fix { sign: string; fix: string; then?: "help" | "noair" }

/** Before ordering or building. Kept between visits. */
export const BUILD_CHECKS: Check[] = [
  { id: "outlet", text: "I checked my washer’s outlet and both hose ends", why: "Measure them before you buy a hose. M22 is our best guess, and it comes in 14 and 15 mm, which look alike but leak if mixed." },
  { id: "rating", text: "Every water part is rated above my washer’s maximum", why: "This design is for 3,000 PSI at most. Look at the rating on each part, reused ones too. A weak fitting can burst." },
  { id: "stamps", text: "My nozzle stamps match", why: "Mist nozzles: 40°, size 1.0, often stamped 40010. Nucleator: 65°, size 4.0. The wrong size changes the pressure." },
  { id: "air", text: "My compressor makes 4 CFM or more at 90 PSI", why: "It’s on the label. With less air, the snow comes out wet." },
  { id: "power", text: "I have two GFCI outlets on separate circuits", why: "One for the washer, one for the compressor. GFCI outlets cut the power fast if water gets in." },
  { id: "stand", text: "I have a sturdy stand and a way to weigh it down", why: "A raised gun tips easily. Plan on about 15 lb hung from the stand’s center hook, or a 15 lb sandbag on each foot. Check your stand’s weight limit: hung weight may count toward it." },
  { id: "stakes", text: "I have two ground stakes for the hoses", why: "A staked hose pulls on the ground, not on the gun, if someone trips on it." },
  { id: "tools", text: "I have two wrenches, thread tape and eye protection", why: "One wrench turns while the other holds, so finished joints don’t move." },
];

/** Before every run. Starts fresh each time. */
export const RUN_CHECKS: Check[] = [
  { id: "cold", text: `The wet bulb is ${QUALITY[2].hiF}°F or colder`, why: "Colder is better. Don’t run below 0°F: the gauge isn’t made for it." },
  { id: "weight", text: "The stand is weighed down, with its legs spread and locked", why: "Hang about 15 lb from the center hook, just off the ground and strapped to a leg so it can’t swing. Or put 15 lb on each foot. Keep the stand as low as you can." },
  { id: "stakes", text: "Both hoses are staked to the ground", why: "Leave some slack between the stake and the gun. Without a stake, one trip on a hose can pull the gun over." },
  { id: "tight", text: "The gun doesn’t turn or wobble when I twist it", why: "Do this by hand with everything off. If it moves, tighten the mount before you go on. Keep any clamp handle strapped down and away from the trickle valve." },
  { id: "wind", text: "The spray goes with the wind", why: "Spray that blows back freezes on the gun." },
  { id: "clear", text: "People and pets are well clear", why: "Keep the spray off paths, steps, roads and power lines. It turns to ice." },
  { id: "plugs", text: "Plugs are in separate GFCI outlets, out of the spray", why: "Keep the washer’s switch where you can reach it without going near the gun." },
  { id: "filter", text: "The 100 mesh filter is on and clean", why: "It goes between the garden hose and the washer. Grit can block the tiny nozzles." },
  { id: "hoses", text: "Both hoses are snapped on, and nothing is frozen", why: "Tug each one. The gauge should read zero. Ice inside a part can block the water." },
  { id: "eyes", text: "I’m wearing eye protection and gloves", why: "Gloves keep you warm, but they won’t stop the jet." },
];

export const START_STEPS: RunStep[] = [
  { title: "Close the trickle valve", text: "Turn the handle gently until it stops. Make sure you know it by feel, so you don’t grab the clamp by mistake later.", part: "valve" },
  { title: "Turn on the garden hose", text: "Wait for a steady stream with no bubbles from both mist nozzles. Look at every joint. If one drips, turn off the hose and fix it before you go on.", part: "mist1" },
  { title: "Start the air", text: "Set the compressor to 90 PSI. You should hear air blowing from the nucleator, the bottom nozzle.", part: "nuc" },
  { title: "Switch on the washer", text: "Stand behind the gun first. From here on, never step or reach in front of the nozzles. They may be at face height, and the jet can cut skin.", part: null },
  { title: "Read the gauge", text: "It should settle between 700 and 1,500 PSI. If it doesn’t, stop and look for the cause. If it goes near 3,000, switch the washer off at once.", part: "gauge" },
  { title: "Open the trickle valve a hair", text: "Reach in from behind, where the handle is, and watch for ice underfoot. Open it a tiny bit at a time. Stop when the bottom nozzle blows mostly air, with as little pulsing as you can get.", part: "valve" },
];

export const FIXES: Fix[] = [
  { sign: "The snow is wet", fix: "Catch some on a dark sleeve. If it soaks in, it’s too wet. Close the trickle valve a little, or raise the air 10 PSI at a time, to 125 at most. Go back down if the compressor never gets a rest. If it stays wet, wait for colder air." },
  { sign: "The bottom nozzle spits water", fix: "Too much water is getting into the air. From behind the gun, close the trickle valve a little." },
  { sign: "The gauge is above 1,500", fix: "Switch the washer off first, and stay away from the gun until the gauge reads zero. Then clean the mist nozzles. If it’s still high next time, swap one for a 40° size 2.0 (McMaster-Carr 3234K32).", then: "help" },
  { sign: "The gauge is below 700", fix: "Switch the washer off first. Once the gauge reads zero, look for a leak, a kinked garden hose or a worn mist nozzle.", then: "help" },
  { sign: "The gauge keeps climbing", fix: "Switch the washer off now, before the pressure gets any higher. Don’t go near the gun. A nozzle is clogging or icing up.", then: "help" },
  { sign: "The gauge is stuck", fix: "It may be frozen, even if it says zero. Switch the washer off first, and stay away from the gun until it has thawed.", then: "help" },
  { sign: "Ice is building up on the gun", fix: "The spray is blowing back. Switch the washer off first. Let the gun thaw, then turn it so it sprays with the wind.", then: "help" },
  { sign: "The compressor stopped", fix: "Switch the washer off right away. Without air, water can run back toward the compressor.", then: "noair" },
];

const OFF: RunStep = { title: "Switch off the washer", text: "Then turn off the garden hose. Leave the air on, so water can’t run back into the compressor.", part: null };
const UNSNAP: RunStep = { title: "Unsnap the water hose", text: "Only if you saw the needle drop to zero, or the gun has fully thawed and reads zero. Pull back the sleeve on the coupler.", part: "qcw" };
const INSIDE: RunStep = { title: "Bring it all inside", text: "Drain the washer and hoses, and rinse the filter. Then bring them in with the gun. Water left inside can freeze and crack them.", part: null };
const DRY: RunStep[] = [
  { title: "Blow it dry", text: "Open the trickle valve all the way, then stand clear of the nozzles and the open coupler. Give the air 30 seconds to push the water out. No air? Leave the valve open and let the water drain instead.", part: "valve" },
  { title: "Stop the compressor", text: "Wait until the air stops blowing, then unhook the air hose. Leave the trickle valve open.", part: "qca" },
  INSIDE,
];
/** Used when something is wrong, so the gun may still hold pressure: nobody goes near it, or closes a way out, before zero. */
const KEEP_CLEAR: RunStep = {
  title: "Keep clear until zero",
  text: "Don’t touch the gun or its hoses yet. Watch the gauge from behind, as far back as you can read it. You need to see the needle fall to zero. If it stays up, or was at zero while the washer ran, a nozzle may be blocked or the gauge frozen, and the gun may still hold pressure. Keep everyone away until all of it has thawed and the gauge reads zero.",
  part: "gauge",
};

/** The end of a normal night. */
export const STOP_STEPS: RunStep[] = [
  { title: "Close the trickle valve", text: "Only if the gauge is steady between 700 and 1,500 PSI. Reach in from behind, away from the nozzles. Watch your step: the ground may be icy.", part: "valve" },
  OFF,
  { title: "Wait for zero", text: "Watch the gauge from behind. You need to see the needle fall to zero. If it doesn’t move, it may be frozen, even at zero: leave the hoses on and keep clear until the gun has thawed.", part: "gauge" },
  UNSNAP,
  ...DRY,
];

/** Something is wrong, but there is still air. */
export const HELP_STEPS: RunStep[] = [
  { ...OFF, text: "Do this first, and stay away from the gun. Then turn off the garden hose at the tap. Leave the air on, so water can’t run back into the compressor." },
  KEEP_CLEAR,
  { title: "Close the trickle valve", text: "Only once the gauge reads zero. Reach in from behind, and watch your step: the ground may be icy.", part: "valve" },
  UNSNAP,
  ...DRY,
];

/** The compressor stopped, so the gun can't be blown dry and has to drain instead. */
export const NOAIR_STEPS: RunStep[] = [
  { ...OFF, text: "Do this first, and stay away from the gun. Then turn off the garden hose at the tap." },
  { title: "Switch the compressor off", text: "Then it can’t start again by surprise. Don’t turn down its outlet yet: air left in the tank helps keep water out of the air hose.", part: null },
  KEEP_CLEAR,
  { title: "Shut off the air", text: "The water pressure is gone, so now turn the compressor’s outlet down to zero.", part: null },
  UNSNAP,
  { title: "Unhook the air hose", text: "First make sure no air is blowing from the bottom nozzle. Before you use the hose again, check it for water.", part: "qca" },
  { title: "Let the water drain", text: "Open the trickle valve all the way and leave it open. There’s no air to blow the gun dry, so it can still hold water. Don’t leave it out in the cold.", part: "valve" },
  { ...INSIDE, text: "Bring the gun in first, and tip it so the rest of the water runs out. Then drain the washer and hoses, rinse the filter, and bring them in too. Water left inside can freeze and crack them." },
];

export type Phase = "check" | "start" | "on" | "stop" | "help" | "noair";
export const STEPS: Record<Phase, RunStep[]> = { check: [], start: START_STEPS, on: [], stop: STOP_STEPS, help: HELP_STEPS, noair: NOAIR_STEPS };
/** Where someone is in a run. `from` is where they were when something went wrong, so Back can return there. */
export interface Place { phase: Phase; n: number; ticks: string[]; at: number; from?: { phase: Phase; n: number } | null }
export const FRESH: Place = { phase: "check", n: 0, ticks: [], at: 0, from: null };

const HOUR = 3600_000;
/** A shutdown that hasn't got past unhooking the water: the gun may still hold pressure, and can take days to thaw. */
const underPressure = ({ phase, n }: Place) => n <= STEPS[phase].indexOf(UNSNAP);
/** Ticks go out of date within hours, as things freeze and the wind turns. Any other run left open longer than 18 hours is over. */
export const expired = (p: Place, now: number) => !underPressure(p) && now - p.at >= (p.phase === "check" ? 6 : 18) * HOUR;

const isSpot = (x: unknown): x is { phase: Phase; n: number } => {
  const p = x as Place | null;
  return !!p && typeof p === "object" && Object.hasOwn(STEPS, p.phase) && Number.isInteger(p.n) && p.n >= 0 && p.n < Math.max(1, STEPS[p.phase].length);
};
export const isPlace = (x: unknown): x is Place => {
  const p = x as Place;
  return isSpot(x) && Array.isArray(p.ticks) && p.ticks.every((t) => typeof t === "string") && typeof p.at === "number" && (p.from == null || isSpot(p.from));
};

/** Where Back leads. */
export function before({ phase, n, from }: Place): Partial<Place> {
  if (n > 0) return { n: n - 1 };
  if (phase === "help" || phase === "noair") return { phase: "on", n: 0, ...from, from: null };
  return { phase: phase === "start" ? "check" : "on", n: 0 };
}
