"use client";

/* R3F owns these mutable scene resources; frame updates deliberately bypass React rendering. */

import * as React from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { fits, moveCursor, moveOnDesk, releaseDrag, rotatedFootprint, sampleDrag, transferMomentum, type DeskBody, type DeskWorld } from "./deskPhysics";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { applyPlasticFinish, boxProjectUVs } from "./hardwareScene";
import { keycapGeometry, mouseButtons, shellBand, shellGeometry, shellPoint, shellStrip, wheelTread, type ShellSpec } from "./peripheralGeometry";

export type DeskBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type RetroHardwareProps = {
  /** The bottom of the hardware rests at this height. Coordinates are local to its parent. */
  position?: [number, number, number];
  tone?: "classic" | "modern";
  /** Uniform scale, footprint included. */
  size?: number;
  /** Where the cable leaves the desk, in parent coordinates. */
  cableEnd?: [number, number];
  /** Mouse only: "box" is the one-button desk mouse, "pebble" a low wireless mouse, "ergo" a sculpted one with a thumb rest. */
  shape?: "box" | "pebble" | "ergo";
  physics?: DeskWorld;
  rotationY?: number;
  /** The device's whole footprint stays inside this area: the desk top, in parent coordinates. */
  bounds?: DeskBounds;
  /** Mouse only: how much desk travel moves the cursor across one screen. */
  pad?: DeskBounds;
  onInteractionChange?: (active: boolean) => void;
};

const KEYBOARD_POSITION: [number, number, number] = [0, -0.94, 1.45];
const MOUSE_POSITION: [number, number, number] = [1.7, -0.94, 1.42];
const DESK_AREA: DeskBounds = { minX: -4.3, maxX: 5.2, minZ: -2.4, maxZ: 3.1 };
const MOUSE_PAD: DeskBounds = { minX: 0.85, maxX: 2.65, minZ: 0.7, maxZ: 2.35 };
const NO_RAYCAST = () => null;
const KEY_Y = 0.143;
const KEY_LABEL_Y = KEY_Y + 0.0415;
const KEY_TRAVEL = 0.024;

type InteractionCallback = (active: boolean) => void;
// Shared callbacks stay locked until every active touch has released its hardware.
const interactionCounts = new Map<InteractionCallback, number>();
export function reportInteraction(callback: InteractionCallback | undefined, active: boolean) {
  if (!callback) return;
  const count = interactionCounts.get(callback) ?? 0;
  if (active) {
    interactionCounts.set(callback, count + 1);
    if (count === 0) callback(true);
  } else if (count <= 1) {
    interactionCounts.delete(callback);
    callback(false);
  } else interactionCounts.set(callback, count - 1);
}

type GestureActions = {
  onTap?: () => void;
  onEnd?: () => void;
  onDragStart?: () => void;
  onTravel?: (dx: number, dz: number, precise: boolean) => void;
};
type PointerCaptureTarget = {
  setPointerCapture: (pointerId: number) => void;
  releasePointerCapture: (pointerId: number) => void;
};

/**
 * Off the desk, a device that can fall drops, tumbling, into the dark, then lands back at its
 * starting spot from above. `floor` is where it stops falling; `landing` is the drop back in.
 */
type Airborne = { vx: number; vy: number; vz: number; rx: number; rz: number; landing: boolean };
const GRAVITY = 16;

