import { describe, expect, it } from "vitest";
import { uncovered, type Box } from "./glassCut";

/** Whether the clip path keeps a point: every strip is one rectangle. */
const keeps = (clip: string | null, x: number, y: number) => clip === null || [...clip.matchAll(/M(-?[\d.]+) (-?[\d.]+)H(-?[\d.]+)V(-?[\d.]+)/g)].some(([, l, t, r, b]) => x >= +l && x < +r && y >= +t && y < +b);
const box: Box = { x: 100, y: 50, w: 400, h: 300 };

describe("what is left of a window under glass", () => {
  it("is everything when nothing lies on it", () => { expect(uncovered(box, [])).toBeNull(); expect(uncovered(box, [{ x: 500, y: 50, w: 90, h: 90 }, { x: 0, y: 0, w: 100, h: 400 }])).toBeNull(); });
  it("keeps exactly the points that no cover hides, also where two covers overlap", () => {
    const covers: Box[] = [{ x: 200, y: 100, w: 150, h: 100 }, { x: 300, y: 150, w: 400, h: 90 }, { x: 60, y: 330, w: 120, h: 80 }], clip = uncovered(box, covers);
    for (let x = 101; x < 500; x += 7) for (let y = 51; y < 350; y += 7) expect(keeps(clip, x - box.x, y - box.y), `${x},${y}`).toBe(!covers.some(c => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h));
  });
  it("hides a window that is covered whole", () => { expect(uncovered(box, [{ x: 0, y: -90, w: 900, h: 900 }])).toBe('path("M0 0")'); });
});
