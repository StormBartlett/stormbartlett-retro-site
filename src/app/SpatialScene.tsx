import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import * as React from "react";
import * as THREE from "three";
import { COASTER, GRIP, POMMEL, reach, STAND_TOP, type AirView, type Point } from "./air";
import { airDesk, type Anchors } from "./airDesk";
import { deskStatus } from "./deskStatus";
import { glassesOverlay, isWorn, PANEL, REMOVE_MS, setWorn, toggleWorn, useWorn, WEAR_MS, wearPose, wornCamera, wornDistance, wornOffset, wornSize } from "./glasses";
import { transitionAmount } from "./hardwareScene";
import type { SwitchTransition } from "./SwordPedestal";

type Props = {
  active: boolean; leaving: boolean; transition: React.RefObject<SwitchTransition | null>; reduced: boolean;
  /** The middle of the view. `offset` is how far the rig has been dragged, and worn, how far that is from the stand. */
  screen: { position: [number, number, number]; offset: THREE.Vector3 };
  /** Changes when the desk is put back in order. */
  home: number;
};

/** The glasses on their stand, relative to the desk centre (build_hardware.py: spatial). */
const STAND = new THREE.Vector3(0, -1.0, .995);
/** The desk view may not look up from under the desk; worn, the view is exactly level. */
const LEVEL = Math.PI / 2, DESK_LIMIT = Math.PI / 2.02;
const ignore = () => {};
const smooth = (x: number) => { const t = THREE.MathUtils.clamp(x, 0, 1); return t * t * (3 - 2 * t); };

/**
 * The glasses generation (inside the Canvas). The glasses are a GLB; here is their flight to the visitor's
 * face, and the view from there that airDesk.ts needs to hang the windows and the cord in the room.
 * Nothing moves by itself: once the glasses are on or off the scene asks for no more frames.
 */
export function SpatialScene(props: Props) {
  if (!props.active && !props.leaving) return null;
  return <Projection {...props}/>;
}

