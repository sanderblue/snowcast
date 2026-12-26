import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import data from "./gun.json";

/** What the screen shows. The component owns it; the engine moves towards it. */
export interface View {
  sel: string | null;
  /** 0 is together, 1 is fully apart. */
  explode: number;
  /** Build mode: only the pieces up to this step show. Null shows them all. */
  step: number | null;
  flow: boolean;
  spray: boolean;
  cut: boolean;
}
interface Hooks {
  /** A tap on a part, or on nothing. */
  pick: (id: string | null) => void;
  /** The phone took the graphics memory back, which happens to apps left in the background. */
  lost: () => void;
}
interface Piece {
  id: string;
  group: T.Group;
  home: T.Vector3;
  axis: T.Vector3;
  off: T.Vector3;
  label: T.Vector3;
  paint: T.MeshStandardMaterial[];
  caps: T.Mesh[];
  /** How far out along its own axis, 1 to 0, while it slides into place. */
  slide: number;
  step: number;
}

const WATER = 0x5fb0ff, AIR = 0x4ade80;
const THREE_QUARTER = new T.Vector3(0.62, 0.34, 1), FRONT = new T.Vector3(0.28, 0.16, 1);
const { tip, top, low, inlet } = data.at;
const GAUGE_Y = 2.1875;

/** The gauge face: green where the mist should run, red above the washer's maximum. */
function dial() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const turn = (psi: number) => (0.75 + (psi / 5000) * 1.5) * Math.PI;
  const band = (color: string, from: number, to: number) => { g.strokeStyle = color; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 106, turn(from), turn(to)); g.stroke(); };
  g.fillStyle = "#fbfcff";
  g.fillRect(0, 0, 256, 256);
  band("#2fa862", 700, 1500);
  band("#d8381c", 3000, 5000);
  g.fillStyle = g.strokeStyle = "#0c1020";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "600 20px sans-serif";
  for (let psi = 0; psi <= 5000; psi += 250) {
    const a = turn(psi), big = psi % 1000 === 0, r = big ? 90 : 98;
    g.lineWidth = big ? 3 : 1.5;
    g.beginPath();
    g.moveTo(128 + 112 * Math.cos(a), 128 + 112 * Math.sin(a));
    g.lineTo(128 + r * Math.cos(a), 128 + r * Math.sin(a));
    g.stroke();
    if (big) g.fillText(String(psi / 1000), 128 + 72 * Math.cos(a), 128 + 72 * Math.sin(a));
  }
  g.font = "600 15px sans-serif";
  g.fillText("psi × 1,000", 128, 207);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** A flat fan of spray leaving a nozzle, fading out. */
function fan(y: number, degrees: number, color: number) {
  const at: number[] = [], tint: number[] = [], { r, g, b } = new T.Color(color), reach = 9;
  for (let i = 0; i < 24; i++) {
    const [a, z] = [i, i + 1].map((k) => T.MathUtils.degToRad((k / 24 - 0.5) * degrees));
    at.push(0, 0, 0, reach * Math.cos(a), 0, reach * Math.sin(a), reach * Math.cos(z), 0, reach * Math.sin(z));
    tint.push(r, g, b, 0.7, r, g, b, 0, r, g, b, 0);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(tint, 4));
  const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false }));
  m.position.set(tip, y, 0);
  return m;
}

/** Dots that run along the pipes: blue for water, green for air. */
function stream(points: [number, number][], color: number, count: number, size: number) {
  const path = new T.CurvePath<T.Vector3>();
  points.slice(1).forEach((p, i) => path.add(new T.LineCurve3(new T.Vector3(...points[i], 0), new T.Vector3(...p, 0))));
  const dots = new T.InstancedMesh(new T.SphereGeometry(size, 8, 6), new T.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false }), count);
  dots.frustumCulled = false;
  dots.renderOrder = 9;
  const at = new T.Matrix4();
  const move = (t: number) => {
    for (let i = 0; i < count; i++) dots.setMatrixAt(i, at.makeTranslation(path.getPointAt((i / count + t * 0.18) % 1)));
    dots.instanceMatrix.needsUpdate = true;
  };
  return { dots, move };
}

/**
 * Draws the snow gun into `host` and keeps the number labels (its `[data-id]` elements) on their parts. It draws only
 * when something changes. Throws if the device can't do 3D.
 */
