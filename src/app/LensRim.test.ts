import { describe, expect, it } from "vitest";
import { framePath } from "./LensRim";

describe("the frame seen from inside", () => {
  for (const [w, h] of [[1440, 900], [1024, 768], [2560, 1080], [390, 844], [844, 390]]) it(`${w}x${h}: stays on the page and close to its edge`, () => {
    const numbers = framePath(w, h).match(/-?[\d.]+/g)!.map(Number), xs = numbers.filter((_, i) => i % 2 === 0), ys = numbers.filter((_, i) => i % 2);
    expect(numbers.every(Number.isFinite)).toBe(true);
    expect(Math.min(...xs)).toBeGreaterThan(0); expect(Math.max(...xs)).toBeLessThan(w); expect(Math.min(...ys)).toBeGreaterThan(0); expect(Math.max(...ys)).toBeLessThan(h);
    expect(Math.min(...xs)).toBeLessThan(13); expect(Math.min(...ys)).toBeLessThan(13);
  });
});
