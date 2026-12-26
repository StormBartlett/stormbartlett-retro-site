"use client";

import type * as React from "react";
import * as THREE from "three";
import { coolantColor, extrudeRoute, layRibbon, routePoints } from "./coolantLoop";
import { findEgg } from "./eggs";
import type { SwitchTransition } from "./SwordPedestal";

/** Scene extras for the workstation (inside the Canvas). The Rust renderer has no lamps; its glow comes from the decals below. */
export function WorkstationScene(props: {
  active: boolean; leaving: boolean; transition: React.RefObject<SwitchTransition | null>; reduced: boolean; moving: boolean;
}) {
  // Always there, dark for the others: a change in the number of lights makes WebGL compile every material again.
  const on = props.active ? 1 : 0;
  return <><pointLight position={[2.5,.1,.2]} color="#4fd8ff" intensity={1.1 * on} distance={2.4}/><pointLight position={[3.4,.2,-.2]} color="#ff5cc8" intensity={.9 * on} distance={2}/></>;
}

/** Pressing the pump pushes the loop for a few seconds; the mini PC's button blinks its own light. */
const RUSH_MS = 7500;
const pressed = { pump: -Infinity, power: -Infinity };
let logoLit = true;
/** Clickable parts of the GLB, by their `control` property. The whole MacBook answers for its logo, and the mini PC for its button: both are a few pixels wide. */
export function pressWorkstationControl(object?: THREE.Object3D) {
  const name = object?.name ?? "";
  const control: unknown = object?.userData.control ?? (/MacBook/i.test(name) ? "logo" : /Mini[ _]PC/i.test(name) ? "power" : undefined);
  if (control === "logo") logoLit = !logoLit;
  else if (control === "pump" || control === "power") {
    pressed[control as keyof typeof pressed] = performance.now();
    findEgg(control === "pump" ? "overclock" : "homelab");
  }
}
/** 0 at rest, 1 at full tilt: a quick spool up and a slow wind down. */
function rushOf(control: keyof typeof pressed, now: number) {
  const t = (now - pressed[control]) / RUSH_MS;
  return t < 0 || t >= 1 ? 0 : THREE.MathUtils.smoothstep(t, 0, .1) * (1 - THREE.MathUtils.smoothstep(t, .62, 1));
}

let glowTexture: THREE.CanvasTexture | undefined;
/** A soft pool of light. Decals carry every glow, because the Rust renderer has no lamps. */
function glowMap() {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d")!, fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "#ffff"); fade.addColorStop(.4, "#fff6"); fade.addColorStop(1, "#fff0");
  c.fillStyle = fade; c.fillRect(0, 0, 64, 64);
  return glowTexture = new THREE.CanvasTexture(canvas);
}

export type WorkstationDressing = {
  materials: THREE.Material[];
  /** How hard this part is being pushed, 0 to 1. */
  rush: (now: number) => number;
  /** `flowing` is false for reduced motion and hidden pages: only a click changes anything then. */
  update: (now: number, flowing: boolean) => void;
  dispose: () => void;
};
type Update = (now: number, flowing: boolean, dt: number) => void;
const SIDES = 16, FILM = .19;
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * Adds what moves to one part of the workstation: the coolant and its bubbles, along the routes the
 * model carries, the MacBook's logo light, and the colour the machines throw on the desk. Everything
 * is a child of the model, so it travels with a dragged device.
 */
