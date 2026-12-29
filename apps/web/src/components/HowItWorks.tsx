"use client";

import { QUALITY, SNOW_LINE_C, toC, wetBulbC } from "@snow/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { deg, fromUnit, inUnit, isUnit, type Unit } from "@/lib/format";
import { load } from "@/lib/store";
import { H, Lesson, MH, NOZ_Y, W, outcome, type Key, type Mix, type Setup } from "./scene/lesson";

const START: Setup = { tempC: toC(22), rh: 50, waterOn: true, airOn: true, mix: "right" };
const MIXES: [Mix, string][] = [["shut", "None"], ["right", "A trickle"], ["water", "Too much"]];
/** The part of the diagram each step points at: centre x, centre y, radius x, radius y. */
const RINGS = [[66, 354, 62, 22], [200, 190, 50, 76], [176, 288, 52, 32], [330, 180, 130, 100], [470, 394, 150, 30]];
const SEEDLESS = "No seeds. The drops are colder than freezing but still liquid, and most land that way. A few freeze on their own into hard pellets.";

/** For each result: the verdict under the diagram, the colour of its dot, and what the close-up is showing. */
const SAY: Record<Key, { title: string; tone: string; body: string; close: string }> = {
  off: { title: "Water is off", tone: "var(--mute)", body: "No water, no snow. Turn the water on to start the mist.", close: "The water is off." },
  rain: { title: "Too warm: it lands as water", tone: "var(--q3)", body: "", close: "Too warm. The specks from the nucleator are only water, and nothing freezes." },
  seedless: {
    title: "Ice pellets and slush", tone: "var(--maybe)", close: SEEDLESS,
    body: "With the air off, the nucleator only dribbles and makes no seeds. The drops have nothing to freeze onto, so most stay liquid even below freezing and land as slush or hard pellets.",
  },
  aironly: { title: "Air only, no seeds", tone: "var(--maybe)", close: SEEDLESS, body: "The nucleator is getting air but no water, and air alone can’t make ice seeds. Let a trickle of water in." },
  heavy: {
    title: "Too much water in the nucleator", tone: "var(--maybe)", close: "Few seeds get made, so many drops never meet one and stay liquid.",
    body: "The nucleator now spits drops too big to freeze at once, so it makes few seeds and the snow comes out wet and slushy. Turn its water down to a trickle.",
  },
  powder: {
    title: "Light, dry powder", tone: "var(--q0)", body: "Cold, dry air and plenty of seeds: nearly every drop freezes in flight. This is the snow you want.",
    close: "A seed touches the drop and ice races through it. The drop is frozen solid and dry long before it lands: one grain of snow.",
  },
  good: {
    title: "Good, packable snow", tone: "var(--q1)", body: "Most drops freeze before they land. Great for building a base or a sledding hill.",
    close: "Each drop freezes on a seed and is frozen through by the time it lands.",
  },
  wet: {
    title: "Heavy, wet snow", tone: "var(--q2)", close: "This close to the limit the ice spreads slowly. Drops land still part water, so the snow is dense and wet.",
    body: "It’s snowing, barely. Drops freeze slowly, so the snow is dense and the gun can ice up. Aim higher for more time in the air, or wait for colder air.",
  },
};

const tint = (c: string) => ({ "--c": c }) as CSSProperties;
const PIPE = { fill: "none", strokeLinejoin: "round" } as const;
const AIR = "M0 392 C30 392 40 384 64 384 L114 384 L114 324 L132 312";

/**
 * How a backyard snow gun makes snow: a diagram the visitor can run in any weather, a close-up of one drop freezing,
 * the five steps, and three common mistakes. The picture is SVG; the spray on top of it is the lesson model on a canvas.
 */
