import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as React from "react";
import * as THREE from "three";
import { agentsBox, flatPin, glassesOverlay, isWorn, PANEL, panelScale, REMOVE_MS, setWorn, toggleWorn, useWorn, WEAR_MS, wearPose, wornCamera, wornOffset, wornScale, wornSize } from "./glasses";
import { quadMatrix3d, roundedRect, transitionAmount } from "./hardwareScene";
import type { SwitchTransition } from "./SwordPedestal";

type Props = {
  active: boolean; leaving: boolean; transition: React.RefObject<SwitchTransition | null>; reduced: boolean;
  /** The glasses' own panel, also while it is on its way out. `offset` is how far the rig has been dragged. */
  screen: { position: [number, number, number]; width: number; height: number; offset: THREE.Vector3; radius: number; cssWidth: number };
  /** Changes when the desk is put back in order. */
  home: number;
};

/** The glasses on their stand, relative to the desk centre (build_hardware.py: spatial). */
const STAND = new THREE.Vector3(0, -1.0, .995);
/** The desk view may not look up from under the desk; worn, the view is exactly level. */
const LEVEL = Math.PI / 2, DESK_LIMIT = Math.PI / 2.02;
const ignore = () => {};
const smooth = (x: number) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

function useDisposable<T extends { dispose(): void }>(make: () => T, deps: React.DependencyList): T {
  const value = React.useMemo(make, deps); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/use-memo
  React.useEffect(() => () => value.dispose(), [value]);
  return value;
}

/**
 * The glasses generation (inside the Canvas). The glasses are a GLB and the panel is the live desktop;
 * here are the panel's glass edge and back, and the flight to the visitor's face.
 * Nothing moves by itself: once the glasses are on or off the scene asks for no more frames.
 */
export function SpatialScene(props: Props) {
  if (!props.active && !props.leaving) return null;
  return <Projection {...props}/>;
}