export function useDeskDrag(bounds: DeskBounds, footprint: { width: number; depth: number; angle: number }, physics?: DeskWorld, onInteractionChange?: (active: boolean) => void, canFall = false, heavy = false) {
  const group = React.useRef<THREE.Group>(null);
  const bodyId = React.useId();
  // The shared body is the truth for position and momentum: other devices push it by writing here.
  // A device that can fall has no edge to stop at: the desk only decides whether it is held up.
  const body = React.useRef<DeskBody>({ x: 0, z: 0, movable: !heavy, vx: 0, vz: 0, spin: 0, bounds: canFall ? undefined : bounds, ...rotatedFootprint(footprint.width, footprint.depth, footprint.angle) });
  const turn = React.useRef(0);
  const home = React.useRef(new THREE.Vector3());
  const air = React.useRef<Airborne | null>(null);
  React.useLayoutEffect(() => {
    if (!group.current) return;
    turn.current = 0;
    air.current = null;
    home.current.copy(group.current.position);
    Object.assign(body.current, { x: group.current.position.x, z: group.current.position.z, vx: 0, vz: 0, spin: 0 }, rotatedFootprint(footprint.width, footprint.depth, footprint.angle));
    group.current.rotation.set(0, footprint.angle, 0);
    if (!physics) return;
    physics.set(bodyId, body.current);
    return () => { physics.delete(bodyId); };
  }, [physics, bodyId, footprint.width, footprint.depth, footprint.angle]);
  const support = React.useRef(bounds);
  React.useLayoutEffect(() => { support.current = bounds; if (!canFall) body.current.bounds = bounds; }, [bounds, canFall]);
  const { camera, gl, invalidate, events } = useThree();
  // The CSS3D screen has a cut-out in the event layer above the canvas.
  // Pointer capture, cancellation and cursor styles belong to that layer.
  const input = events.connected instanceof HTMLElement ? events.connected : gl.domElement;
  const latest = React.useRef({ onInteractionChange });
  React.useLayoutEffect(() => { latest.current = { onInteractionChange }; }, [onInteractionChange]);
  const state = React.useRef({
    pointer: -1,
    downX: 0,
    downY: 0,
    offsetX: 0,
    offsetZ: 0,
    clientX: 0,
    clientY: 0,
    travel: 0,
    lastTime: 0,
    moved: false,
    capture: null as PointerCaptureTarget | null,
    actions: null as GestureActions | null,
    interactionCallback: undefined as InteractionCallback | undefined,
    plane: new THREE.Plane(new THREE.Vector3(0, 1, 0)),
    hit: new THREE.Vector3(),
    ndc: new THREE.Vector2(),
    raycaster: new THREE.Raycaster(),
  });
  const move = React.useCallback((x: number, z: number) => {
    const self = body.current;
    if (!physics) {
      const b = self.bounds;
      self.x = b ? THREE.MathUtils.clamp(x, b.minX + self.halfX, b.maxX - self.halfX) : x;
      self.z = b ? THREE.MathUtils.clamp(z, b.minZ + self.halfZ, b.maxZ - self.halfZ) : z;
      return { x: self.x, z: self.z, hitX: self.x !== x, hitZ: self.z !== z, pushed: [] };
    }
    return moveOnDesk(self, x, z, physics.values());
  }, [physics]);

  const finish = React.useCallback((cancelled: boolean, time = performance.now()) => {
    const s = state.current;
    if (s.pointer === -1) return;
    const pointer = s.pointer;
    const actions = s.actions;
    const wasTap = !s.moved && !cancelled;
    s.pointer = -1;
    s.actions = null;
    body.current.movable = !heavy;
    releaseDrag(body.current, cancelled || heavy ? 0 : s.travel, time - s.lastTime);
    try { s.capture?.releasePointerCapture(pointer); } catch { /* Capture can already be lost. */ }
    s.capture = null;
    input.style.cursor = cancelled ? "" : "grab";
    reportInteraction(s.interactionCallback, false);
    s.interactionCallback = undefined;
    actions?.onEnd?.();
    if (wasTap) actions?.onTap?.();
    invalidate();
  }, [heavy, input, invalidate]);

  React.useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const s = state.current;
      const root = group.current;
      if (event.pointerId !== s.pointer || !root) return;
      if (event.clientX === s.clientX && event.clientY === s.clientY) return;
      if (event.type === "pointermove" && event.cancelable) event.preventDefault();
      if (!s.moved) {
        const threshold = event.pointerType === "touch" ? 7 : 4;
        if (Math.hypot(event.clientX - s.downX, event.clientY - s.downY) < threshold) return;
        s.moved = true;
        s.actions?.onDragStart?.();
      }
      const rect = input.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      s.ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      s.raycaster.setFromCamera(s.ndc, camera);
      if (!s.raycaster.ray.intersectPlane(s.plane, s.hit)) return;
      root.parent?.worldToLocal(s.hit);
      const self = body.current;
      const x = self.x, z = self.z;
      // Near the horizon a ray can hit hundreds of units behind the desk.
      // Leave room to drop the mouse, while keeping the grab recoverable.
      const desk = support.current;
      const resolved = move(
        THREE.MathUtils.clamp(s.hit.x + s.offsetX, desk.minX - self.halfX, desk.maxX + self.halfX),
        THREE.MathUtils.clamp(s.hit.z + s.offsetZ, desk.minZ - self.halfZ, desk.maxZ + self.halfZ),
      );
      const dx = resolved.x - x, dz = resolved.z - z;
      sampleDrag(self, dx, dz, event.timeStamp - s.lastTime);
      if (!heavy) transferMomentum(self, self.vx ?? 0, self.vz ?? 0, resolved.pushed);
      s.travel += Math.hypot(dx, dz);
      s.clientX = event.clientX;
      s.clientY = event.clientY;
      s.lastTime = event.timeStamp;
      root.position.x = resolved.x;
      root.position.z = resolved.z;
      s.actions?.onTravel?.(dx, dz, event.shiftKey);
      gl.shadowMap.needsUpdate = true;
      invalidate();
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== state.current.pointer) return;
      // The last coalesced position may only be delivered on pointerup.
      onMove(event);
      finish(false, event.timeStamp);
    };
    const cancel = (event: PointerEvent) => { if (event.pointerId === state.current.pointer) finish(true); };
    const blur = () => {body.current.vx = body.current.vz = body.current.spin = 0;finish(true);};
    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", blur);
    window.addEventListener("storm-hardware-cancel", blur);
    input.addEventListener("lostpointercapture", cancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", blur);
      window.removeEventListener("storm-hardware-cancel", blur);
      input.removeEventListener("lostpointercapture", cancel);
      finish(true);
      input.style.cursor = "";
    };
  }, [camera, finish, gl, heavy, input, invalidate, move]);

  useFrame((_, delta) => {
    const root = group.current;
    if (!root) return;
    const self = body.current, s = state.current, dt = Math.min(delta, 0.04);
    const flying = air.current;
    if (flying) {
      flying.vy -= GRAVITY * dt;
      root.position.x += flying.vx * dt; root.position.y += flying.vy * dt; root.position.z += flying.vz * dt;
      root.rotation.x += flying.rx * dt; root.rotation.z += flying.rz * dt;
      if (flying.landing && root.position.y <= home.current.y) {
        // Back on the desk: a small bounce, then it is an ordinary desk device again.
        root.position.y = home.current.y;
        if (flying.vy < -2) flying.vy *= -.28;
        else { air.current = null; physics?.set(bodyId, self); }
      } else if (!flying.landing && root.position.y < home.current.y - 9) {
        // Gone: drop it back in at its starting spot, or the nearest free one beside it.
        Object.assign(self, rotatedFootprint(footprint.width, footprint.depth, footprint.angle), { x: home.current.x, z: home.current.z, vx: 0, vz: 0, spin: 0 });
        for (let i = 1; i < 16 && physics && !fits(self, physics.values()); i++) self.x = home.current.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .25;
        turn.current = 0;
        root.rotation.set(0, footprint.angle, 0);
        root.position.set(self.x, home.current.y + 2.2, self.z);
        Object.assign(flying, { vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, landing: true });
      }
      gl.shadowMap.needsUpdate = true;
      invalidate();
      return;
    }
    let changed = false;
    // Something pushed this device since the last frame.
    if (root.position.x !== self.x || root.position.z !== self.z) { root.position.x = self.x; root.position.z = self.z; changed = true; }
    // Knocked devices turn a little; a turn that would clip something or leave the desk bounces back.
    if (self.spin && s.pointer === -1) {
      const next = turn.current + self.spin * dt, size = rotatedFootprint(footprint.width, footprint.depth, footprint.angle + next);
      const before = { halfX: self.halfX, halfZ: self.halfZ };
      Object.assign(self, size);
      if (Math.abs(next) < .6 && fits(self, physics?.values() ?? [])) { turn.current = next; root.rotation.y = footprint.angle + next; changed = true; }
      else { Object.assign(self, before); self.spin *= -.3; }
      self.spin *= Math.exp(-5 * dt);
      if (Math.abs(self.spin) < .02) self.spin = 0;
    }
    const vx = self.vx ?? 0, vz = self.vz ?? 0;
    if (s.pointer === -1 && (vx || vz)) {
      const resolved = move(self.x + vx * dt, self.z + vz * dt);
      root.position.x = resolved.x; root.position.z = resolved.z;
      // Momentum carries into whatever it ran into; the mover keeps a little of its own.
      transferMomentum(self, vx, vz, resolved.pushed);
      const friction = Math.exp(-6.8 * dt);
      const pushedX = resolved.pushed.some(push => push.axis === "x"), pushedZ = resolved.pushed.some(push => push.axis === "z");
      // A little energy is returned at walls and the desk edge; friction settles the device quickly.
      self.vx = resolved.hitX ? vx * -0.16 : pushedX ? vx * .35 : vx * friction;
      self.vz = resolved.hitZ ? vz * -0.16 : pushedZ ? vz * .35 : vz * friction;
      if (Math.abs(self.vx) < 0.008) self.vx = 0;
      if (Math.abs(self.vz) < 0.008) self.vz = 0;
      changed = true;
    }
    // Past the desk's edge (its centre no longer over the top) and not held: it falls.
    const desk = support.current;
    if (canFall && s.pointer === -1 && (self.x < desk.minX || self.x > desk.maxX || self.z < desk.minZ || self.z > desk.maxZ)) {
      const vx = self.vx ?? 0, vz = self.vz ?? 0;
      // Tips over the edge it left by: the turn axis lies along that edge.
      air.current = { vx, vy: 0, vz, rx: vz * .6 + (self.z > desk.maxZ ? 2.5 : self.z < desk.minZ ? -2.5 : 0), rz: -vx * .6 - (self.x > desk.maxX ? 2.5 : self.x < desk.minX ? -2.5 : 0), landing: false };
      self.vx = self.vz = self.spin = 0;
      physics?.delete(bodyId);
      changed = true;
    }
    if (!changed) return;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  });

  const begin = (event: ThreeEvent<PointerEvent>, actions: GestureActions = {}) => {
    event.stopPropagation();
    // Fiber registers pointerdown as passive. The hit layer owns touch-action.
    const s = state.current;
    const root = group.current;
    if (!root || s.pointer !== -1 || air.current || (event.pointerType === "mouse" && event.button !== 0)) return false;
    // Keep the touched surface under the pointer, including tall keycaps
    // and off-centre grabs seen through an oblique perspective camera.
    s.plane.constant = -event.point.y;
    s.hit.copy(event.point);
    root.parent?.worldToLocal(s.hit);
    s.offsetX = root.position.x - s.hit.x;
    s.offsetZ = root.position.z - s.hit.z;
    s.downX = s.clientX = event.clientX;
    s.downY = s.clientY = event.clientY;
    s.travel = 0;
    s.lastTime = event.nativeEvent.timeStamp;
    body.current.movable = false;
    body.current.vx = body.current.vz = body.current.spin = 0;
    s.moved = false;
    s.actions = actions;
    s.pointer = event.pointerId;
    s.capture = event.target as unknown as PointerCaptureTarget;
    try { s.capture.setPointerCapture(event.pointerId); } catch { /* Window listeners remain a fallback. */ }
    input.style.cursor = "grabbing";
    s.interactionCallback = latest.current.onInteractionChange;
    reportInteraction(s.interactionCallback, true);
    invalidate();
    return true;
  };

  return {
    groupRef: group,
    begin,
    hover: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      if (state.current.pointer === -1) input.style.cursor = "grab";
    },
    leave: () => { if (state.current.pointer === -1) input.style.cursor = ""; },
  };
}