export function dressWorkstation(scene: THREE.Object3D): WorkstationDressing {
  const materials: THREE.Material[] = [], geometries: THREE.BufferGeometry[] = [], updates: Update[] = [];
  const own = <T extends THREE.Object3D>(parent: THREE.Object3D, object: T, name: string, ...extra: (THREE.Material | THREE.BufferGeometry)[]) => {
    object.name = name; parent.add(object);
    for (const item of extra) if (item instanceof THREE.Material) materials.push(item); else geometries.push(item);
    return object;
  };
  const glow = (parent: THREE.Object3D, width: number, depth: number, name: string) => {
    const material = new THREE.MeshBasicMaterial({ map: glowMap(), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    const geometry = new THREE.PlaneGeometry(width, depth), mesh = own(parent, new THREE.Mesh(geometry, material), name, material, geometry);
    mesh.raycast = () => {}; mesh.renderOrder = 2;
    return { mesh, material };
  };
  let tower: THREE.Object3D | undefined, mini = false;
  const routes: THREE.Object3D[] = [], reservoirs: THREE.Object3D[] = [], logos: THREE.Mesh[] = [], logoLights: THREE.Object3D[] = [];
  scene.traverse(object => {
    if (object.parent === scene) { if (/Custom[ _]RTX/i.test(object.name)) tower = object; mini ||= /Mini[ _]PC/i.test(object.name); }
    if (object.userData.route) routes.push(object);
    if (object.userData.reservoir) reservoirs.push(object);
    if (object.userData.halo) logoLights.push(object);
    if (object.userData.control === "logo" && object instanceof THREE.Mesh) logos.push(object);
  });
  const rush = (now: number) => tower ? rushOf("pump", now) : mini ? rushOf("power", now) : 0;

  if (tower && routes.length) {
    const ink = new THREE.Color(), dummy = new THREE.Object3D();
    let flow = 0;
    updates.push((now, _, dt) => { flow += dt * (1.15 + rush(now) * 4.6); });
    /* ---------- Tubes, and the film in the milled channels ---------- */
    const mesh = () => ({ positions: [] as number[], normals: [] as number[], indices: [] as number[] });
    const fluid = mesh(), wall = mesh(), film = mesh();
    /** One entry per ring of the fluid or row of the film: how hot it is there and how far round the loop. */
    type Row = { heat: number; along: number };
    const rings: Row[] = [], rows: Row[] = [], runs: { points: THREE.Vector3[]; radius: number; length: number }[] = [];
    let along = 0;
    for (const { userData } of routes) {
      const corners = (userData.route as string).split(";").map(point => new THREE.Vector3(...point.split(",").map(Number) as [number, number, number]));
      const [cold, hot] = (userData.heat as string).split(",").map(Number), points = routePoints(corners, userData.bend), start = along;
      const row = (i: number) => ({ heat: cold + (hot - cold) * THREE.MathUtils.clamp(i / (points.length - 1), 0, 1), along: 0 });
      if (userData.kind === "film") {
        const count = layRibbon(points, userData.radius, film);
        for (let i = 0; i < count; i++) rows.push({ ...row(i - 3), along: i * .07 });
        continue;
      }
      extrudeRoute(points, userData.radius * .74, SIDES, fluid); extrudeRoute(points, userData.radius, 12, wall);
      points.forEach((point, i) => { if (i) along += point.distanceTo(points[i - 1]); rings.push({ ...row(i), along }); });
      runs.push({ points, radius: userData.radius, length: along - start });
    }
    const geometryOf = ({ positions, normals, indices }: typeof fluid) => {
      const geometry = new THREE.BufferGeometry(), color = new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute("color", color); geometry.setIndex(indices);
      return { geometry, color };
    };
    const { geometry: liquid, color: liquidColor } = geometryOf(fluid), liquidInk = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    own(tower, new THREE.Mesh(liquid, liquidInk), "Coolant", liquidInk, liquid);
    // Under polished acrylic the coolant only tints the metal: a dark, saturated film, never a light of its own.
    const { geometry: sheet, color: sheetColor } = geometryOf(film), sheetInk = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: FILM, depthWrite: false });
    own(tower, new THREE.Mesh(sheet, sheetInk), "Coolant film", sheetInk, sheet).renderOrder = 1;
    const { geometry: glass } = geometryOf(wall), glassInk = new THREE.MeshStandardMaterial({ color: "#d8f1ff", roughness: .1, metalness: .05, transparent: true, opacity: .34, depthWrite: false });
    glass.deleteAttribute("color");
    own(tower, new THREE.Mesh(glass, glassInk), "PETG tubes", glassInk, glass).renderOrder = 1;
    // Neither renderer refracts, so the look of liquid in a round tube is drawn on: deep at the rims, clear
    // through the middle, and one narrow reflection of the softbox above.
    const shading = Float32Array.from({ length: fluid.normals.length / 3 }, (_, i) => {
      const [x, y, z] = [0, 1, 2].map(k => fluid.normals[i * 3 + k]), facing = Math.max(0, x * .88 + y * .16 + z * .42);
      return .16 + .74 * Math.pow(facing, 2.4);
    }), glint = Float32Array.from({ length: shading.length }, (_, i) => {
      const [x, y, z] = [0, 1, 2].map(k => fluid.normals[i * 3 + k]);
      // The softbox itself, and the light it focuses on the far wall of the tube.
      return Math.pow(Math.max(0, x * .66 + y * .66 + z * .36), 22) * .85 + Math.pow(Math.max(0, x * .74 - y * .58 - z * .34), 7) * .20;
    });
    updates.push(now => {
      const push = rush(now) * .95;
      rings.forEach((ring, i) => {
        // Soft bright slugs drift round the loop.
        const wave = .5 + .5 * Math.sin((ring.along - flow) * 4.4), slug = .80 + .32 * wave * wave * wave;
        coolantColor(ring.heat + push, ink);
        for (let j = i * SIDES; j < (i + 1) * SIDES; j++) { const light = shading[j] * slug, shine = glint[j]; liquidColor.setXYZ(j, ink.r * light + shine, ink.g * light + shine, ink.b * light + shine); }
      });
      rows.forEach((row, i) => {
        const wave = .5 + .5 * Math.sin(row.along * 5 - flow * 4.4), light = .20 + .14 * wave * wave;
        coolantColor(row.heat + push, ink); const lit = light * (1 + push * 2);
        for (let j = 0; j < 5; j++) { const edge = j === 0 || j === 4 ? .6 : 1; sheetColor.setXYZ(i * 5 + j, ink.r * lit * edge, ink.g * lit * edge, ink.b * lit * edge); }
      });
      sheetInk.opacity = FILM + push * .36;
      liquidColor.needsUpdate = sheetColor.needsUpdate = true;
    });
    /* ---------- Reservoir ---------- */
    const reservoir = reservoirs[0], radius: number = reservoir?.userData.reservoir ?? 0, level: number = reservoir?.userData.level ?? 0;
    const around = 56, tiers = 26;
    if (reservoir) {
      const tank = new THREE.CylinderGeometry(radius, radius, level, around, tiers).translate(0, level / 2, 0), position = tank.getAttribute("position") as THREE.BufferAttribute;
      position.setUsage(THREE.DynamicDrawUsage);
      const rest = Float32Array.from(position.array), shade = new THREE.Float32BufferAttribute(new Float32Array(rest.length), 3).setUsage(THREE.DynamicDrawUsage);
      tank.setAttribute("color", shade);
      const tankInk = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      own(reservoir, new THREE.Mesh(tank, tankInk), "Reservoir coolant", tankInk, tank).userData.control = "pump";
      // The meniscus, which catches the light all the way round.
      const rim = new THREE.TorusGeometry(radius * .985, .0065, 6, 48).rotateX(Math.PI / 2).translate(0, level, 0), rimInk = new THREE.MeshBasicMaterial({ color: "#d5f1f8", toneMapped: false, transparent: true, opacity: .55, depthWrite: false });
      own(reservoir, new THREE.Mesh(rim, rimInk), "Meniscus", rimInk, rim).raycast = () => {};
      updates.push(now => {
        const push = rush(now);
        for (let i = 0; i < position.count; i++) {
          const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2], angle = Math.atan2(z, x), depth = 1 - y / level;
          // The surface rocks. A round tank of liquid is a lens: bright through the middle, a caustic on the
          // side away from the light, and dark where the wall turns away.
          const top = y > level - .001, lift = top ? (.010 + push * .05) * (Math.sin(angle * 2 + flow * 2.1) + .6 * Math.sin(angle * 3 - flow * 3.3)) * Math.hypot(x, z) / radius : 0;
          if (top) position.setY(i, level + lift);
          const across = (x * -.42 + z * .90) / radius, towards = Math.max(0, (x * .90 + z * .42) / radius);
          const lens = .13 + .50 * Math.pow(towards, 1.5) + .24 * Math.exp(-Math.pow((across + .52) / .20, 2)) * Math.min(1, towards * 3);
          const drift = .5 + .5 * Math.sin(angle * 2 + y * 3.1 + flow * 2.2), body = lens * (.80 + .22 * drift);
          coolantColor(.03 + depth * .10 + drift * .10 + push * 1.1, ink);
          const grey = (ink.r + ink.g + ink.b) / 3, wash = top ? .45 : .26 * (1 - push);
          // One bright line where the liquid meets the glass, then the clear, darker surface behind it.
          const line = !top && y > level * (1 - 1.2 / tiers) ? .10 : 0, surface = top ? .30 : 0;
          shade.setXYZ(i, THREE.MathUtils.lerp(ink.r, grey, wash) * body + line + surface, THREE.MathUtils.lerp(ink.g, grey, wash) * body + line + surface, THREE.MathUtils.lerp(ink.b, grey, wash) * body + line + surface * 1.1);
        }
        position.needsUpdate = shade.needsUpdate = true;
      });
    }
    /* ---------- Bubbles ---------- */
    const inTubes = 64, inTank = reservoir ? 40 : 0, total = runs.reduce((sum, run) => sum + run.length, 0);
    const bubble = new THREE.IcosahedronGeometry(1, 1), bubbleInk = new THREE.MeshBasicMaterial({ color: "#c9ecf7", toneMapped: false });
    const bubbles = own(tower, new THREE.InstancedMesh(bubble, bubbleInk, inTubes + inTank), "Coolant bubbles", bubbleInk, bubble);
    bubbles.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bubbles.raycast = () => {}; bubbles.frustumCulled = false;
    updates.push(() => {
      for (let i = 0; i < inTubes; i++) {
        let d = (hash(i) * total + flow * (.75 + hash(i + 40) * .5)) % total, run = 0;
        while (run < runs.length - 1 && d > runs[run].length) d -= runs[run++].length;
        const { points, radius: tube, length } = runs[run], f = Math.min(.9999, d / length) * (points.length - 1), k = Math.floor(f);
        dummy.position.lerpVectors(points[k], points[k + 1], f - k);
        // Air rides against the wall of the tube, on the side facing the glass.
        const spin = hash(i + 9) * 2.4 - 1.2;
        dummy.position.x += Math.cos(spin) * tube * .70; dummy.position.y += Math.sin(spin) * tube * .70;
        dummy.scale.setScalar(tube * (.05 + hash(i + 3) ** 2 * .11)); dummy.updateMatrix(); bubbles.setMatrixAt(i, dummy.matrix);
      }
      for (let i = 0; i < inTank; i++) {
        const rise = (hash(i + 70) + flow * (.16 + hash(i + 90) * .2)) % 1, angle = hash(i + 80) * 6.28 + rise * 5, near = Math.min(1, (1 - rise) * 9, rise * 9);
        dummy.position.set(Math.cos(angle) * radius, rise * (level - .03), Math.sin(angle) * radius).add(reservoir.position);
        dummy.scale.setScalar((.005 + hash(i + 60) ** 3 * .016) * near + 1e-5); dummy.updateMatrix(); bubbles.setMatrixAt(inTubes + i, dummy.matrix);
      }
      bubbles.instanceMatrix.needsUpdate = true;
    });
    /* ---------- What it throws around it ---------- */
    const pool = (position: [number, number, number], size: [number, number], heat: number, strength: number, wallward = false) => {
      const { mesh, material } = glow(tower!, ...size, "Coolant glow");
      mesh.position.set(...position); if (wallward) mesh.rotation.y = Math.PI / 2; else mesh.rotation.x = -Math.PI / 2;
      updates.push(now => { const push = rush(now); coolantColor(heat + push, material.color); material.opacity = strength * (.88 + .12 * Math.sin(now * .0016) + push * 1.1); });
    };
    pool([0, .02, 3.5], [4.2, 3.2], 0, .34); pool([2.3, .02, .2], [3.6, 5.6], .85, .26);
    // Inside: colour on the white tray behind the reservoir and the hot end of the loop.
    pool([-.49, 2.5, .82], [2.6, 3.8], .06, .42, true); pool([-.49, 3.5, -1.5], [2.6, 2.6], .95, .30, true);
  }

  if (logos.length) {
    const material = logos[0].material as THREE.MeshStandardMaterial, lit = material.emissiveIntensity, off = new THREE.Color("#7d838b"), on = material.color.clone(), light = material.emissive.clone();
    const halos = logoLights.map(node => { const size = node.userData.halo as number, halo = glow(node, size * 5.2, size * 4.6, "Logo halo"); halo.mesh.position.z = .012; return halo; });
    const root = scene.children[0], spill = glow(root, 3.9, 2.6, "Logo light on the desk");
    spill.mesh.position.set(0, .015, 1.35); spill.mesh.rotation.x = -Math.PI / 2;
    let level = logoLit ? 1 : 0;
    updates.push((now, flowing, dt) => {
      level = flowing ? THREE.MathUtils.damp(level, logoLit ? 1 : 0, 7, dt) : logoLit ? 1 : 0;
      const breath = level * (flowing ? .93 + .07 * Math.sin(now * .0014) : 1);
      material.color.lerpColors(off, on, level); material.emissive.copy(light); material.emissiveIntensity = lit * breath;
      halos.forEach(halo => { halo.material.color.set("#dcebff"); halo.material.opacity = .50 * breath; });
      spill.material.color.set("#cfe2ff"); spill.material.opacity = .13 * breath;
    });
  }
  let before = 0;
  const update = (now: number, flowing: boolean) => { const dt = Math.min(.08, Math.max(0, now - before) / 1000); before = now; updates.forEach(run => run(now, flowing, dt)); };
  update(performance.now(), false);
  return { materials, rush, update: (now, flowing) => { if (flowing || logos.length) update(now, flowing); }, dispose: () => geometries.forEach(geometry => geometry.dispose()) };
}