function Projection({ active, transition, reduced, screen, home }: Props) {
  const { scene, gl, camera, size, controls, events, invalidate } = useThree();
  const worn = useWorn(), { width, height } = screen, radius = screen.radius * width / screen.cssWidth;
  const back = useDisposable(() => new THREE.ShapeGeometry(roundedRect(new THREE.Shape(), width / 2, height / 2, radius) as THREE.Shape, 8), [width, height, radius]);
  const edge = useDisposable(() => {
    const shape = roundedRect(new THREE.Shape(), width / 2 + .004, height / 2 + .004, radius + .004) as THREE.Shape;
    shape.holes.push(roundedRect(new THREE.Path(), width / 2, height / 2, radius, true));
    return new THREE.ExtrudeGeometry(shape, { depth: .022, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -.022);
  }, [width, height, radius]);

  const desk = React.useRef<THREE.Group>(null!), panel = React.useRef<THREE.Group>(null!);
  const rear = React.useRef<THREE.MeshBasicMaterial>(null!), rim = React.useRef<THREE.MeshBasicMaterial>(null!);

  /* ---------- Putting them on ---------- */
  const wear = React.useRef({ value: 0, from: 0, to: 0, start: 0, base: new THREE.Vector3(), glasses: null as THREE.Object3D | null });
  const view = React.useRef({ saved: null as THREE.Vector3 | null, from: new THREE.Vector3(), to: new THREE.Vector3(), flying: false });
  const orbit = controls as (THREE.EventDispatcher & { target: THREE.Vector3; maxPolarAngle: number }) | null;
  const v = React.useMemo(() => ({
    home: new THREE.Matrix4(), position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), rise: new THREE.Vector3(), eye: new THREE.Vector3(), a: new THREE.Vector3(),
    forward: new THREE.Vector3(), face: new THREE.Quaternion(), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), spherical: new THREE.Spherical(), other: new THREE.Spherical(), hover: false,
  }), []);
  React.useEffect(() => {
    const state = wear.current;
    if (state.value === 0 && worn) state.base.copy(screen.offset);
    if (state.to === Number(worn)) return;
    Object.assign(state, { from: state.value, to: Number(worn), start: performance.now() });
    // Leaving for another computer takes them off as well, but then the camera belongs to that computer (SceneFraming).
    if (transition.current) { view.current.flying = false; view.current.saved = null; }
    else if (orbit) {
      const current = v.position.copy(camera.position).sub(orbit.target);
      if (worn && !view.current.saved) view.current.saved = current.clone();
      view.current.from.copy(current);
      view.current.to.copy(worn ? v.a.set(...wornCamera(size.width, size.height).position) : view.current.saved ?? current);
      view.current.flying = true;
      orbit.maxPolarAngle = LEVEL;
      if (!worn) view.current.saved = null;
    }
    invalidate();
    // Only the switch itself starts a flight; a resize while worn belongs to SceneFraming.
  }, [worn, camera, orbit, screen, invalidate, v]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    // Any hand on the view wins over the flight.
    const stop = () => { view.current.flying = false; };
    window.addEventListener("wheel", stop, true); window.addEventListener("pointerdown", stop, true);
    return () => { window.removeEventListener("wheel", stop, true); window.removeEventListener("pointerdown", stop, true); };
  }, []);
  React.useEffect(() => { glassesOverlay.place = invalidate; return () => { glassesOverlay.place = ignore; }; }, [invalidate]);
  // Tidying the desk (or losing the graphics context) forgets where everything was.
  React.useEffect(() => { wear.current.base.set(0, 0, 0); }, [home]);
  // That has also cleared the offset that holds the panel in front of the visitor; a new page size changes it.
  React.useEffect(() => {
    if (isWorn() && wear.current.value === 1) { screen.offset.set(...wornOffset(size.width, size.height)); panelScale.value = wornScale(size.width, size.height); invalidate(); }
  }, [home, screen, size, invalidate]);
  React.useEffect(() => {
    const state = wear.current, input = events.connected as HTMLElement | undefined;
    return () => { setWorn(false); panelScale.value = 1; restore(state.glasses); if (orbit) orbit.maxPolarAngle = DESK_LIMIT; if (input?.style) input.style.cursor = ""; };
  }, [events, orbit]);

  /** Before SceneFraming (-.5), which keeps the camera locked to the panel this moves. */
  useFrame(() => {
    const state = wear.current;
    if (!state.glasses?.parent) {
      state.glasses = scene.getObjectByName("Spatial_glasses") ?? null;
      if (state.glasses && !state.glasses.userData.rest) state.glasses.userData.rest = { position: state.glasses.position.clone(), quaternion: state.glasses.quaternion.clone() };
    }
    if (state.value === state.to) return;
    const span = (state.to ? WEAR_MS : REMOVE_MS) * Math.abs(state.to - state.from);
    const t = reduced || span <= 0 ? 1 : Math.min(1, (performance.now() - state.start) / span);
    state.value = t >= 1 ? state.to : THREE.MathUtils.lerp(state.from, state.to, t);
    const pose = wearPose(state.value);
    screen.offset.copy(state.base).lerp(v.a.set(...wornOffset(size.width, size.height)), pose.windows);
    panelScale.value = THREE.MathUtils.lerp(1, wornScale(size.width, size.height), pose.windows);
    if (view.current.flying && orbit) {
      // Swing round the panel rather than through it.
      const k = state.to ? pose.camera : 1 - pose.camera, from = v.spherical.setFromVector3(view.current.from), to = v.other.setFromVector3(view.current.to);
      const turn = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
      from.set(THREE.MathUtils.lerp(from.radius, to.radius, k), THREE.MathUtils.lerp(from.phi, to.phi, k), from.theta + turn * k);
      camera.position.setFromSpherical(from).add(orbit.target);
      if (t >= 1) view.current.flying = false;
    }
    if (t >= 1 && orbit && !state.to) orbit.maxPolarAngle = DESK_LIMIT;
    invalidate();
  }, -.6);

  useFrame(() => {
    const change = transition.current, state = wear.current, pose = wearPose(state.value), { base } = state;
    const t = change ? transitionAmount(performance.now(), change.start, reduced, change.duration) : 1;
    // The rig stays hidden until it is compiled; its projection waits with it.
    let rig = state.glasses?.parent ?? null;
    while (rig?.parent && rig.parent !== scene) rig = rig.parent;
    const lit = !rig?.visible ? 0 : active ? smooth((t - .35) / .65) : 1 - smooth(t / .5), still = state.value === 0;
    desk.current.visible = panel.current.visible = lit > .002;
    if (still) base.copy(screen.offset);
    desk.current.position.copy(base);
    panel.current.position.set(...screen.position).add(screen.offset); panel.current.scale.setScalar(panelScale.value);
    rear.current.opacity = lit * .82;
    // Drawn glass has a bright edge of its own.
    rim.current.opacity = glassesOverlay.painted ? 0 : lit * .35;

    /* The flight: off the stand, round to face away, then past the camera. */
    const glasses = state.glasses, rest = glasses?.userData.rest as Rest | undefined;
    if (glasses?.parent && rest) {
      if (still) restore(glasses);
      else if (state.value === 1) glasses.visible = false;
      else {
        glasses.parent.updateWorldMatrix(true, false);
        v.home.compose(rest.position, rest.quaternion, v.scale.set(1, 1, 1)).premultiply(glasses.parent.matrixWorld).decompose(v.position, v.quaternion, v.scale);
        const f = pose.flight;
        camera.updateMatrixWorld(); camera.getWorldDirection(v.forward);
        v.eye.copy(camera.position).addScaledVector(v.forward, .12); v.rise.copy(v.position).add(v.a.set(0, .5, .8));
        // Quadratic curve: up first, then away to the eye.
        v.position.multiplyScalar((1 - f) ** 2).addScaledVector(v.rise, 2 * f * (1 - f)).addScaledVector(v.eye, f * f);
        v.quaternion.slerp(v.face.copy(camera.quaternion).multiply(v.turn), smooth(f / .8));
        glasses.position.copy(glasses.parent.worldToLocal(v.position));
        glasses.quaternion.copy(glasses.parent.getWorldQuaternion(v.face).invert().multiply(v.quaternion));
        glasses.visible = f < .985;
        gl.shadowMap.needsUpdate = true;
      }
    }

    /* The overlay is plain DOM; move it with the frame it belongs to. */
    const { root, chip, agents } = glassesOverlay;
    root?.style.setProperty("--worn", pose.lens.toFixed(3));
    if (agents) {
      // Pinned in the room beside the panel, so it turns with it. Behind the panel there is nothing to read.
      const box = agentsBox(size.width, size.height), unit = PANEL.width * panelScale.value / wornSize(size.width, size.height).width, ahead = box && v.a.copy(camera.position).sub(panel.current.position).normalize().z > .15;
      if (box && ahead) {
        const quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([right, down]) => {
          v.a.set((box.x + right * box.width - size.width / 2) * unit, (size.height / 2 - box.y - down * box.height) * unit, 0).add(panel.current.position).project(camera);
          return [(v.a.x + 1) / 2 * size.width, (1 - v.a.y) / 2 * size.height] as [number, number];
        });
        agents.style.transform = flatPin(box.width, box.height, quad) ?? quadMatrix3d(box.width, box.height, quad);
      }
      agents.style.visibility = ahead ? "" : "hidden";
    }
    if (!chip) return;
    v.a.set(.36, STAND.y, STAND.z).add(base).project(camera);
    const wide = chip.offsetWidth, k = pose.lens, dock = (size.height + wornSize(size.width, size.height).height) / 2;
    // Beside the glasses, or on an upright phone, where that would cover the desk, below it.
    const upright = size.width < size.height;
    const x = upright ? (size.width - wide) / 2 : THREE.MathUtils.clamp((v.a.x + 1) / 2 * size.width + 14, 8, size.width - wide - 8), y = THREE.MathUtils.clamp((1 - v.a.y) / 2 * size.height + (upright ? 110 : -22), 64, size.height - 64);
    const place = `translate(${Math.round(THREE.MathUtils.lerp(x, (size.width - wide) / 2, k))}px,${Math.round(THREE.MathUtils.lerp(y, Math.min(dock + 20, size.height - 64), k))}px)`;
    chip.style.transform = place;
    chip.style.opacity = String(lit * (1 - Math.sin(Math.PI * k)));
  });

  /*
   * The glass shows the desk behind it, but on the page the panel is a hole in this very picture. So the
   * scene is drawn once more without the hole: in every frame that turns the view, and now and then while
   * something small moves on the desk. This runs after everything else, because this part of the scene arrives last.
   */
  const painted = React.useRef({ view: new THREE.Matrix4(), at: 0, by: null as unknown });
  useFrame(() => {
    const paint = glassesOverlay.painted, last = painted.current, now = performance.now();
    if (!paint || !active || (last.by === paint && last.view.equals(camera.matrixWorld) && now - last.at < 400)) return;
    last.view.copy(camera.matrixWorld); last.at = now; last.by = paint;
    const hole = scene.children.find(child => child.renderOrder === -1), own = panel.current;
    const were = [hole?.visible, own.visible];
    if (hole) hole.visible = false;
    own.visible = false;
    gl.render(scene, camera);
    paint(gl.domElement);
    if (hole) hole.visible = were[0]!;
    own.visible = were[1]!;
  });

  const look = (on: boolean) => {
    v.hover = on;
    const input = events.connected as HTMLElement | undefined;
    if (input?.style) input.style.cursor = on ? "pointer" : "";
  };
  const glass = { transparent: true, depthWrite: false, toneMapped: false, opacity: 0 } as const;
  return <>
    <group ref={desk} visible={false} name="spatial-stand">
      {/* A generous target round the glasses; the stand underneath still handles a drag. */}
      <mesh visible={false} position={STAND} onPointerOver={() => { if (!isWorn()) look(true); }} onPointerOut={() => { if (v.hover) look(false); }}
        onClick={(event: ThreeEvent<MouseEvent>) => { if (event.delta < 7 && active && !transition.current && !isWorn()) { event.stopPropagation(); look(false); toggleWorn(); } }}>
        <boxGeometry args={[.8, .34, .5]}/><meshBasicMaterial/>
      </mesh>
    </group>
    <group ref={panel} visible={false} name="spatial-panel">
      <mesh geometry={back} raycast={ignore} position={[0, 0, -.018]} rotation={[0, Math.PI, 0]} renderOrder={6}><meshBasicMaterial ref={rear} color="#14171e" {...glass}/></mesh>
      <mesh geometry={edge} raycast={ignore} renderOrder={7}><meshBasicMaterial ref={rim} color="#dfe4ec" {...glass}/></mesh>
    </group>
  </>;
}

type Rest = { position: THREE.Vector3; quaternion: THREE.Quaternion };
/** Back on the stand, exactly as the model was built. */
function restore(glasses: THREE.Object3D | null) {
  const rest = glasses?.userData.rest as Rest | undefined;
  if (!glasses || !rest || (glasses.visible && glasses.position.equals(rest.position))) return;
  glasses.position.copy(rest.position); glasses.quaternion.copy(rest.quaternion); glasses.visible = true;
}
