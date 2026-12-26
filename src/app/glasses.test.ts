import { beforeEach, describe, expect, it, vi } from "vitest";
import manifest from "../../public/models/hardware-manifest.json";
import { ERA_EVENT } from "./eras";

type Glasses = typeof import("./glasses");
let glasses: Glasses;
beforeEach(async () => { localStorage.clear(); vi.resetModules(); glasses = await import("./glasses"); });
const PAGES = [[390, 844], [1024, 768], [1280, 640], [1512, 860], [1920, 970], [2560, 1300]] as const;

describe("the glasses", () => {
  it("arrive on the face, and stay off once the visitor has taken them off", () => {
    glasses.arriveWorn(); expect(glasses.isWorn()).toBe(true);
    glasses.toggleWorn(); expect(glasses.isWorn()).toBe(false);
    glasses.arriveWorn(); expect(glasses.isWorn()).toBe(false);
    glasses.toggleWorn(); expect(glasses.isWorn()).toBe(true);
  });
  it("runs from the stand to the eye without a jump, and in the right order", () => {
    expect(glasses.wearPose(0)).toEqual({ flight: 0, lens: 0, windows: 0, camera: 0 }); expect(glasses.wearPose(1)).toEqual({ flight: 1, lens: 1, windows: 1, camera: 1 });
    for (let t = 0; t < 1; t += .01) for (const key of ["flight", "lens", "windows", "camera"] as const) { const step = glasses.wearPose(t + .01)[key] - glasses.wearPose(t)[key]; expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThan(.09); }
    expect(glasses.wearPose(.5).flight).toBeGreaterThan(glasses.wearPose(.5).lens);
  });
  it("shows the panel at exactly the size its desktop is laid out at, with room for the bar and the button", () => {
    const tan = 2 * Math.tan(14 * Math.PI / 180);
    for (const [w, h] of PAGES) {
      const shown = glasses.wornSize(w, h), { cssWidth, cssHeight } = glasses.panelPixels(w, h);
      expect(glasses.PANEL.width * glasses.wornScale(w, h) / (glasses.wornDistance(w, h) * tan) * h).toBeCloseTo(shown.width, 6);
      // Where the monitors stand, and never shrunk.
      expect(glasses.wornOffset(w, h)[2]).toBe(0); expect(glasses.wornScale(w, h)).toBeGreaterThanOrEqual(1);
      expect(shown.width).toBeLessThan(w); expect((h - shown.height) / 2).toBeGreaterThan(110);
      if (cssWidth === shown.width) expect(cssHeight).toBe(shown.height); else expect(cssWidth).toBeGreaterThan(shown.width);
      // Never closer than the orbit allows (OrbitControls minDistance).
      expect(glasses.wornDistance(w, h)).toBeGreaterThan(3);
    }
    expect(glasses.panelPixels(1512, 860).cssWidth).toBe(glasses.wornSize(1512, 860).width);
  });
  it("matches the panel that Blender exported", () => { const { width, height } = manifest.find(entry => entry.id === "spatial")!.screen; expect(glasses.PANEL).toEqual({ width, height }); });
  it("places a panel seen square on by whole pixels, and leaves every other view to the matrix", () => {
    const quad = (x: number, y: number, tilt = 0) => [[x, y], [x + 1000, y + tilt], [x + 1000, y + 500], [x, y + 500]] as [number, number][];
    expect(glasses.flatPin(1000, 500, quad(255.8, 140.3))).toBe("translate(256px,140px)");
    expect(glasses.flatPin(1000, 500, quad(256, 140, 3))).toBeNull(); expect(glasses.flatPin(990, 500, quad(256, 140))).toBeNull();
  });
  it("names the era event it listens to", () => { expect(ERA_EVENT).toBe("storm-era"); });
});
