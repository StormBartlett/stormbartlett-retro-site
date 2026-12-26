import { describe, expect, it } from "vitest";
import { movingResolution } from "./AdaptiveResolution";

describe("adaptive resolution while the camera moves", () => {
  const run = (ms: number, count = 24) => Array<number>(count).fill(ms);
  it("keeps the ratio at 60, 50 and 40 fps, and until there is enough evidence", () => {
    for (const ms of [16.7, 20, 25]) expect(movingResolution(run(ms), 2, 2)).toBe(2);
    expect(movingResolution(run(60, 23), 2, 2)).toBe(2);
    // A few dropped frames are not a slow machine.
    expect(movingResolution([...run(16.7, 16), ...run(120, 8)], 2, 2)).toBe(2);
  });
  it("steps down once per slow run and stops at one pixel per point", () => {
    expect([2, 1.5, 1.25, 1].map(ratio => movingResolution(run(40), ratio, 2))).toEqual([1.5, 1.25, 1, 1]);
  });
  it("climbs back when there is room, never past the screen's own ratio", () => {
    expect([1, 1.25, 1.5, 2].map(ratio => movingResolution(run(8), ratio, 2))).toEqual([1.25, 1.5, 2, 2]);
    expect(movingResolution(run(8), 1.5, 1.5)).toBe(1.5);
  });
});
