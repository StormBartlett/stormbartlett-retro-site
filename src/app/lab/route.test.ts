import { describe, expect, it } from "vitest";
import { GENERATIONS, search, stops } from "./optimizer";

describe("Gene Lab", () => {
  it("uses the same stops but separate populations on each thread", () => {
    const map = stops(357);
    expect(stops(357)).toEqual(map);
    expect(search(map, 4)().order).not.toEqual(search(map, 5)().order);
  });
  it("keeps valid closed tours and never loses a better solution", () => {
    for (const seed of [0, 3, 1337]) {
      const map = stops(seed), step = search(map, seed + 10);
      const first = step();
      let last = first;
      for (let i = 2; i <= GENERATIONS; i++) {
        const result = step();
        expect(result.generation).toBe(i);
        expect(result.tried).toBeGreaterThan(last.tried);
        expect(result.distance).toBeLessThanOrEqual(last.distance);
        expect([...result.order].sort((a,b)=>a-b)).toEqual(map.map((_,i)=>i));
        last = result;
      }
      expect(last.distance).toBeLessThan(first.distance * .7);
    }
  });
});
