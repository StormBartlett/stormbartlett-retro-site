import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { airTransform, follow, hang, inUse, onPlane, POSE, project, reach, roomFor, sideBySide, tagPlace, type AirView, type Point, type Room } from "./air";
import { FIGURE_POINTS, figureLine, FIGURES, layCord } from "./cord";
import { CAMERA_FOV } from "./deskView";

/** An eye somewhere round the middle of the view, looking at it, as the scene hands it over. */
function viewFrom(w: number, h: number, angle = 0, away = 1): AirView {
  const D = reach(h) * away, camera = new THREE.PerspectiveCamera(CAMERA_FOV, w / h, 1, 1e5);
  camera.position.set(Math.sin(angle) * D, 0, Math.cos(angle) * D); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(new THREE.Matrix4().makeScale(1, -1, 1));
  return { matrix: matrix.elements, eye: camera.position.toArray() as Point, focal: reach(h), width: w, height: h };
}
const PAGES = [[1920, 970], [1512, 860], [1280, 720], [1024, 768], [390, 844]] as const, WINDOWS = [{ id: "a", w: 560, h: 420 }, { id: "b", w: 420, h: 350 }, { id: "c", w: 400, h: 190 }, { id: "d", w: 360, h: 300 }];
const sheets = (room: Room, n: number) => WINDOWS.slice(0, n).map(({ id, w, h }) => ({ id, w: Math.min(w, room.stage.w), h: Math.min(h, room.stage.h) }));
const corners = (x: number, y: number, z: number, w: number, h: number, view: AirView) => [project([x - w / 2, y - h / 2, z], view)!, project([x + w / 2, y + h / 2, z], view)!];