function Projection({ active, transition, reduced, screen, home }: Props) {
  const { scene, gl, camera, size, controls, events, invalidate } = useThree();
  const worn = useWorn(), desk = React.useRef<THREE.Group>(null!);

  /* ---------- Putting them on ---------- */
  const wear = React.useRef({ value: 0, from: 0, to: 0, start: 0, base: new THREE.Vector3(), glasses: null as THREE.Object3D | null });
  const view = React.useRef({ saved: null as THREE.Vector3 | null, from: new THREE.Vector3(), to: new THREE.Vector3(), flying: false });
  const orbit = controls as (THREE.EventDispatcher & { target: THREE.Vector3; maxPolarAngle: number }) | null;
  const v = React.useMemo(() => ({
    home: new THREE.Matrix4(), position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), rise: new THREE.Vector3(), eye: new THREE.Vector3(), a: new THREE.Vector3(),
    forward: new THREE.Vector3(), face: new THREE.Quaternion(), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), spherical: new THREE.Spherical(), other: new THREE.Spherical(), hover: false,
    air: new THREE.Matrix4(), look: new THREE.Matrix4(), cup: null as THREE.Object3D | null,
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
    if (isWorn() && wear.current.value === 1) { screen.offset.set(...wornOffset(size.width, size.height)); invalidate(); }
  }, [home, screen, size, invalidate]);
  React.useEffect(() => {
    const state = wear.current, input = events.connected as HTMLElement | undefined;
    return () => { setWorn(false); restore(state.glasses); if (orbit) orbit.maxPolarAngle = DESK_LIMIT; if (input?.style) input.style.cursor = ""; };
  }, [events, orbit]);

  // The next computer gets the desktop back, whole, before its first frame.
  React.useLayoutEffect(() => { airDesk.attach(active); return () => airDesk.attach(false); }, [active]);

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
    desk.current.visible = lit > .002;
    if (still) base.copy(screen.offset);
    desk.current.position.copy(base);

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
    const { root, chip } = glassesOverlay;
    root?.style.setProperty("--worn", pose.lens.toFixed(3));
    /* The same frame, as the air sees it: its middle is the point the view turns about. */
    const unit = PANEL.width / wornSize(size.width, size.height).width, center = v.rise.set(...screen.position).add(screen.offset), upright = size.width < size.height * .9 || size.width < 700;
    const toAir = ([x, y, z]: Point, from = center): Point => [(x - from.x) / unit, (from.y - y) / unit, (z - from.z) / unit];
    camera.updateMatrixWorld();
    v.look.makeScale(unit, -unit, unit).setPosition(center).premultiply(v.air.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const air: AirView = { matrix: v.look.elements, eye: toAir(camera.position.toArray() as Point), focal: wornDistance(size.width, size.height), width: size.width, height: size.height };
    if (!deskStatus.cup) v.cup = null; else if (!v.cup?.parent) v.cup = standingCup(scene);
    const pommel = toAir(POMMEL, v.a.set(...screen.position).add(v.eye.set(...wornOffset(size.width, size.height)))), far = reach(size.height);
    const anchors: Anchors = {
      tie: toAir(upright ? [STAND_TOP[0] + base.x, STAND_TOP[1], STAND_TOP[2] + base.z] : GRIP), cup: toAir(v.cup ? v.cup.getWorldPosition(v.a).toArray() as Point : COASTER),
      standing: !!v.cup, pommel: size.height / 2 + pommel[1] * far / (far - pommel[2]), spread: 1 / unit,
    };
    airDesk.frame(air, active || state.value > 0 ? pose.windows : 0, anchors);
    if (!chip) return;
    v.a.set(.36, STAND.y, STAND.z).add(base).project(camera);
    const wide = chip.offsetWidth, k = pose.lens;
    // Beside the glasses, or on an upright phone, where that would cover the desk, below it. Worn, over the nose of the frame.
    const x = upright ? (size.width - wide) / 2 : THREE.MathUtils.clamp((v.a.x + 1) / 2 * size.width + 14, 8, size.width - wide - 8), y = THREE.MathUtils.clamp((1 - v.a.y) / 2 * size.height + (upright ? 110 : -22), 64, size.height - 64);
    const place = `translate(${Math.round(THREE.MathUtils.lerp(x, (size.width - wide) / 2, k))}px,${Math.round(THREE.MathUtils.lerp(y, size.height - (upright ? 82 : size.height < 760 ? 92 : 118), k))}px)`;
    chip.style.transform = place;
    chip.style.opacity = String(lit * (1 - Math.sin(Math.PI * k)));
  });

  const look = (on: boolean) => {
    v.hover = on;
    const input = events.connected as HTMLElement | undefined;
    if (input?.style) input.style.cursor = on ? "pointer" : "";
  };
  return <group ref={desk} visible={false} name="spatial-stand">
      {/* A generous target round the glasses; the stand underneath still handles a drag. */}
      <mesh visible={false} position={STAND} onPointerOver={() => { if (!isWorn()) look(true); }} onPointerOut={() => { if (v.hover) look(false); }}
        onClick={(event: ThreeEvent<MouseEvent>) => { if (event.delta < 7 && active && !transition.current && !isWorn()) { event.stopPropagation(); look(false); toggleWorn(); } }}>
        <boxGeometry args={[.8, .34, .5]}/><meshBasicMaterial/>
      </mesh>
    </group>;
}

/** The cup that is on the desk now: every computer has its own, and the others are hidden. */
function standingCup(scene: THREE.Object3D) {
  let cup: THREE.Object3D | null = null;
  scene.traverseVisible(object => { if (object.name === "cappuccino") cup = object; });
  return cup;
}

type Rest = { position: THREE.Vector3; quaternion: THREE.Quaternion };
/** Back on the stand, exactly as the model was built. */
function restore(glasses: THREE.Object3D | null) {
  const rest = glasses?.userData.rest as Rest | undefined;
  if (!glasses || !rest || (glasses.visible && glasses.position.equals(rest.position))) return;
  glasses.position.copy(rest.position); glasses.quaternion.copy(rest.quaternion); glasses.visible = true;
}
