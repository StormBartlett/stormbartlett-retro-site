import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { coolantColor, extrudeRoute, layRibbon, routePoints } from "./coolantLoop";

describe("hardline coolant loop", () => {
  const corners = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, -1]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
  it("keeps the ends of a route and rounds every corner", () => {
    const points = routePoints(corners, .2);
    expect(points[0].distanceTo(corners[0])).toBe(0); expect(points[points.length - 1].distanceTo(corners[3])).toBeLessThan(1e-9);
    // No step doubles back or turns sharply, and none is long enough for light to skip along it.
    for (let i = 1; i < points.length; i++) {
      expect(points[i].distanceTo(points[i - 1])).toBeLessThan(.0701);
      if (i > 1) expect(points[i].clone().sub(points[i - 1]).angleTo(points[i - 1].clone().sub(points[i - 2]))).toBeLessThan(.5);
    }
    expect(Math.min(...points.map(point => point.distanceTo(corners[1])))).toBeGreaterThan(.05);
  });
  it("wraps a route in an even tube whose faces look outwards", () => {
    const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] }, points = routePoints(corners, .2);
    extrudeRoute(points, .05, 8, out);
    expect(out.positions).toHaveLength(points.length * 24); expect(Math.max(...out.indices)).toBe(points.length * 8 - 1);
    const at = (list: number[], i: number) => new THREE.Vector3().fromArray(list, i * 3);
    points.forEach((point, ring) => { for (let j = 0; j < 8; j++) expect(at(out.positions, ring * 8 + j).distanceTo(point)).toBeCloseTo(.05, 6); });
    for (let i = 0; i < out.indices.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => at(out.positions, out.indices[i + k]));
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(at(out.normals, out.indices[i]))).toBeGreaterThan(0);
    }
  });
  it("runs from cyan through magenta to white hot", () => {
    const cold = coolantColor(0, new THREE.Color()), warm = coolantColor(1, new THREE.Color()), hot = coolantColor(9, new THREE.Color());
    expect(cold.b).toBeGreaterThan(cold.r); expect(warm.r).toBeGreaterThan(warm.g); expect(hot.g).toBeGreaterThan(hot.b);
  });
});

it("lays a flat, round-ended film facing out of the case", () => {
  const out = { positions: [] as number[], normals: [] as number[], indices: [] as number[] };
  // As in the model: a bend reaches 1.5 times half the strip, because its tightest radius is about .7 of that.
  const rows = layRibbon(routePoints([new THREE.Vector3(.4, 0, 0), new THREE.Vector3(.4, 0, -1), new THREE.Vector3(.4, 1, -1)], .121), .08, out);
  expect(out.positions).toHaveLength(rows * 15);
  const at = (i: number) => new THREE.Vector3().fromArray(out.positions, i * 3);
  for (let i = 0; i < rows * 5; i++) expect(at(i).x).toBeCloseTo(.4, 9);
  for (let i = 0; i < out.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => at(out.indices[i + k])), normal = b.clone().sub(a).cross(c.clone().sub(a));
    expect(normal.x).toBeGreaterThan(-1e-9);
  }
});