export async function startGun(host: HTMLElement, first: View, hooks: Hooks, signal: AbortSignal) {
  const { scene: model } = await new GLTFLoader().loadAsync(new URL("./gun.glb", import.meta.url).href);
  if (signal.aborted) return null;

  const gl = new T.WebGLRenderer({ antialias: true, alpha: true });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2));
  gl.toneMapping = T.ACESFilmicToneMapping;
  gl.localClippingEnabled = true;
  const canvas = gl.domElement;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, 0.5, 300), ctl = new OrbitControls(cam, canvas);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  ctl.enableDamping = !still;
  ctl.dampingFactor = 0.14;
  // Pinching zooms in on what is between the fingers.
  ctl.zoomToCursor = true;
  ctl.minDistance = 4;
  ctl.maxDistance = 140;
  const pmrem = new T.PMREMGenerator(gl), room = new RoomEnvironment();
  const surroundings = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  scene.environment = surroundings.texture;
  scene.environmentIntensity = 0.8;
  const lamp = new T.DirectionalLight(0xffffff, 1.6);
  lamp.position.set(-3, 5, 4);
  cam.add(lamp);
  scene.add(cam, model);

  // The front half is hidden when cut open. The inside of a solid seen past the cut is painted flat, as a cut face.
  const plane = new T.Plane(new T.Vector3(0, 0, -1), 0);
  const pieces: Piece[] = data.pieces.map((p) => {
    const group = model.getObjectByName(p.id) as T.Group;
    const meshes = group.children.filter((o): o is T.Mesh => o instanceof T.Mesh);
    const paint: T.MeshStandardMaterial[] = [];
    const caps = meshes.map((m) => {
      const mat = (m.material as T.MeshStandardMaterial).clone();
      m.material = mat;
      m.userData.id = p.id;
      mat.userData.color = mat.color.clone();
      paint.push(mat);
      const cap = new T.Mesh(m.geometry, new T.MeshBasicMaterial({ color: mat.color.clone().lerp(new T.Color(0xffffff), 0.35), side: T.BackSide, clippingPlanes: [plane], toneMapped: false }));
      cap.scale.copy(m.scale);
      cap.visible = false;
      return cap;
    });
    group.add(...caps);
    return {
      id: p.id, group, home: group.position.clone(), axis: new T.Vector3(...p.axis), off: new T.Vector3(p.off[0], p.off[1], 0),
      label: new T.Vector3(...p.label), paint, caps, slide: 0, step: data.steps.findIndex((s) => s.ids.includes(p.id)),
    };
  });
  const solids = pieces.flatMap((p) => p.group.children.filter((o) => o.userData.id));
  const targets = [...solids, ...pieces.flatMap((p) => p.caps)];

  const face = new T.Mesh(new T.CircleGeometry(1.19, 48), new T.MeshBasicMaterial({ map: dial(), toneMapped: false }));
  face.position.set(0, GAUGE_Y, 0.51);
  // The needle rests at zero.
  const needle = new T.Mesh(new T.BoxGeometry(0.05, 1, 0.02).translate(0, 0.36, 0), new T.MeshBasicMaterial({ color: 0xc22a12 }));
  needle.position.set(0, GAUGE_Y, 0.55);
  needle.rotation.z = T.MathUtils.degToRad(135);
  const gauge = pieces.find((p) => p.id === "gauge")!;
  gauge.group.add(face, needle);
  // Below the dial, so the label doesn't hide the reading.
  gauge.label.y = GAUGE_Y - 1.5;

  const spray = new T.Group(), flow = new T.Group();
  spray.add(fan(top, 40, WATER), fan(low, 40, WATER), fan(0, 65, AIR));
  const streams = [
    stream([[-5.5, inlet], [0, inlet], [0, low], [tip, low]], WATER, 22, 0.08),
    stream([[0, low], [0, top], [tip, top]], WATER, 17, 0.08),
    stream([[0, inlet], [0, 0.05]], WATER, 12, 0.05),
    stream([[-6, 0], [tip, 0]], AIR, 24, 0.08),
  ];
  flow.add(...streams.map((s) => s.dots));
  scene.add(spray, flow);

  const tags = new Map([...host.querySelectorAll<HTMLElement>("[data-id]")].map((el) => [el.dataset.id!, el]));
  let view = first, apart = first.explode, raf = 0, last = 0, clock = 0;
  /** The part last zoomed in on, and which way up the screen was. */
  let near: string | undefined, wide = innerWidth > innerHeight;
  let glide: { t: number; eye: T.Vector3; aim: T.Vector3; toEye: T.Vector3; toAim: T.Vector3 } | null = null;

  const shown = (p: Piece) => view.step === null || p.step <= view.step;
  const isNew = (p: Piece) => view.step !== null && p.step === view.step;
  const together = () => view.step !== null || view.explode === 0;
  const place = (p: Piece, spread: number, slide: number) =>
    p.group.position.copy(p.home).addScaledVector(p.off, view.step === null ? spread : 0).addScaledVector(p.axis, slide * 2.4);

  /** Turns and moves the camera until the pieces fill the screen, measured where they will end up. */
  function frame(only?: string, direction?: T.Vector3, now = false) {
    near = only;
    const box = new T.Box3(), one = new T.Box3();
    for (const p of pieces) {
      if (only ? p.id !== only : !shown(p)) continue;
      place(p, view.explode, 0);
      p.group.updateMatrixWorld(true);
      for (const m of p.group.children as T.Mesh[]) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        box.union(one.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld));
      }
    }
    if (box.isEmpty()) return;
    if (view.spray && !only) box.expandByPoint(new T.Vector3(7, 0, 0));
    const aim = box.getCenter(new T.Vector3());
    const back = (direction?.clone() ?? cam.position.clone().sub(ctl.target)).normalize();
    const right = new T.Vector3(0, 1, 0).cross(back).normalize(), up = back.clone().cross(right);
    // Room for the round labels, and for a single part to be seen among its neighbors.
    const fill = only ? 0.5 : 0.92, tan = Math.tan(T.MathUtils.degToRad(cam.fov / 2)) * fill;
    // The card below may have just changed height, before the camera has heard about it.
    const aspect = host.clientWidth / host.clientHeight;
    let away = ctl.minDistance;
    for (let i = 0; i < 8; i++) {
      const corner = new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(aim);
      away = Math.max(away, corner.dot(back) + Math.max(Math.abs(corner.dot(up)), Math.abs(corner.dot(right)) / aspect) / tan);
    }
    const toEye = aim.clone().addScaledVector(back, away);
    if (now || still) {
      glide = null;
      cam.position.copy(toEye);
      ctl.target.copy(aim);
    } else glide = { t: 0, eye: cam.position.clone(), aim: ctl.target.clone(), toEye, toAim: aim };
    draw();
  }

  function paint() {
    for (const p of pieces) {
      const on = p.id === view.sel || isNew(p), cut = view.cut && p.id !== "gauge";
      p.group.visible = shown(p);
      for (const m of p.paint) {
        if (on) m.color.set(0x3f9bff); else m.color.copy(m.userData.color as T.Color);
        m.emissive.set(on ? 0x0b3f8f : 0);
        const planes = cut ? [plane] : null;
        if (!!m.clippingPlanes !== cut) { m.clippingPlanes = planes; m.needsUpdate = true; }
      }
      for (const c of p.caps) c.visible = cut;
    }
    spray.visible = view.spray && together() && view.step === null;
    flow.visible = view.flow && together() && view.step === null;
    draw();
  }

  const spot = new T.Vector3();
  /** Where a piece's label sits on screen, in pixels, or null when it isn't showing. Taken apart, it floats above, so it doesn't hide small parts. */
  function pin(p: Piece) {
    if (!shown(p)) return null;
    p.group.localToWorld(spot.copy(p.label)).project(cam);
    return spot.z > 1 ? null : { x: ((spot.x + 1) / 2) * host.clientWidth, y: ((1 - spot.y) / 2) * host.clientHeight - (view.step === null ? 20 * apart : 0) };
  }

  function tick(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const ease = still ? 1 : 1 - Math.exp(-9 * dt);
    let busy = false;
    apart += (view.explode - apart) * ease;
    if (Math.abs(view.explode - apart) < 0.001) apart = view.explode; else busy = true;
    for (const p of pieces) {
      p.slide = still || p.slide < 0.002 ? 0 : p.slide * (1 - ease * 0.6);
      if (p.slide) busy = true;
      place(p, apart, p.slide);
    }
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / 0.55);
      const k = 1 - (1 - glide.t) ** 3;
      cam.position.lerpVectors(glide.eye, glide.toEye, k);
      ctl.target.lerpVectors(glide.aim, glide.toAim, k);
      if (glide.t === 1) glide = null; else busy = true;
    }
    if (ctl.update()) busy = true;
    if (flow.visible) {
      if (!still) { clock += dt; busy = true; }
      for (const s of streams) s.move(clock);
    }
    gl.render(scene, cam);
    for (const p of pieces) {
      const el = tags.get(p.id), at = pin(p);
      if (!el) continue;
      el.hidden = !at;
      if (!at) continue;
      // The chosen part's label carries its name, so it is kept clear of the screen's edges.
      const half = el.offsetWidth / 2 + 4;
      const x = p.id === view.sel ? Math.max(half, Math.min(host.clientWidth - half, at.x)) : at.x;
      el.style.transform = `translate(${x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
    if (busy) draw();
  }
  function draw() {
    if (raf) return;
    raf = requestAnimationFrame(tick);
  }

  /** The piece under a finger: a label right there, else the solid part, else the nearest label within reach. */
  function under(x: number, y: number) {
    let close = null as string | null, gap = 30;
    if (!host.classList.contains("bare"))
      for (const p of pieces) {
        const at = pin(p), d = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
        if (d < gap) { gap = d; close = p.id; }
      }
    if (gap < 15) return close;
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2((x / host.clientWidth) * 2 - 1, 1 - (y / host.clientHeight) * 2), cam);
    // Cut open, a solid's own surface is only its outside, so the painted cut faces count too.
    const hit = ray.intersectObjects(targets, false).find((h) => h.object.visible && h.object.parent!.visible && !(view.cut && h.object.parent!.name !== "gauge" && h.point.z > 0));
    return hit?.object.parent!.name ?? close;
  }

  // A tap is one finger that hardly moves. A second finger makes it a pinch.
  let down: { x: number; y: number; id: number } | null = null, before = { id: null as string | null, at: 0, x: 0, y: 0 };
  canvas.addEventListener("pointerdown", (e) => {
    glide = null;
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  });
  canvas.addEventListener("pointercancel", () => { down = null; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || down.id !== e.pointerId || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) return;
    down = null;
    // The first tap opens the part's card, which moves the model, so a second tap goes by the finger, not the part.
    if (before.id && e.timeStamp - before.at < 350 && Math.hypot(e.clientX - before.x, e.clientY - before.y) < 30) {
      frame(before.id);
      before.id = null;
      return;
    }
    const box = canvas.getBoundingClientRect(), id = under(e.clientX - box.left, e.clientY - box.top);
    before = { id, at: e.timeStamp, x: e.clientX, y: e.clientY };
    hooks.pick(id);
  });
  ctl.addEventListener("change", draw);
  canvas.addEventListener("webglcontextlost", hooks.lost);

  const fit = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const turned = wide !== innerWidth > innerHeight;
    wide = innerWidth > innerHeight;
    gl.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    // Drawn at once: a resized canvas is blank until the next frame.
    cancelAnimationFrame(raf);
    tick(performance.now());
    if (turned) frame(near);
  };
  const sizes = new ResizeObserver(fit);
  fit();
  paint();
  frame(undefined, THREE_QUARTER, true);
  sizes.observe(host);

  return {
    set(next: View) {
      const was = view;
      view = next;
      if (next.step !== was.step) {
        for (const p of pieces) p.slide = isNew(p) ? 1 : 0;
        apart = next.explode;
      }
      paint();
      if (next.cut && !was.cut) frame(undefined, FRONT);
      else if (next.step !== was.step || next.explode !== was.explode || next.spray !== was.spray) frame();
    },
    focus: (id: string) => frame(id),
    reset: () => frame(undefined, THREE_QUARTER),
    stop() {
      cancelAnimationFrame(raf);
      raf = -1;
      sizes.disconnect();
      canvas.removeEventListener("webglcontextlost", hooks.lost);
      ctl.dispose();
      scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.geometry.dispose();
        (o.material as T.Material).dispose();
      });
      face.material.map?.dispose();
      surroundings.dispose();
      gl.dispose();
      gl.forceContextLoss();
      canvas.remove();
    },
  };
}
export type Gun = NonNullable<Awaited<ReturnType<typeof startGun>>>;