describe("hanging things in the air", () => {
  it("shows a thing where it was hung, at every depth, and finds the way back", () => {
    const view = viewFrom(1512, 860);
    for (const z of [0, -400, 160]) { const [x, y, k] = project(hang(300, 200, z, 1512, 860), view)!; expect(x).toBeCloseTo(300, 4); expect(y).toBeCloseTo(200, 4); expect(k).toBeCloseTo(reach(860) / (reach(860) - z), 5); }
    const turned = viewFrom(1512, 860, .5), [px, py] = project([120, -80, 30], turned)!, [x, y] = onPlane(px, py, 30, turned); expect(x).toBeCloseTo(120, 4); expect(y).toBeCloseTo(-80, 4);
    expect(project([0, 0, reach(860) + 5], view)).toBeNull();
  });
  it("draws the window in use sharp: a move by whole pixels, and a matrix only once the eye moves", () => {
    for (const [w, h] of PAGES) { const room = roomFor(w, h, 12), [sheet] = sheets(room, 1), [pose] = inUse([sheet], room); expect(airTransform(sheet.w, sheet.h, pose, viewFrom(w, h))).toMatch(/^translate\(-?\d+px,-?\d+px\)$/); expect(airTransform(sheet.w, sheet.h, pose, viewFrom(w, h, .3))).toMatch(/^matrix3d/); }
    // Further away but square to the eye it is only scaled, which the browser also draws sharp.
    expect(airTransform(80, 60, { ...POSE, z: -200 }, viewFrom(1512, 860), .5, 0)).toMatch(/^matrix\(/);
    expect(airTransform(80, 60, POSE, viewFrom(1512, 860, Math.PI))).toBeNull();
  });
  it("turns things after an eye that walks round, and leaves them alone while it is home", () => {
    expect(follow(300, -200, [0, 0, reach(860)], 860)).toBe(0); expect(follow(0, 0, viewFrom(1512, 860, .5).eye, 860)).toBeCloseTo(.4, 3); expect(follow(0, 0, viewFrom(1512, 860, -.5).eye, 860)).toBeCloseTo(-.4, 3);
  });
});

describe("the room", () => {
  for (const [w, h] of PAGES) it(`${w}x${h}: keeps the agent, the apps and the windows on the page and apart`, () => {
    const room = roomFor(w, h, 12), { agent, stage, rails, tag } = room;
    for (const box of [agent, stage]) { expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.w).toBeLessThanOrEqual(w); expect(box.y + box.h).toBeLessThan(h); expect(box.h).toBeGreaterThan(150); }
    if (!room.upright) { expect(stage.x).toBeGreaterThan(agent.x + agent.w); expect(stage.y).toBeGreaterThan(rails[rails.length - 1].y + tag.h); }
    const places = Array.from({ length: 12 }, (_, i) => { const { rail, u } = tagPlace(room, i, 12), { x0, x1 } = rails[rail]; return { rail, x: x0 + (x1 - x0) * u }; });
    // Read from left to right on every rail, without touching.
    places.forEach((place, i) => { if (i && places[i - 1].rail === place.rail) expect(place.x - places[i - 1].x).toBeGreaterThan(tag.w); });
  });
  it("puts the window in use in front and the others behind it, smaller, to the side and turned to the eye", () => {
    const room = roomFor(1512, 860, 12), poses = inUse(sheets(room, 4), room);
    expect(poses[0]).toMatchObject({ z: 0, yaw: 0 });
    for (let i = 1; i < 4; i++) { expect(poses[i].z).toBeLessThan(poses[i - 1].z); expect(poses[i].x).toBeGreaterThan(poses[0].x); expect(poses[i].yaw).toBeLessThan(0); }
  });
  it("keeps a window that was put somewhere by hand in that place, also when it is not in front", () => {
    const room = roomFor(1512, 860, 12), [a, b] = sheets(room, 2), view = viewFrom(1512, 860), [, pose] = inUse([a, { ...b, held: [-200, 60] }], room), seen = project([pose.x, pose.y, pose.z], view)!;
    expect(seen[0] - 756).toBeCloseTo(-200, 3); expect(seen[1] - 430).toBeCloseTo(60, 3); expect(pose.z).toBeLessThan(0);
  });
  for (const [w, h] of PAGES) it(`${w}x${h}: tidied, every window is in sight and none covers another`, () => {
    for (const n of [2, 3, 4]) {
      const room = roomFor(w, h, 12), list = sheets(room, n), view = viewFrom(w, h), boxes = sideBySide(list, room).map((pose, i) => corners(pose.x, pose.y, pose.z, list[i].w, list[i].h, view));
      boxes.forEach(([a, b], i) => {
        expect(a[0]).toBeGreaterThanOrEqual(room.stage.x - 1); expect(b[0]).toBeLessThanOrEqual(room.stage.x + room.stage.w + 1); expect(a[1]).toBeGreaterThanOrEqual(room.stage.y - 1); expect(b[1]).toBeLessThanOrEqual(room.stage.y + room.stage.h + 1);
        for (const [c, d] of boxes.slice(i + 1)) expect(a[0] < d[0] && c[0] < b[0] && a[1] < d[1] && c[1] < b[1]).toBe(false);
      });
    }
  });
});

describe("the cord", () => {
  const tie: Point = [-1000, 180, -1370], cup: Point = [1000, 300, -1200];
  for (const [w, h] of PAGES) it(`${w}x${h}: is one line without a jump, tied to the desk, straight under the question`, () => {
    const room = roomFor(w, h, 12), cord = layCord(room, 12, tie, cup, figureLine(room, "knot")), { points, field, tags } = cord;
    expect(points.every(point => point.every(Number.isFinite))).toBe(true);
    points.forEach((p, i) => { if (i) expect(Math.hypot(...p.map((v, k) => v - points[i - 1][k])), `at ${i}`).toBeLessThan(30); });
    expect(room.upright ? points[points.length - 1] : points[0]).toEqual(tie); if (!room.upright) expect(points[points.length - 1]).toEqual(cup);
    for (let i = field[0]; i <= field[1]; i++) expect(points[i][1]).toBeCloseTo(room.field.y - h / 2, 3);
    expect(new Set(tags).size).toBe(12); expect(Math.min(...tags)).toBeGreaterThan(cord.figure + FIGURE_POINTS - 1);
  });
  it("draws every figure with the same number of points between the same two ends, so any can turn into any other", () => {
    const room = roomFor(1512, 860, 12), knot = figureLine(room, "knot");
    for (const figure of FIGURES) { const line = figureLine(room, figure); expect(line).toHaveLength(FIGURE_POINTS); for (const i of [0, FIGURE_POINTS - 1]) line[i].forEach((v, k) => expect(v).toBeCloseTo(knot[i][k], 6)); }
  });
});