/** `rounding` > 0 adds corner and bevel segments and shades them smoothly (moulded, not machined). */
function roundedSlab(width: number, depth: number, height: number, radius: number, bevel = 0.008, rounding = 0) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const z = -depth / 2;
  shape.moveTo(x + radius, z);
  shape.lineTo(x + width - radius, z);
  shape.quadraticCurveTo(x + width, z, x + width, z + radius);
  shape.lineTo(x + width, z + depth - radius);
  shape.quadraticCurveTo(x + width, z + depth, x + width - radius, z + depth);
  shape.lineTo(x + radius, z + depth);
  shape.quadraticCurveTo(x, z + depth, x, z + depth - radius);
  shape.lineTo(x, z + radius);
  shape.quadraticCurveTo(x, z, x + radius, z);
  let geometry: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: height, bevelEnabled: true, bevelSegments: rounding || 1, steps: 1,
    bevelSize: bevel, bevelThickness: bevel, curveSegments: rounding ? rounding * 2 : 2,
  });
  geometry.rotateX(-Math.PI / 2);
  if (rounding) {
    // Welded, area-weighted normals: the big flats stay flat and only the edges roll over.
    geometry.deleteAttribute("normal"); geometry.deleteAttribute("uv");
    const welded = mergeVertices(geometry, 1e-5); geometry.dispose();
    geometry = welded; geometry.computeVertexNormals();
  }
  // World-scaled UVs so the classic set shares the Mac case's moulded-plastic grain.
  return boxProjectUVs(geometry);
}

