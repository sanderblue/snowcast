// The words behind the checklists and the Run tab. They follow the operating steps in docs/snow-gun-3d.html: change both together.
import { QUALITY } from "@snow/shared";

export interface Check { id: string; text: string; why: string }
/** `part` is the piece to light up on the model. */
export interface RunStep { title: string; text: string; part: string | null }
export interface Fix { sign: string; fix: string }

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
  { sign: "The gauge is above 1,500", fix: "Shut down. Clean the mist nozzles. If it’s still high next time, swap one for a 40° size 2.0 (McMaster-Carr 3234K32)." },
  { sign: "The gauge is below 700", fix: "Shut down. Look for a leak, a kinked garden hose or a worn mist nozzle." },
  { sign: "The gauge keeps climbing", fix: "A nozzle is clogging or icing up. Shut down now, before the pressure gets any higher." },
  { sign: "The gauge is stuck", fix: "It may be frozen. Shut down, and don’t trust what it says until it has thawed." },
  { sign: "Ice is building up on the gun", fix: "The spray is blowing back. Shut down, let it thaw, and turn the gun so it sprays with the wind." },
  { sign: "The compressor stopped", fix: "Switch the washer off right away. Without air, water can run back toward the compressor." },
];

/** Someone in trouble starts at WASHER_OFF, which must come before anyone goes near the gun. */
export const WASHER_OFF = 1;
export const STOP_STEPS: RunStep[] = [
  { title: "Close the trickle valve", text: "Reach in from behind, away from the nozzles. Watch your step: the ground may be icy.", part: "valve" },
  { title: "Switch off the washer", text: "Then turn off the garden hose. Leave the air on, so water can’t run back into the compressor.", part: null },
  { title: "Wait for zero", text: "Make sure the trickle valve is closed, then watch the gauge. If the needle is stuck, it may be frozen: leave the hoses on and keep clear until it thaws.", part: "gauge" },
  { title: "Unsnap the water hose", text: "Only do this at zero. Pull back the sleeve on the coupler.", part: "qcw" },
  { title: "Blow it dry", text: "Open the trickle valve all the way, then stand clear of the nozzles and the open coupler. Give the air 30 seconds to push the water out.", part: "valve" },
  { title: "Stop the compressor", text: "Wait until the air stops blowing, then unhook the air hose. Leave the trickle valve open.", part: "qca" },
  { title: "Bring it all inside", text: "Drain the washer and hoses, and rinse the filter. Then bring them in with the gun. Water left inside can freeze and crack them.", part: null },
];
