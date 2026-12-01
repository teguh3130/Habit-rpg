import { describe, it, expect } from "vitest";
import { levelFromTotalXp } from "./index";
describe("levelFromTotalXp", () => {
  it("starts at level 1", () => expect(levelFromTotalXp(0)).toEqual({ level: 1, xpIntoLevel: 0, xpForNext: 100 }));
  it("levels up at 100", () => expect(levelFromTotalXp(100).level).toBe(2));
  it("level 3 at 300", () => expect(levelFromTotalXp(300)).toMatchObject({ level: 3, xpIntoLevel: 0 }));
});
