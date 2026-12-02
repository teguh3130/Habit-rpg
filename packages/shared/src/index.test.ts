import { describe, it, expect } from "vitest";
import { levelFromTotalXp, totalXpForLevel } from "./index";

describe("levelFromTotalXp", () => {
  it("starts at level 1", () => expect(levelFromTotalXp(0)).toMatchObject({ level: 1, xpIntoLevel: 0, xpForNext: 100, progress: 0 }));
  it.each([
    [99, 1, 99, 100], [100, 2, 0, 200], [299, 2, 199, 200], [300, 3, 0, 300],
    [599, 3, 299, 300], [600, 4, 0, 400], [999, 4, 399, 400], [1000, 5, 0, 500],
  ])("xp %i -> level %i (%i/%i)", (xp, level, into, span) => {
    expect(levelFromTotalXp(xp)).toMatchObject({ level, xpIntoLevel: into, xpForNext: span });
  });
  it("reports fractional progress", () => expect(levelFromTotalXp(150).progress).toBeCloseTo(0.25));
  it("treats invalid input as 0", () => {
    for (const bad of [-5, NaN, -Infinity, Infinity]) expect(levelFromTotalXp(bad).level).toBe(1);
  });
  it("floors fractional XP", () => expect(levelFromTotalXp(99.9).level).toBe(1));
  it("is exact for every level boundary up to level 2000", () => {
    for (let l = 1; l <= 2000; l++) {
      const start = totalXpForLevel(l);
      expect(levelFromTotalXp(start).level).toBe(l);
      if (start > 0) expect(levelFromTotalXp(start - 1).level).toBe(l - 1);
    }
  });
  it("matches the iterative definition", () => {
    let level = 1, remaining = 0;
    for (let xp = 0; xp < 20000; xp++) {
      const s = levelFromTotalXp(xp);
      expect([s.level, s.xpIntoLevel]).toEqual([level, remaining]);
      remaining++;
      if (remaining >= 100 * level) { remaining = 0; level++; }
    }
  });
});