function useHardwareResources(tone: "classic" | "modern" = "classic") {
  const resources = React.useMemo(() => {
    const cream = new THREE.MeshStandardMaterial({ color: "#d8cfb5", roughness: 0.64 });
    const light = new THREE.MeshStandardMaterial({ color: "#e8dfc7", roughness: 0.6 });
    const side = new THREE.MeshStandardMaterial({ color: "#b9ae91", roughness: 0.76 });
    const dark = new THREE.MeshStandardMaterial({ color: "#817966", roughness: 0.84 });
    const cord = new THREE.MeshStandardMaterial({ color: "#aca28a", roughness: 0.77 });
    const keys = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.64 });
    if (tone === "modern") {
      cream.color.set("#303845"); light.color.set("#495464"); side.color.set("#151c24");
      dark.color.set("#0a1018"); cord.color.set("#242b35");
      cream.metalness = .38; cream.roughness = .42;
    }
    // Classic keyboard and mouse match the Mac's ivory plastic texture.
    if(tone === "classic") [cream, light, side, keys].forEach(applyPlasticFinish);
    return { cream, light, side, dark, cord, keys };
  }, [tone]);
  React.useEffect(() => () => Object.values(resources).forEach((material) => material.dispose()), [resources]);
  return resources;
}

/** A small dynamic tube keeps its far end plugged in while the hardware moves. */
function HardwareCable({
  body, offset, anchor, material,
}: {
  body: React.RefObject<THREE.Group | null>;
  offset: [number, number, number];
  anchor: [number, number, number];
  material: THREE.Material;
}) {
  const geometry = React.useMemo(() => {
    const rings = 36;
    const sides = 7;
    const positions = new Float32Array((rings + 1) * sides * 3);
    const indices: number[] = [];
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + (j + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    result.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(positions.length), 3).setUsage(THREE.DynamicDrawUsage));
    result.setIndex(indices);
    return result;
  }, []);
  const previous = React.useRef({ x: Infinity, y: NaN, z: Infinity, turn: NaN });
  useFrame(() => {
    const root = body.current;
    if (!root || (root.position.x === previous.current.x && root.position.z === previous.current.z && root.position.y === previous.current.y && root.rotation.y === previous.current.turn)) return;
    previous.current.y = root.position.y;
    previous.current.x = root.position.x;
    previous.current.z = root.position.z;
    previous.current.turn = root.rotation.y;
    const cos = Math.cos(root.rotation.y);
    const sin = Math.sin(root.rotation.y);
    const startX = root.position.x + offset[0] * cos + offset[2] * sin;
    const startZ = root.position.z - offset[0] * sin + offset[2] * cos;
    const startY = root.position.y + offset[1];
    const controlX = startX - sin * 0.42;
    const controlZ = startZ - cos * 0.42;
    const endX = anchor[0];
    const endY = anchor[1];
    const endZ = anchor[2];
    const control2X = endX + 0.25;
    const control2Z = endZ + 0.35;
    const attribute = geometry.attributes.position as THREE.BufferAttribute;
    const normals = geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const u = 1 - t;
      const x = u * u * u * startX + 3 * u * u * t * controlX + 3 * u * t * t * control2X + t * t * t * endX;
      const z = u * u * u * startZ + 3 * u * u * t * controlZ + 3 * u * t * t * control2Z + t * t * t * endZ;
      // Let the middle of a cable settle onto the desk without sinking through it.
      const y = Math.max(endY - .025, startY * u + endY * t - Math.sin(Math.PI * t) * .046);
      const dx = 3 * u * u * (controlX - startX) + 6 * u * t * (control2X - controlX) + 3 * t * t * (endX - control2X);
      const dz = 3 * u * u * (controlZ - startZ) + 6 * u * t * (control2Z - controlZ) + 3 * t * t * (endZ - control2Z);
      const length = Math.hypot(dx, dz) || 1;
      for (let j = 0; j < 7; j++) {
        const angle = j / 7 * Math.PI * 2;
        const radial = Math.sin(angle) * 0.009;
        attribute.setXYZ(i * 7 + j, x - dz / length * radial, y + Math.cos(angle) * 0.009, z + dx / length * radial);
        normals.setXYZ(i * 7 + j, -dz / length * Math.sin(angle), Math.cos(angle), dx / length * Math.sin(angle));
      }
    }
    attribute.needsUpdate = true;
    normals.needsUpdate = true;
  });
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={material} raycast={NO_RAYCAST} frustumCulled={false} castShadow />;
}