export default function HowItWorks() {
  const [unit, setUnit] = useState<Unit>("F");
  const [setup, setSetup] = useState(START);
  const [step, setStep] = useState(0);
  const spray = useRef<HTMLCanvasElement>(null);
  const close = useRef<HTMLCanvasElement>(null);
  const sim = useRef<Lesson | null>(null);
  const live = useRef({ setup: START, o: outcome(START) });
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved unit exists only in the browser
    setUnit(load("unit", isUnit) ?? "F");
  }, []);

  // Runs the lesson the way useSpray runs the hero scene: only while a canvas is on screen, at most 2x pixels, thinner
  // if frames get slow, and as one still picture for reduced motion.
  useEffect(() => {
    const a = spray.current, b = close.current, ga = a?.getContext("2d"), gb = b?.getContext("2d");
    if (!a || !b || !ga || !gb) return;
    const L = (sim.current = new Lesson());
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // A phone draws the scene about half as wide, so it needs about half the specks to look as dense.
    const room = () => Math.max(0.4, Math.min(1, a.clientWidth / W));
    let cap = room(), density = cap, cost = 0, raf = 0, last = 0, owed = 0, timer = 0, running = false, seenA = false, seenB = false;
    // Frame spacing: the shortest seen is what this screen can do, so later frames that come much later mean the GPU is behind.
    // `was` is the spacing before the last thinning: if thinning didn't shorten it, the screen itself is capped (Low Power
    // Mode), so that becomes the pace to judge by.
    let best = 1e3, gap = 0, was = 0, hold = 0, fresh = true;

    const paint = (big = true, small = true) => {
      const rain = live.current.o.key === "rain";
      if (big) L.draw(ga, rain);
      if (small) L.drawClose(gb, rain);
    };
    const steps = (n: number, big = true, small = true) => { for (let i = 0; i < n; i++) L.step(live.current.o, live.current.setup, density, big, small); };
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      a.width = Math.round(a.clientWidth * dpr);
      a.height = Math.round((a.width * H) / W);
      ga.setTransform(a.width / W, 0, 0, a.width / W, 0, 0);
      L.px = a.width / W;
      // The close-up keeps its height in drawing units; a wider card just shows more of the flight.
      b.width = Math.round(b.clientWidth * dpr);
      b.height = Math.round(b.clientHeight * dpr);
      const k = b.height / MH || 1;
      gb.setTransform(k, 0, 0, k, 0, 0);
      L.mw = b.width / k;
      cap = room();
      density = Math.min(density, cap);
      paint();
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const t0 = performance.now();
      const dt = now - last;
      owed += Math.min(60, dt);
      last = now;
      if (fresh) { fresh = false; gap = best < 1e3 ? best : dt; }
      else { best = Math.min(best, Math.max(dt, 4)); gap = gap * 0.9 + Math.min(dt, 200) * 0.1; }
      // Fixed sixtieth-of-a-second steps, so the spray moves the same on a 120 Hz screen.
      const n = Math.min(3, Math.floor(owed / 16.6));
      if (!n) return;
      owed = owed - n * 16.6 > 50 ? 0 : owed - n * 16.6;
      steps(n, seenA, seenB);
      paint(seenA, seenB);
      // Per step, so a screen running at 30 frames a second (two steps a frame) isn't counted as twice the work.
      cost = cost * 0.95 + ((performance.now() - t0) / n) * 0.05;
      // Steps are a sixtieth of a second, so a 120 Hz screen falling to 60 loses nothing; only below ~45 frames a second is late.
      const late = gap > Math.max(best * 1.6, 22);
      // After thinning, give the spacing a second to settle before judging again.
      if (hold > 0) hold--;
      else if (late && was && gap > was * 0.85) { best = gap; was = 0; }
      else if ((cost > 4.5 || late) && density > 0.3) { was = late ? gap : 0; density *= 0.8; cost = 3; hold = 40; }
      else if (cost < 2.5 && gap < Math.max(best * 1.2, 18) && density < cap) density = Math.min(cap, density * 1.01);
      // Water and air off and the air empty: the picture is final, so stop until a control changes. (A canvas that is off
      // screen isn't stepped, so an empty sky alone doesn't mean nothing is coming.)
      const { waterOn, airOn } = live.current.setup;
      if (!waterOn && !airOn && L.quiet) { running = false; cancelAnimationFrame(raf); }
      if (process.env.NODE_ENV !== "production") a.dataset.ms = `${cost.toFixed(2)} ${L.drops.length + L.seeds.length} ${density.toFixed(2)} ${gap.toFixed(1)}`;
    };
    const sync = () => {
      const want = !still && (seenA || seenB);
      if (want === running) return;
      running = want;
      cancelAnimationFrame(raf);
      if (want) { last = performance.now(); owed = 0; fresh = true; raf = requestAnimationFrame(frame); }
    };

    // Starts mid-spray rather than from an empty sky.
    if (!still) steps(150);
    // Reduced motion: each setup is shown as it looks after four seconds, once the visitor stops changing it. Those
    // steps run in one go (about 0.1 s on a laptop), so not more.
    redraw.current = () => {
      if (!still) return sync();
      clearTimeout(timer);
      timer = window.setTimeout(() => { L.clear(); steps(240); paint(); }, 120);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(a); ro.observe(b);
    const io = new IntersectionObserver((seen) => {
      for (const e of seen) { if (e.target === a) seenA = e.isIntersecting; else seenB = e.isIntersecting; }
      sync();
    });
    io.observe(a); io.observe(b);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); ro.disconnect(); io.disconnect(); };
  }, []);

  useEffect(() => {
    live.current = { setup, o: outcome(setup) };
    redraw.current();
  }, [setup]);

  const o = outcome(setup), say = SAY[o.key];
  const t = (c: number) => `${deg(c, unit)}${unit}`;
  const set = (patch: Partial<Setup>) => setSetup((s) => ({ ...s, ...patch }));
  const wet = setup.waterOn ? "#3b82f6" : "#2a3b55";
  const [cx, cy, rx, ry] = RINGS[step];
  const [lo, hi] = unit === "F" ? [0, 45] : [-18, 7];
  const body = o.key === "rain"
    ? `The wet bulb is ${t(o.wbC)}. Above ${t(SNOW_LINE_C)} the drops can’t shed heat fast enough to freeze before they land. Wait for colder or drier air.`
    : say.body;
  const steps = [
    ["Water in", "A pressure washer pushes water up the pipe hard. That pressure is what lets the nozzles shatter it into a fine mist."],
    ["Mist", `Each nozzle sprays a fan of small drops, and small drops lose heat fast. The catch: pure water can stay liquid well below ${t(0)}. On their own, these drops land as freezing drizzle or ice.`],
    ["Ice seeds", "The nucleator mixes compressed air with a trickle of water. The air blasts that trickle into specks so small they freeze almost instantly. Those specks are the ice seeds."],
    ["Freeze in flight", "The seeds blow up into the mist. A drop that touches a seed freezes around it, the way frost spreads across a window. Small drops finish first, and every drop needs a few seconds in the air, so higher sprays help."],
    ["Weather decides", `As drops fly, a bit of each one evaporates, and that cools it. Dry air cools more. Temperature and humidity together give the wet bulb, the number Snowgun forecasts: ${t(SNOW_LINE_C)} or colder makes snow, ${t(toC(QUALITY[0].hiF))} or colder makes powder.`],
  ];

  function reset() {
    sim.current?.clear();
    setSetup(START);
    setStep(0);
    redraw.current();
  }

  return (
    <main className="band how">
      <div className="wrap">
        <header>
          <p className="eyebrow"><a href="./">← Snowgun</a></p>
          <h1>How a snow gun makes snow</h1>
          <p className="mute">
            A backyard snow gun doesn’t make snow inside the pipe. It throws a cloud of tiny water drops and tiny ice seeds into cold
            air, and the snow forms in flight. Change the weather and the controls to see what happens.
          </p>
        </header>

        <div className="hw-top">
          <figure className="panel hw-fig">
            <div className="hw-stage">
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Snow gun diagram: three mist nozzles on a mast with a nucleator below them. Wet bulb ${t(o.wbC)}. ${say.title}.`}>
                <defs>
                  <linearGradient id="hw-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#040d1f" /><stop offset=".7" stopColor="#0d2346" /><stop offset="1" stopColor="#17345e" /></linearGradient>
                  <linearGradient id="hw-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eef3f9" /><stop offset=".5" stopColor="#b4c1d2" /><stop offset="1" stopColor="#6d7f99" /></linearGradient>
                  <linearGradient id="hw-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe2a3" /><stop offset=".5" stopColor="#e0a93f" /><stop offset="1" stopColor="#96681a" /></linearGradient>
                  <linearGradient id="hw-snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d6e3f3" /><stop offset="1" stopColor="#a9bdd8" /></linearGradient>
                </defs>
                <rect width={W} height={H} fill="url(#hw-sky)" />
                {[[62, 118, 1.1], [96, 92, 0.7], [500, 110, 1.2], [330, 58, 0.7], [452, 30, 1], [560, 150, 0.8], [20, 170, 0.7]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#cfe0ff" />)}
                <path d="M0 400 L0 378 Q70 360 150 372 T300 366 T470 374 T640 356 L640 400Z" fill="#0b1f3f" />
                <rect y="400" width={W} height="40" fill="url(#hw-snow)" />
                {/* Stand. */}
                <path d="M130 346 L102 400 M130 346 L158 400" stroke="#4b5d78" strokeWidth="5" strokeLinecap="round" fill="none" />
                <rect x="125" y="350" width="10" height="50" fill="#6d7f99" />
                {/* Air hose to the nucleator, then the water hose and mast. The bright core dims when a supply is off. */}
                <path d={AIR} stroke="#7d8ea6" strokeWidth="8" {...PIPE} />
                <path d={AIR} stroke={setup.airOn ? "#f5a524" : "#4a4433"} strokeWidth="4" {...PIPE} />
                {setup.airOn && <path className="hw-flow" d={AIR} stroke="#fff3d6" strokeWidth="1.4" strokeOpacity=".8" fill="none" />}
                <path d="M0 362 C30 362 40 352 64 352 L130 352 L130 152" stroke="#8b9bb2" strokeWidth="13" {...PIPE} />
                <path d="M0 362 C30 362 40 352 64 352 L130 352 L130 156" stroke={wet} strokeWidth="7" {...PIPE} />
                {setup.waterOn && <path className="hw-flow" d="M0 362 C30 362 40 352 64 352 L130 352 L130 156" stroke="#e4f1ff" strokeWidth="1.8" strokeOpacity=".75" fill="none" />}
                <rect x="122" y="143" width="16" height="10" rx="2.5" fill="url(#hw-steel)" />
                {NOZ_Y.map((y) => (
                  <g key={y} transform={`translate(130 ${y}) rotate(-25)`}>
                    <rect y="-5.5" width="28" height="11" fill="#8b9bb2" />
                    <rect y="-3" width="30" height="6" fill={wet} />
                    <rect x="25" y="-8" width="14" height="16" rx="2.5" fill="url(#hw-steel)" />
                    <path d="M39 -5 L46 -2.5 L46 2.5 L39 5Z" fill="#46566f" />
                  </g>
                ))}
                {/* Water bleed into the nucleator and its knob: pointer sideways is shut, straight up the pipe is wide open. */}
                <path d="M136 344 L150 344 L150 306" stroke="#8b9bb2" strokeWidth="7" {...PIPE} />
                <path d="M136 344 L150 344 L150 306" stroke={setup.waterOn && setup.mix !== "shut" ? "#3b82f6" : "#2a3b55"} strokeWidth="3" {...PIPE} />
                <circle cx="150" cy="330" r="6.5" fill="#e3eaf3" stroke="#46566f" strokeWidth="1.2" />
                <line x1="150" y1="330" x2="161" y2="330" stroke="#ef4444" strokeWidth="3.6" strokeLinecap="round" transform={`rotate(${{ shut: 0, right: -50, water: -90 }[setup.mix]} 150 330)`} />
                <circle cx="150" cy="330" r="2" fill="#46566f" />
                <g transform="translate(130 312) rotate(-38)">
                  <rect x="-11" y="-10" width="38" height="20" rx="5" fill="url(#hw-brass)" />
                  <rect x="15" y="-10" width="4" height="20" fill="#7a5412" fillOpacity=".55" />
                  <rect x="27" y="-5.5" width="11" height="11" rx="1.5" fill="url(#hw-steel)" />
                  <path d="M38 -3.5 L43 -1.6 L43 1.6 L38 3.5Z" fill="#46566f" />
                </g>
              </svg>
              <canvas ref={spray} aria-hidden="true" />
              {/* Over the spray: the ring around the current step's part, and the label lines. */}
              <svg className="over" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
                <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#8fd6ff" fillOpacity=".05" stroke="#8fd6ff" strokeWidth="1.8" strokeDasharray="6 6" />
                <path d="M118 152 L113 152 L113 264 L118 264 M172 328 L161 316" stroke="#9db2d1" strokeWidth="1.3" fill="none" />
              </svg>
              <span className="hw-tag" style={{ right: "83.4%", top: "47.2%", maxWidth: "15.5%", textAlign: "right" }}>Mist nozzles</span>
              <span className="hw-tag" style={{ left: "27.2%", top: "76.4%" }}>Nucleator</span>
              <div className="hw-wb" style={tint(`var(--q${o.q})`)}><span>Wet bulb</span><b>{t(o.wbC)}</b>{QUALITY[o.q].name}</div>
              <h2 className="hw-verdict" style={tint(say.tone)} aria-live="polite">{say.title}</h2>
            </div>
            <p className="hw-key">
              <span><i className="line" style={tint("#3b82f6")} />Water</span>
              <span><i className="line" style={tint("#f5a524")} />Compressed air</span>
              <span><i style={tint("#6eb4ff")} />Water drops</span>
              <span><i className="specks" />Ice seeds</span>
              <span><i style={tint("#fff")} />Snow</span>
            </p>
            <figcaption>
              <p className="mute" aria-live="polite">{body}</p>
              <p className="mute">At {t(setup.tempC)} and {setup.rh}% humidity, a flying water drop cools to about {t(o.wbC)}. That’s the wet bulb.</p>
              <p className="mute"><small>An illustration of the idea, not a simulator.</small></p>
            </figcaption>
          </figure>

          <div className="hw-side">
            <section className="panel hw-ctl" aria-label="Controls">
              <h2>Try it</h2>
              <div className="hw-slide">
                <label htmlFor="hw-t">Air temp</label>
                <input id="hw-t" type="range" min={lo} max={hi} step="1" value={Math.round(inUnit(setup.tempC, unit))} aria-valuetext={t(setup.tempC)} onChange={(e) => set({ tempC: fromUnit(Number(e.target.value), unit) })} />
                <span aria-hidden="true">{t(setup.tempC)}</span>
              </div>
              <div className="hw-slide">
                <label htmlFor="hw-h">Humidity</label>
                <input id="hw-h" type="range" min="10" max="100" step="5" value={setup.rh} aria-valuetext={`${setup.rh}%`} onChange={(e) => set({ rh: Number(e.target.value) })} />
                <span aria-hidden="true">{setup.rh}%</span>
              </div>
              <div className="hw-mix" role="group" aria-labelledby="hw-mix">
                <p id="hw-mix"><b>Nucleator water</b> <span className="mute">(the red knob)</span></p>
                <div className="seg">
                  {MIXES.map(([mix, label]) => <button key={mix} aria-pressed={setup.mix === mix} onClick={() => set({ mix })}>{label}</button>)}
                </div>
              </div>
              <div className="hw-row">
                <button aria-pressed={setup.waterOn} onClick={() => set({ waterOn: !setup.waterOn })}>Water {setup.waterOn ? "on" : "off"}</button>
                <button aria-pressed={setup.airOn} onClick={() => set({ airOn: !setup.airOn })}>Air {setup.airOn ? "on" : "off"}</button>
                <button className="link" onClick={reset}>Start over</button>
              </div>
            </section>

            <section className="panel hw-steps" aria-labelledby="hw-steps">
              <h2 id="hw-steps">From hose to snow, in five steps</h2>
              <div className="hw-row">
                {steps.map(([name], i) => <button key={name} aria-pressed={step === i} onClick={() => setStep(i)}>{i + 1}. {name}</button>)}
              </div>
              <h3>{step + 1}. {steps[step][0]}</h3>
              <p>{steps[step][1]}</p>
              <div className="hw-row">
                <button onClick={() => setStep((step + 4) % 5)} aria-label="Previous step">Back</button>
                <button onClick={() => setStep((step + 1) % 5)} aria-label="Next step">Next</button>
              </div>
            </section>
          </div>
        </div>

        <section className="panel hw-fig" aria-labelledby="hw-close">
          <div>
            <h2 id="hw-close">Close-up: where a drop becomes snow</h2>
            <p className="mute">Inside the spray, hugely magnified. Water drops drift in from the left while ice seeds from the nucleator race past them.</p>
          </div>
          <canvas ref={close} className="hw-close" role="img" aria-label={say.close} />
          <p className="hw-key">
            <span><i className="big" style={tint("#5aa0f5")} />Water drop</span>
            <span><svg viewBox="-7 -7 14 14" aria-hidden="true"><path d="M-5 0H5M-2.5 -4.3L2.5 4.3M-2.5 4.3L2.5 -4.3" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" /></svg>Ice seed</span>
            <span><i className="big" style={tint("linear-gradient(90deg, #fff 55%, #5aa0f5 55%)")} />Drop freezing</span>
            <span><svg viewBox="-7 -7 14 14" aria-hidden="true"><path d="M-6.5 0H6.5M-3.25 -5.6L3.25 5.6M-3.25 5.6L3.25 -5.6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" /><circle r="4.4" fill="#fff" /></svg>Snow grain</span>
          </p>
          <p aria-hidden="true">{say.close}</p>
        </section>

        <section aria-labelledby="hw-myths">
          <h2 id="hw-myths">Three things people get wrong</h2>
          <div className="hw-myths">
            <div className="panel">
              <h3>“It’s below freezing, so I can make snow.”</h3>
              <p className="mute">
                Not always. At {t(toC(30))} and 90% humidity the wet bulb is {t(wetBulbC(toC(30), 90))}: too warm. At {t(toC(34))} and 20%
                humidity it’s {t(wetBulbC(toC(34), 20))}, and it works.
              </p>
            </div>
            <div className="panel">
              <h3>“Colder water is the secret.”</h3>
              <p className="mute">It helps a little: colder water gives drier snow. But how small the drops are and how long they stay in the air matter far more.</p>
            </div>
            <div className="panel">
              <h3>“A bigger compressor means more snow.”</h3>
              <p className="mute">The air only makes the seeds. How much snow you get comes down to how much water you spray.</p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
