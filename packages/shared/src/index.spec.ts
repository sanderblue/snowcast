import { describe, expect, it } from 'vitest';
import { coldHoursPerDay, findWindows, quality, SNOW_LINE_C, toC, wetBulbC } from './index.js';

describe('wetBulbC', () => {
  it('matches the published Stull example (20°C, 50% → 13.7°C)', () => {
    expect(wetBulbC(20, 50)).toBeCloseTo(13.7, 1);
  });
  it('makes dry air snowable and humid air not, at the same temperature', () => {
    expect(wetBulbC(toC(30), 40)).toBeLessThan(SNOW_LINE_C);
    expect(wetBulbC(toC(30), 90)).toBeGreaterThan(SNOW_LINE_C);
  });
});

describe('quality', () => {
  it('puts band edges in the colder band', () => {
    expect(quality(toC(20))).toBe(0);
    expect(quality(toC(24))).toBe(1);
    expect(quality(toC(28))).toBe(2);
    expect(quality(toC(28.4))).toBe(2); // shows as 28°
    expect(quality(toC(28.5))).toBe(3); // shows as 29°
  });
});

describe('findWindows', () => {
  const h = (f: number) => ({ wbC: toC(f) });
  it('finds runs, their coldest point, and an open-ended last run', () => {
    const w = findWindows([30, 27, 18, 29, 26, 25].map(h));
    expect(w.map(({ start, end, open }) => [start, end, open])).toEqual([
      [1, 3, false],
      [4, 6, true],
    ]);
    expect(w[0].q).toBe(0);
    expect(w[1].hours).toBe(2);
  });
  it('starts at `from`, cutting a run that began earlier', () => {
    expect(findWindows([20, 20, 20, 30].map(h), 1)[0]).toMatchObject({ start: 1, end: 3 });
  });
  it('returns nothing when it never gets cold', () => {
    expect(findWindows([40, 35].map(h))).toEqual([]);
  });
});

describe('coldHoursPerDay', () => {
  it('counts cold hours per date and skips missing readings', () => {
    const r = coldHoursPerDay(
      ['2026-01-01T00:00', '2026-01-01T01:00', '2026-01-02T00:00', '2026-01-02T01:00'],
      [-10, 5, null, -10],
      [50, 50, 50, 50],
    );
    expect(r).toEqual({ start: '2026-01-01', hours: [1, 1] });
  });
});
