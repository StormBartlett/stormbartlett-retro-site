import * as THREE from "three";

/** Hardline water loops: routes, tubes and the colour of the coolant in them. No scene state. */

/** A route's corners become even bends, with points close enough together to carry moving light. */
export function routePoints(corners: THREE.Vector3[], bend: number, step = .07) {
  const points: THREE.Vector3[] = [];
  const push = (point: THREE.Vector3) => {
    const last = points[points.length - 1];
    if (last && last.distanceToSquared(point) < 1e-8) return;
    if (last) for (let i = 1, n = Math.ceil(last.distanceTo(point) / step), from = last.clone(); i < n; i++) points.push(from.clone().lerp(point, i / n));
    points.push(point.clone());
  };
  corners.forEach((corner, i) => {
    if (i === 0 || i === corners.length - 1) return push(corner);
    const before = corners[i - 1], after = corners[i + 1];
    const reach = Math.min(bend, corner.distanceTo(before) * .48, corner.distanceTo(after) * .48);
    const from = corner.clone().lerp(before, reach / corner.distanceTo(before)), to = corner.clone().lerp(after, reach / corner.distanceTo(after));
    push(from);
    for (let k = 1; k <= 7; k++) {
      const t = k / 7, u = 1 - t;
      points.push(new THREE.Vector3().addScaledVector(from, u * u).addScaledVector(corner, 2 * u * t).addScaledVector(to, t * t));
    }
  });
  return points;
}

/** Appends a closed-section tube along `points`. Its frame is carried along, so it never twists at a bend. */
export function extrudeRoute(points: THREE.Vector3[], radius: number, sides: number, out: { positions: number[]; normals: number[]; indices: number[] }) {
  const tangent = new THREE.Vector3(), previous = new THREE.Vector3(), normal = new THREE.Vector3(), side = new THREE.Vector3(), turn = new THREE.Quaternion();
  const base = out.positions.length / 3;
  points.forEach((point, i) => {
    tangent.copy(points[Math.min(points.length - 1, i + 1)]).sub(points[Math.max(0, i - 1)]).normalize();
    if (i === 0) normal.set(Math.abs(tangent.y) > .9 ? 1 : 0, Math.abs(tangent.y) > .9 ? 0 : 1, 0).cross(tangent).normalize();
    else normal.applyQuaternion(turn.setFromUnitVectors(previous, tangent));
    previous.copy(tangent); side.crossVectors(tangent, normal);
    for (let j = 0; j < sides; j++) {
      const angle = j / sides * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
      const x = normal.x * c + side.x * s, y = normal.y * c + side.y * s, z = normal.z * c + side.z * s;
      out.positions.push(point.x + x * radius, point.y + y * radius, point.z + z * radius); out.normals.push(x, y, z);
      if (i) {
        const a = base + (i - 1) * sides + j, b = base + (i - 1) * sides + (j + 1) % sides;
        out.indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  });
}

/** Appends a flat strip facing +X along `points`, round at both ends: coolant seen in a milled channel. Five vertices across. */
export function layRibbon(points: THREE.Vector3[], halfWidth: number, out: { positions: number[]; normals: number[]; indices: number[] }) {
  const along = new THREE.Vector3(), across = new THREE.Vector3(), base = out.positions.length / 3, last = points.length - 1;
  const rows: { point: THREE.Vector3; width: number }[] = [];
  const cap = (at: number, towards: number) => [.98, .8, .5].map(t => ({ point: points[at].clone().add(along.copy(points[at]).sub(points[towards]).normalize().multiplyScalar(halfWidth * t)), width: halfWidth * Math.sqrt(1 - t * t) }));
  rows.push(...cap(0, 1), ...points.map(point => ({ point, width: halfWidth })), ...cap(last, last - 1).reverse());
  rows.forEach(({ point, width }, i) => {
    along.copy(rows[Math.min(rows.length - 1, i + 1)].point).sub(rows[Math.max(0, i - 1)].point).normalize(); across.set(0, along.z, -along.y);
    for (let j = 0; j < 5; j++) {
      const k = (j / 2 - 1) * width; out.positions.push(point.x, point.y + across.y * k, point.z + across.z * k); out.normals.push(1, 0, 0);
      if (i && j) { const a = base + i * 5 + j; out.indices.push(a - 6, a - 5, a - 1, a - 5, a, a - 1); }
    }
  });
  return rows.length;
}

/** 0 is fresh from a radiator, 1 has just left the card. Past 1 the loop is being pushed: orange, then white hot. */
const HEAT: [number, THREE.Color][] = [[0, "#00d5ff"], [.45, "#5a4bff"], [1, "#ff1fae"], [1.5, "#ff4a12"], [2, "#ffc65c"]].map(([at, ink]) => [at as number, new THREE.Color(ink)]);
export function coolantColor(heat: number, target: THREE.Color) {
  const h = THREE.MathUtils.clamp(heat, 0, 2), next = Math.max(1, HEAT.findIndex(([at]) => at >= h)), [a, from] = HEAT[next - 1], [b, to] = HEAT[next];
  return target.lerpColors(from, to, (h - a) / (b - a));
}
