import { describe, expect, it } from "@jest/globals";
import { covered } from "@/lib/player/coverage";

describe("covered", () => {
  it("counts overlapping and repeated ranges once", () => {
    expect(covered([[0, 10], [5, 15], [5, 15], [20, 25]])).toBe(20);
  });
  it("is zero without ranges", () => {
    expect(covered([])).toBe(0);
  });
});