type HardwareKey = { label: string; key: string; units: number; x: number; z: number; width: number };
function keyboardLayout(): HardwareKey[] {
  const regular = (labels: string[]) => labels.map((label) => [label, label === "−" ? "-" : label.toLowerCase(), 1] as const);
  const rows: (readonly [string, string, number])[][] = [
    [["esc", "Escape", 1], ...regular(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "−", "="]), ["delete", "Backspace", 2]],
    [["tab", "Tab", 1.5], ...regular(["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]"]), ["\\", "\\", 1.5]],
    [["caps lock", "CapsLock", 1.75], ...regular(["A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'"]), ["return", "Enter", 2.25]],
    [["shift", "Shift", 2.25], ...regular(["Z", "X", "C", "V", "B", "N", "M", ",", ".", "/"]), ["shift", "Shift", 2.75]],
    [["ctrl", "Control", 1.25], ["option", "Alt", 1.25], ["⌘", "Meta", 1.5], ["", " ", 7], ["⌘", "Meta", 1.5], ["option", "Alt", 1.25], ["ctrl", "Control", 1.25]],
  ];
  const keys: HardwareKey[] = [];
  rows.forEach((row, rowIndex) => {
    let cursor = -1.125;
    row.forEach(([label, key, units]) => {
      const width = units * 0.15 - 0.014;
      keys.push({ label, key, units, width, x: cursor + units * 0.075, z: (rowIndex - 2) * 0.151 });
      cursor += units * 0.15;
    });
  });
  return keys;
}
const KEYS = keyboardLayout();

