import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bendDesktop, bentCoordinates, deskToView, flatten, glassOutline, pieceMatrix, viewToDesk, STRIPS, type Panel, type View } from "./curvedScreen";
import { createLocalCoordinateMetrics } from "./desktopCoordinates";
import { hardwareProfile } from "./hardwareProfiles";
import { screenFor } from "./hardwareScene";

const screen = screenFor(hardwareProfile("rgb"));
const panel: Panel = { center: screen.position, arc: screen.arc, height: screen.height, curvature: 1 / screen.curve!.radius, cssWidth: screen.cssWidth, cssHeight: screen.cssHeight };
const flat: Panel = { ...panel, curvature: 0 };
function viewFrom(yaw: number, pitch: number, distance: number): View {
  const camera = new THREE.PerspectiveCamera(28, 1.6, .1, 100), target = new THREE.Vector3(...screen.position);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(distance).add(target);
  camera.lookAt(target); camera.updateMatrixWorld();
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return { matrix: matrix.elements, inverse: matrix.clone().invert().elements, eye: camera.position.toArray(), width: 1440, height: 900 };
}
const orbits = [-.9, -.4, 0, .13, .6, 1].flatMap(yaw => [.02, .26, .7].flatMap(pitch => [4, 7, 11].map(distance => viewFrom(yaw, pitch, distance))));
const through = (columns: number[][], x: number, y: number) => {
  const [a, b, c] = columns, w = a[2] * x + b[2] * y + c[2];
  return [(a[0] * x + b[0] * y + c[0]) / w, (a[1] * x + b[1] * y + c[1]) / w];
};

describe("the desktop on curved glass", () => {
  it("finds the desktop point under the pointer from every orbit", () => {
    for (const view of orbits) for (const surface of [panel, flat]) for (const x of [0, 200, 740, 1400]) for (const y of [0, 300, 600]) {
      const point = viewToDesk(...deskToView(x, y, surface, view), surface, view);
      expect(point.x).toBeCloseTo(x, 4); expect(point.y).toBeCloseTo(y, 4);
    }
  });

  it("puts the middle of a small piece on the glass and keeps a wide window close to it", () => {
    for (const view of [-.4, 0, .13, .4].flatMap(yaw => [.02, .26].flatMap(pitch => [7, 11].map(distance => viewFrom(yaw, pitch, distance))))) for (const [w, tolerance] of [[96, 1], [620, 16]] as const) for (const x of [0, 400, 1479 - w]) {
      const matrix = pieceMatrix({ x, y: 100, w, h: 80 }, panel, view);
      if (!matrix) continue;
      const start = deskToView(x, 140, panel, view), end = deskToView(x + w, 140, panel, view), zoom = Math.hypot(end[0] - start[0], end[1] - start[1]) / w;
      for (const u of [0, .5, 1]) {
        // The piece is drawn from its own layout box, so its matrix gives offsets from there.
        const [px, py] = through(matrix, u * w, 40), glass = deskToView(x + u * w, 140, panel, view);
        expect(Math.hypot(px + x - glass[0], py + 100 - glass[1]) / Math.max(1, zoom)).toBeLessThan(tolerance);
      }
    }
  });

  it("really bends: the top edge is no straight line, and is one again on flat glass", () => {
    const view = viewFrom(0, .26, 10.4), sag = (surface: Panel) => { const [left, middle, right] = [0, .5, 1].map(u => deskToView(u * surface.cssWidth, 0, surface, view)); return Math.abs(middle[1] - (left[1] + right[1]) / 2); };
    expect(sag(panel)).toBeGreaterThan(8); expect(sag(flat)).toBeLessThan(.001);
  });

  it("drops what faces away, and outlines only the side of the glass that can be seen", () => {
    const side = viewFrom(1.35, .1, 7);
    expect(pieceMatrix({ x: 1380, y: 0, w: 90, h: 90 }, panel, side)).toBeNull(); expect(pieceMatrix({ x: 10, y: 0, w: 90, h: 90 }, panel, side)).not.toBeNull();
    expect(glassOutline(panel, side).length).toBeLessThan(66); expect(glassOutline(panel, viewFrom(0, .2, 9))).toHaveLength(66);
    // The far half can still be seen from beside the monitor, and nothing of it from the back.
    expect(glassOutline(panel, viewFrom(-1.62, .3, 7)).length).toBeGreaterThan(10); expect(glassOutline(panel, viewFrom(Math.PI, .1, 7))).toEqual([]);
  });

  describe("in the page", () => {
    beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); });
    afterEach(() => { document.body.innerHTML = ""; vi.unstubAllGlobals(); });
    it("lays out strips, menus, icons and windows, leaves nested parts alone and cleans up after itself", () => {
      document.body.innerHTML = `<div id="frame"><div class="storm-desktop"><header class="menubar"><nav class="menubar-left"><div class="menu"></div></nav></header>
        <main class="desktop"><button class="desktop-icon"></button><section class="window"><div class="menu"></div></section><nav class="desktop-dock"><button></button></nav></main></div></div>`;
      const frame = document.querySelector<HTMLElement>("#frame")!, bend = bendDesktop(frame), view = viewFrom(.1, .2, 8), canvas = document.createElement("canvas");
      bend.draw(panel, view, canvas);
      expect(frame.querySelectorAll(".bend-strip")).toHaveLength(3 * STRIPS);
      for (const selector of [".menubar .menu", ".desktop-icon", ".window", ".desktop-dock>button"]) expect(frame.querySelector<HTMLElement>(selector)!.style.transform).toMatch(/^matrix3d/);
      expect(frame.querySelector<HTMLElement>(".window .menu")!.style.transform).toBe(""); expect(frame.querySelector<HTMLElement>(".desktop")!.style.transform).toBe("");
      const [x, y] = deskToView(900, 200, panel, view), desktop = frame.querySelector<HTMLElement>(".desktop")!;
      expect(createLocalCoordinateMetrics(desktop).clientToLocal(x, y).x).toBeCloseTo(900, 3);
      expect(bentCoordinates(frame.querySelector<HTMLElement>(".window")!)).toBeNull();
      // The frozen copy a change of generation lays over the desktop is one flat piece, and never counts as the live one.
      const ghost = document.createElement("div"); ghost.className = "era-ghost"; ghost.innerHTML = '<div class="storm-desktop" data-ghost="laptop"><main class="desktop"><button class="desktop-icon"></button></main></div>';
      frame.append(ghost); const other = bendDesktop(frame); other.draw(panel, view, canvas);
      expect(ghost.style.transform).toMatch(/^matrix3d/); expect(ghost.querySelector<HTMLElement>(".desktop-icon")!.style.transform).toBe(""); expect(ghost.querySelector(".bend-strip")).toBeNull();
      other.release(); ghost.remove();
      const copy = frame.cloneNode(true) as HTMLElement; flatten(copy); expect(copy.innerHTML).not.toContain("matrix3d");
      bend.release();
      expect(frame.innerHTML).not.toContain("matrix3d"); expect(frame.querySelector(".bend-strips")).toBeNull(); expect(bentCoordinates(desktop)).toBeNull();
    });
  });
});
