import { expect, it, vi } from "vitest";
import { LIMITS, mistPsi, pageLink, parts, pickMist, seedSize, snowPerHour, verdict } from "./kit";

it("matches the worked-out design for a 1.1 GPM washer and a 4.3 CFM compressor", () => {
  const g = { gpm: 1.1, psi: 3000, cfm: 4.3 };
  expect(pickMist(g)).toEqual([1, 1]);
  expect(mistPsi(1.1, [1, 1])).toBeCloseTo(1040, -1);
  expect(seedSize(4.3)).toBe(4);
  expect(snowPerHour(1.1, 1)).toBeCloseTo(15, 0);
  expect(parts(g).find((p) => p.id === "tees")?.qty).toBe(4);
  expect(verdict(g).ok).toBe(true);
});

it("keeps every accepted washer at a pressure that makes fine mist and that the washer can reach", () => {
  for (let gpm = LIMITS.gpm[0]; gpm <= LIMITS.gpm[1] + 1e-9; gpm += 0.05)
    for (let psi = LIMITS.psi[0]; psi <= LIMITS.psi[1]; psi += 100) {
      const p = mistPsi(gpm, pickMist({ gpm, psi, cfm: 5 }));
      expect(p, `${gpm.toFixed(2)} GPM, ${psi} psi`).toBeGreaterThanOrEqual(600);
      expect(p, `${gpm.toFixed(2)} GPM, ${psi} psi`).toBeLessThanOrEqual(Math.min(1500, psi * 0.9));
    }
});

it("turns away gear the design can't run safely or usefully", () => {
  const ok = { gpm: 2, psi: 3000, cfm: 5 };
  for (const bad of [{ psi: 4000 }, { psi: 1000 }, { gpm: 4 }, { gpm: 0.5 }, { cfm: 1 }]) expect(verdict({ ...ok, ...bad }).ok).toBe(false);
});

it("links pages from the site's root, under the folder the site is hosted in", () => {
  expect([pageLink(""), pageLink("build")]).toEqual(["/", "/build.html"]);
  vi.stubEnv("BASE_PATH", "/snowcast");
  expect([pageLink(""), pageLink("build")]).toEqual(["/snowcast/", "/snowcast/build.html"]);
  vi.unstubAllEnvs();
});