function makeLegends(tone: "modern" | "classic") {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = tone === "modern" ? "#f1f8ff" : "#514e42";
    context.textAlign = "center";
    context.textBaseline = "middle";
    KEYS.forEach((key, index) => {
      context.font = `${key.label.length > 1 ? 26 : 43}px Arial, sans-serif`;
      context.fillText(key.label, index % 8 * 128 + 64, Math.floor(index / 8) * 128 + 65, 116);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const positions = new Float32Array(KEYS.length * 12);
  const uvs = new Float32Array(KEYS.length * 8);
  const indices: number[] = [];
  KEYS.forEach((key, index) => {
    const width = Math.min(key.width * 0.9, 0.25);
    const depth = 0.097;
    const vertex = index * 4;
    positions.set([
      key.x - width / 2, KEY_LABEL_Y, key.z + depth / 2,
      key.x + width / 2, KEY_LABEL_Y, key.z + depth / 2,
      key.x - width / 2, KEY_LABEL_Y, key.z - depth / 2,
      key.x + width / 2, KEY_LABEL_Y, key.z - depth / 2,
    ], index * 12);
    const u = index % 8 / 8;
    const v = 1 - (Math.floor(index / 8) + 1) / 8;
    uvs.set([u, v, u + 0.125, v, u, v + 0.125, u + 0.125, v + 0.125], index * 8);
    indices.push(vertex, vertex + 1, vertex + 2, vertex + 2, vertex + 1, vertex + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  return { geometry, texture, material };
}

/** Compact 1980s keyboard. Tap a key; drag any part; release with a little momentum. */
export function RetroKeyboard({
  position = KEYBOARD_POSITION, rotationY = -0.025, bounds = DESK_AREA, onInteractionChange, tone = "classic", physics, size = 1, cableEnd = [0.63, -0.42],
}: RetroHardwareProps) {
  const { groupRef, begin, hover, leave } = useDeskDrag(bounds, { width: 2.48 * size, depth: 1.01 * size, angle: rotationY }, physics, onInteractionChange);
  const materials = useHardwareResources(tone);
  const { gl, invalidate } = useThree();
  const caps = React.useRef<THREE.InstancedMesh>(null);
  const animation = React.useRef({ held: -1, pulse: -1, until: 0, depths: new Float32Array(KEYS.length), matrix: new THREE.Object3D() });
  const geometries = React.useMemo(() => ({
    base: roundedSlab(2.43, .91, .085, .024, .009, 2),
    deck: roundedSlab(2.38, .87, .026, .022, .004, 2),
    recess: roundedSlab(2.29, .772, .012, .009, .003),
    key: tone === "modern" ? keycapGeometry(.138, .138, .047, .017).translate(0, -.006, 0) : roundedSlab(.126, .126, .035, .009, .006, 2),
  }), [tone]);
  const legends = React.useMemo(() => typeof document === "undefined" ? null : makeLegends(tone), [tone]);
  // The same gradient behind the dark caps and across the front light pipe.
  const lightBar = React.useMemo(() => {
    if (tone !== "modern") return null;
    const bar = new THREE.BoxGeometry(2.37, .012, .014, 24, 1, 1);
    const position = bar.getAttribute("position"), color = new THREE.Color();
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const t = position.getX(i) / 2.37 + .5;
      color.setHSL(.485 + t * .41, .94, .62).toArray(colors, i * 3);
    }
    bar.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return bar;
  }, [tone]);
  React.useEffect(() => () => lightBar?.dispose(), [lightBar]);
  React.useLayoutEffect(() => {
    if (!caps.current) return;
    const matrix = animation.current.matrix;
    KEYS.forEach((key, index) => {
      matrix.position.set(key.x, KEY_Y, key.z);
      matrix.scale.set(key.width / 0.142, 1, 1);
      matrix.updateMatrix();
      caps.current!.setMatrixAt(index, matrix.matrix);
      const modifier = key.units > 1 && key.key !== " ";
      const modernColor = key.key === "Escape" ? "#286c72" : modifier ? "#242c38" : "#39434f";
      caps.current!.setColorAt(index, new THREE.Color(tone === "modern" ? modernColor : modifier ? "#d5cbb2" : "#e9dfc7"));
    });
    caps.current.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    caps.current.instanceMatrix.needsUpdate = true;
    if (caps.current.instanceColor) caps.current.instanceColor.needsUpdate = true;
    caps.current.computeBoundingSphere();
    invalidate();
  }, [invalidate, tone]);
  React.useEffect(() => () => {
    Object.values(geometries).forEach((geometry) => geometry.dispose());
    legends?.geometry.dispose();
    legends?.texture.dispose();
    legends?.material.dispose();
  }, [geometries, legends]);

  useFrame((_, delta) => {
    if (!caps.current) return;
    const a = animation.current;
    const now = performance.now();
    let changed = false;
    let moving = a.pulse !== -1 && now < a.until;
    const vertices = legends?.geometry.attributes.position as THREE.BufferAttribute | undefined;
    for (let index = 0; index < KEYS.length; index++) {
      const target = index === a.held || (index === a.pulse && now < a.until) ? KEY_TRAVEL : 0;
      const previous = a.depths[index];
      if (previous === target) continue;
      let depth = THREE.MathUtils.damp(previous, target, 42, Math.min(delta, 0.04));
      if (Math.abs(depth - target) < 0.0002) depth = target;
      else moving = true;
      a.depths[index] = depth;
      const key = KEYS[index];
      a.matrix.position.set(key.x, KEY_Y - depth, key.z);
      a.matrix.scale.set(key.width / 0.142, 1, 1);
      a.matrix.updateMatrix();
      caps.current.setMatrixAt(index, a.matrix.matrix);
      for (let vertex = index * 4; vertex < index * 4 + 4; vertex++) vertices?.setY(vertex, KEY_LABEL_Y - depth);
      changed = true;
    }
    if (changed) {
      gl.shadowMap.needsUpdate = true;
      caps.current.instanceMatrix.needsUpdate = true;
      if (vertices) vertices.needsUpdate = true;
    }
    if (moving) invalidate();
  });

  const release = () => { animation.current.held = -1; invalidate(); };
  return (
    <>
      <HardwareCable body={groupRef} offset={[0.82 * size, 0.068 * size, -0.46 * size]} anchor={[cableEnd[0], position[1] + 0.035, cableEnd[1]]} material={materials.cord} />
      <group ref={groupRef} position={position} rotation={[0, rotationY, 0]} scale={size} onPointerOver={hover} onPointerOut={leave} onPointerDown={(event) => begin(event)}>
        {lightBar && <mesh geometry={lightBar} position={[0, .05, .462]} raycast={NO_RAYCAST}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>}
        <mesh geometry={geometries.base} material={materials.side} position={[0, 0.022, 0]} castShadow receiveShadow />
        <group rotation={[0.065, 0, 0]}>
          <mesh geometry={geometries.deck} material={materials.cream} position={[0, 0.095, 0]} castShadow receiveShadow />
          <mesh geometry={geometries.recess} material={materials.dark} position={[0, 0.12, 0]} receiveShadow />
          {lightBar && <mesh geometry={lightBar} scale={[.95, .3, 54]} position={[0, .137, 0]} raycast={NO_RAYCAST}>
            <meshBasicMaterial vertexColors color="#b2c1cc" toneMapped={false} />
          </mesh>}
          <instancedMesh
            ref={caps} args={[geometries.key, materials.keys, KEYS.length]} castShadow receiveShadow
            onPointerDown={(event) => {
              const index = event.instanceId;
              if (index === undefined) return;
              const accepted = begin(event, {
                onTap: () => window.dispatchEvent(new CustomEvent("storm-hardware-key", { detail: { key: KEYS[index].key } })),
                onEnd: release,
                onDragStart: () => { animation.current.until = 0; release(); },
              });
              if (accepted) {
                animation.current.held = animation.current.pulse = index;
                animation.current.until = performance.now() + 85;
                invalidate();
              }
            }}
          />
          {legends && <mesh geometry={legends.geometry} material={legends.material} raycast={NO_RAYCAST} />}
          <mesh position={[1.035, 0.141, -0.405]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
            <circleGeometry args={[0.009, 10]} />
            <meshStandardMaterial color="#618a4c" emissive="#364922" emissiveIntensity={0.3} />
          </mesh>
        </group>
        <mesh position={[0.82, 0.067, -0.466]} rotation={[Math.PI / 2, 0, 0]} material={materials.side} castShadow>
          <cylinderGeometry args={[0.018, 0.019, 0.075, 10]} />
        </mesh>
        {[-0.028, -0.012, 0.004].map((z) => <mesh key={z} position={[0.82, 0.067, -0.485 + z]} material={materials.dark} raycast={NO_RAYCAST}><torusGeometry args={[0.019, 0.002, 5, 10]} /></mesh>)}
      </group>
    </>
  );
}

const FRONT = -Math.PI / 2;
/** Sculpted mouse for the RGB rig: tall on the thumb side, long slope down to the buttons. */
const ERGO_SHELL: ShellSpec = { halfWidth: .158, front: .31, back: .27, height: .16, apex: [-.035, .07], squareness: 2.5, wall: .72, slope: .92, taper: .86 };
const ERGO_THUMB: ShellSpec = { halfWidth: .085, front: .19, back: .16, height: .044, apex: [.05, .02], squareness: 2.3, wall: .85, slope: .9, taper: .75 };
/** Low, symmetric wireless mouse for the laptop. */
const PEBBLE_SHELL: ShellSpec = { halfWidth: .15, front: .29, back: .28, height: .09, apex: [0, .05], squareness: 2.9, wall: .7, slope: .88, taper: .96 };

/** Shared parts of the two wireless mice; each returns the geometries and materials it owns. */
function buildWirelessMouse(shape: "pebble" | "ergo") {
  const ergo = shape === "ergo", spec = ergo ? ERGO_SHELL : PEBBLE_SHELL;
  const wheelAt = shellPoint(spec, FRONT, .64);
  return {
    wheelAt, sideWheelAt: shellPoint(spec, Math.PI * .96, .42),
    shell: shellGeometry(spec, 56, 16),
    buttons: mouseButtons(spec),
    seam: shellStrip(spec, [FRONT, .12], [FRONT, .84], .003),
    wheel: wheelTread(),
    axle: new THREE.CylinderGeometry(.76, .76, 1.04, 24),
    dpi: ergo ? new THREE.CapsuleGeometry(.006, .02, 3, 8).rotateX(Math.PI / 2) : null,
    dpiAt: shellPoint(spec, FRONT, .79),
    grip: shellBand(spec, .026, ergo ? .22 : .078, .0015, 56),
    // The ergo's rim glows through the rig's teal-to-pink range; the pebble gets a plain dark foot.
    rim: ergo ? shellBand(spec, 0, .012, .003, 44, [.47, .88]) : shellBand(spec, 0, .03, .002),
    thumb: ergo ? shellGeometry(ERGO_THUMB, 32, 8) : null,
    body: new THREE.MeshStandardMaterial(ergo ? { color: "#303947", roughness: .52, metalness: .12 } : { color: "#b2bac3", roughness: .39, metalness: .54 }),
    button: new THREE.MeshStandardMaterial(ergo ? { color: "#455361", roughness: .36, metalness: .32 } : { color: "#e6eaee", roughness: .3, metalness: .28 }),
    rubber: new THREE.MeshStandardMaterial({ color: "#16181c", roughness: .88 }),
    metal: new THREE.MeshStandardMaterial({ color: "#a9afb7", roughness: .26, metalness: .9 }),
    glow: ergo ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) : null,
  };
}

/** The desk mouse. Clicks emit a scoped event rather than clicking page elements. */
export function RetroMouse({
  position = MOUSE_POSITION, rotationY = -0.11, bounds = DESK_AREA, pad = MOUSE_PAD, onInteractionChange, tone = "classic", shape = "box", physics, size = 1,
}: RetroHardwareProps) {
  const { groupRef, begin, hover, leave } = useDeskDrag(bounds, { width: .444 * size, depth: .636 * size, angle: rotationY }, physics, onInteractionChange, true);
  const materials = useHardwareResources(tone);
  const { gl, invalidate } = useThree();
  const button = React.useRef<THREE.Group>(null);
  const press = React.useRef({ held: false, until: 0 });
  // Track only hand motion. A collision, inertial slide or drop off the
  // desk must not steal the cursor from a target just before a click.
  const cursor = React.useRef({ u: .5, v: .5, dirty: false });
  const publishCursor = () => {
    const { u, v } = cursor.current;
    cursor.current.dirty = false;
    window.dispatchEvent(new CustomEvent("storm-hardware-pointer", { detail: { u, v } }));
  };
  useFrame(() => { if (cursor.current.dirty) publishCursor(); });
  // One-button box mouse: soft moulded corners and a button set into a shadow gap.
  const box = React.useMemo(() => shape !== "box" ? null : {
    sole: roundedSlab(.392, .582, .023, .036, .006, 2),
    skirt: roundedSlab(.398, .588, .013, .036, .005, 2),
    shell: roundedSlab(0.386, 0.576, 0.085, 0.034, 0.012, 3),
    recess: roundedSlab(0.352, 0.268, 0.003, 0.014, 0.001),
    button: roundedSlab(.332, .246, .014, .019, .004, 2),
    grip: roundedSlab(.116, .006, .001, .002, .0008),
  }, [shape]);
  const wireless = React.useMemo(() => shape === "box" ? null : buildWirelessMouse(shape), [shape]);
  React.useEffect(() => () => {
    for (const item of Object.values({ ...box, ...wireless })) if (item instanceof THREE.BufferGeometry || item instanceof THREE.Material) item.dispose();
  }, [box, wireless]);
  useFrame((_, delta) => {
    if (!button.current) return;
    const pulse = performance.now() < press.current.until;
    const active = press.current.held || pulse;
    const target = active ? (wireless ? -.005 : -.011) : 0;
    const current = button.current.position.y;
    if (current === target) {
      if (!press.current.held && pulse) invalidate();
      return;
    }
    let y = THREE.MathUtils.damp(current, target, 40, Math.min(delta, 0.04));
    if (Math.abs(y - target) < 0.00015) y = target;
    button.current.position.y = y;
    if (!wireless) gl.shadowMap.needsUpdate = true;
    if (y !== target || (!press.current.held && pulse)) invalidate();
  });
  const release = () => { press.current.held = false; invalidate(); };
  const ergo = shape === "ergo";
  return (
    <>
      {box && <HardwareCable body={groupRef} offset={[0, 0.07, -0.32]} anchor={[0.91, position[1] + 0.035, -0.19]} material={materials.cord} />}
      <group
        ref={groupRef} position={position} rotation={[0, rotationY, 0]} scale={size} onPointerOver={hover} onPointerOut={leave}
        onPointerDown={(event) => {
          const accepted = begin(event, {
            onTap: () => {
              publishCursor();
              window.dispatchEvent(new CustomEvent("storm-hardware-click"));
            },
            onTravel: (dx, dz, precise) => {
              moveCursor(cursor.current, dx, dz, pad, precise);
              cursor.current.dirty = true;
            },
            onEnd: release,
            onDragStart: () => { press.current.until = 0; release(); },
          });
          if (accepted) {
            press.current.held = true;
            press.current.until = performance.now() + 85;
          }
        }}
      >
        {wireless && <group position={[ergo ? .04 : 0, .006, 0]}>
          <mesh geometry={wireless.shell} material={wireless.body} castShadow receiveShadow />
          <mesh geometry={wireless.grip} material={wireless.rubber} raycast={NO_RAYCAST} />
          <mesh geometry={wireless.rim} material={wireless.glow ?? wireless.rubber} raycast={NO_RAYCAST} />
          {wireless.thumb && <>
            {/* Thumb rest tucked under the left flank, with a metal side wheel above it. */}
            <mesh geometry={wireless.thumb} material={wireless.body} position={[-.13, 0, .05]} castShadow />
            <mesh geometry={wireless.wheel} material={wireless.metal} position={[wireless.sideWheelAt.x + .008, wireless.sideWheelAt.y, wireless.sideWheelAt.z]} rotation={[Math.PI / 2, 0, 0]} scale={[.019, .04, .019]} raycast={NO_RAYCAST} />
          </>}
          {wireless.dpi && <mesh geometry={wireless.dpi} material={wireless.metal} position={wireless.dpiAt} raycast={NO_RAYCAST} />}
          <mesh geometry={wireless.seam} material={wireless.rubber} raycast={NO_RAYCAST} />
          <group ref={button}>
            <mesh geometry={wireless.buttons} material={wireless.button} receiveShadow />
          </group>
          <group position={[wireless.wheelAt.x, wireless.wheelAt.y - .009, wireless.wheelAt.z]} rotation={[0, 0, Math.PI / 2]} scale={[.035, ergo ? .034 : .027, .035]}>
            <mesh geometry={wireless.axle} material={wireless.metal} />
            <mesh geometry={wireless.wheel} material={wireless.rubber} castShadow />
          </group>
        </group>}
        {box && <>
          <mesh geometry={box.sole} material={materials.dark} position={[0, .007, 0]} castShadow receiveShadow />
          <mesh geometry={box.skirt} material={materials.side} position={[0, .026, 0]} receiveShadow />
          <mesh geometry={box.shell} material={materials.cream} position={[0, 0.052, 0]} castShadow receiveShadow />
          <mesh geometry={box.recess} material={materials.dark} position={[0, 0.1475, -0.128]} raycast={NO_RAYCAST} />
          <group ref={button}>
            <mesh geometry={box.button} material={materials.light} position={[0, .147, -.128]} castShadow receiveShadow />
            {[-.189, -.174, -.159].map(z => <mesh key={z} geometry={box.grip} material={materials.side} position={[0, .165, z]} raycast={NO_RAYCAST} />)}
          </group>
          <mesh position={[0, 0.07, -0.326]} rotation={[Math.PI / 2, 0, 0]} material={materials.side} castShadow><cylinderGeometry args={[0.016, 0.02, 0.06, 10]} /></mesh>
          {[-0.018, 0, 0.018].map((z) => <mesh key={z} position={[0, 0.07, -0.347 + z]} material={materials.dark} raycast={NO_RAYCAST}><torusGeometry args={[0.018, 0.002, 5, 10]} /></mesh>)}
          <group position={[-0.067, 0.1505, 0.17]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
            {["#809054", "#c2a455", "#bf805c", "#a76e6e", "#81718c", "#678d99"].map((color, index) => <mesh key={color} position={[0, (index - 2.5) * 0.007, 0]}><planeGeometry args={[0.027, 0.005]} /><meshStandardMaterial color={color} roughness={0.8} /></mesh>)}
          </group>
        </>}
      </group>
    </>
  );
}
