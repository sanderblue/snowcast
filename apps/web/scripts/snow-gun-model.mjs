// Turns docs/snow-gun-3d.html, the one source for the design, into what the app's 3D screens load: a light model and
// the part data. Run it after changing that page: node scripts/snow-gun-model.mjs
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { ADDITION, Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";

const here = new URL(".", import.meta.url);
const page = readFileSync(new URL("../../../docs/snow-gun-3d.html", here), "utf8");
function between(a, b) {
  const i = page.indexOf(a), j = page.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error(`The design page no longer has "${a}" … "${b}"`);
  return page.slice(i, j);
}
/** Phones don't need the page's full smoothness: fewer sides around each part and coarser threads. */
function lighter(src, from, to) {
  if (!src.includes(from)) throw new Error(`The design page no longer has "${from}"`);
  return src.replace(from, to);
}
let shapes = between("const V=(x=0", "/* ---------- Scene");
shapes = lighter(shapes, "{N=84,", "{N=36,");
shapes = lighter(shapes, "tpi*6)", "tpi*3)");
shapes = lighter(shapes, "new H,170,.018,7", "new H,84,.018,5");

const { PARTS, EXTRA, I, STEPS, Y, X, NL } = new Function(
  "T", "toCreasedNormals", "Brush", "Evaluator", "ADDITION", "SUBTRACTION", "matchMedia",
  `const ${between("Z='https", ",usd=")};${between("const NPT=", "const S={")}${shapes};return {PARTS,EXTRA,I,STEPS,Y,X,NL}`,
)(T, toCreasedNormals, Brush, Evaluator, ADDITION, SUBTRACTION, () => ({ matches: true }));

/** Small whole numbers instead of decimals, a quarter of the size. Every part fits in 8 inches either way. */
const REACH = 8;
const packed = new Map();
function pack(geo) {
  if (packed.has(geo)) return packed.get(geo);
  const g = new T.BufferGeometry();
  const src = geo.index ? geo.toNonIndexed() : geo;
  src.normalizeNormals();
  for (const [name, max] of [["position", REACH], ["normal", 1]]) {
    const small = Int16Array.from(src.attributes[name].array, (v) => {
      if (Math.abs(v) > max * 1.0001) throw new Error(`${name} ${v} does not fit in ${max}`);
      return Math.round(Math.max(-1, Math.min(1, v / max)) * 32767);
    });
    g.setAttribute(name, new T.BufferAttribute(small, 3, true));
  }
  const out = mergeVertices(g, 0);
  packed.set(geo, out);
  return out;
}

const scene = new T.Scene();
let triangles = 0;
for (const [id, , pos, turn, , , , meshes] of I) {
  const g = new T.Group();
  g.name = id;
  g.position.copy(pos);
  g.quaternion.copy(turn);
  for (const [geo, color] of meshes) {
    const soft = [0x20242c, 0x2a2e38, 0x7fb51f].includes(color);
    const m = new T.Mesh(pack(geo), new T.MeshStandardMaterial({ color, metalness: soft ? 0 : 0.88, roughness: soft ? 0.62 : 0.32 }));
    m.scale.setScalar(REACH);
    triangles += m.geometry.index.count / 3;
    g.add(m);
  }
  scene.add(g);
}

// The exporter expects a browser's FileReader.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); });
  }
};
const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));

const NAMES = {
  mist1: "Mist nozzle, upper", mist2: "Mist nozzle, lower",
  streetA: "Street tee, upper", streetB: "Street tee, water inlet", streetC: "Street tee, mixing",
};
const round = (v) => v.toArray().map((x) => +x.toFixed(4));
const data = {
  kinds: Object.fromEntries(Object.entries(PARTS).map(([key, p]) => [key, {
    n: p.n, name: p.name, spec: p.spec, qty: p.qty, cost: p.price * (p.pack ? 1 : p.qty), pack: p.pack ?? "", rated: p.psi,
    does: p.does, fit: p.fit, ask: p.ask ?? "", sku: p.sku, url: p.url,
  }])),
  extras: EXTRA.map(([name, does, cost, number, sku, url, ask]) => ({
    name, does, cost, sku: sku ?? `McMaster-Carr ${number}`, url: url ?? `https://www.mcmaster.com/${number}/`, ask: ask ?? "",
  })),
  pieces: I.map(([id, kind, , , axis, off, label]) => ({ id, kind, name: NAMES[id] ?? PARTS[kind].name, axis: round(axis), off, label: round(label) })),
  steps: STEPS.map(([ids, text]) => ({ ids, text })),
  /** Heights of the inlets and nozzles, for drawing water, air and spray. */
  at: Object.fromEntries(Object.entries({ tip: X.noz + NL, top: Y.top, low: Y.A, inlet: Y.B }).map(([k, v]) => [k, +v.toFixed(4)])),
};

const out = new URL("../src/components/gun/", here);
writeFileSync(new URL("gun.glb", out), glb);
writeFileSync(new URL("gun.json", out), JSON.stringify(data, null, 1) + "\n");
console.log(`${data.pieces.length} pieces, ${triangles.toLocaleString("en-US")} triangles, ${Math.round(glb.length / 1024)} KB`);
