import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import data from "./gun.json";

const ids = data.pieces.map((p) => p.id).sort();

it("puts every piece on the gun in exactly one build step", () => {
  expect(data.steps.flatMap((s) => s.ids).sort()).toEqual(ids);
});

it("has every piece in the model, and a part behind each one", () => {
  const glb = readFileSync(new URL("./gun.glb", import.meta.url));
  const { nodes } = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))) as { nodes: { name?: string }[] };
  const names = nodes.map((n) => n.name);
  for (const p of data.pieces) {
    expect(names).toContain(p.id);
    expect(data.kinds).toHaveProperty(p.kind);
  }
});

it("counts as many of each part as the model shows", () => {
  for (const [kind, k] of Object.entries(data.kinds)) expect(data.pieces.filter((p) => p.kind === kind)).toHaveLength(k.qty);
});
