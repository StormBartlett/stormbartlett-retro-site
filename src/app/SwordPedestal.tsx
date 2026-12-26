"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DESK_SLAB } from "./deskView";
import { stoneGeometry, STONE_TOP, swordBladeGeometry } from "./peripheralGeometry";
import { addPixelDissolve, boxProjectUVs, HARDWARE_FX, SWITCH_POSITION, transitionAmount, type TransitionMode } from "./hardwareScene";
import { crackGeometry, dialAngle, dialTexture, DIAL_RADIUS, DIAL_TOP, numeralGeometry, numeralGlow, pointerGeometry, seeded, stoneTexture } from "./pedestalDial";
import { allEggsFound, findEgg, useFoundEggs } from "./eggs";
import styles from "./HardwareGallery.module.css";

export type SwitchTransition = { from: string; to: string; start: number; mode: TransitionMode; duration: number };
/** Short sword reactions: a refusal rattle on the first machine, a hint hum on the last, and the pull itself. */
export type SwordCue = { kind: "rattle" | "hum" | "pull"; start: number };

/** Guard height above the desk; .55 of blade shows above the stone, .35 stays buried. */
const GUARD_Y = .93;
const PULL_LIFT = .94;
export const PULL_RISE_MS = 300;
const CUE_MS = { rattle: 420, hum: 1300 };
/** How long the stone button has to be held for the whole dial to light up. */
const HOLD_MS = 1500;
/** A tap is quicker than the eye: the button stays down at least this long. */
const PRESS_MS = 120;
/** Hit areas follow the stone on screen, but never shrink below a fingertip. World units, then minimum CSS pixels. */
const BUTTON_HIT = { width: .3, height: .28, min: [48, 48] }, SWORD_HIT = { width: .34, height: .56, min: [40, 58] };
const CHIPS = 16, NUMERALS = [0, 1, 2, 3];
const smooth = (t: number) => { const x = THREE.MathUtils.clamp(t, 0, 1); return x * x * (3 - 2 * x); };

/** One sword lift/rattle model, shared by the pedestal, its light and the warp effects. */
export function swordPose(now: number, cue: SwordCue | null, change: SwitchTransition | null, reduced: boolean) {
  let lift = 0, shake = 0, hum = 0;
  if (cue?.kind === "pull") {
    const phase = (now - cue.start) / PULL_RISE_MS;
    lift = reduced ? PULL_LIFT : PULL_LIFT * smooth((phase - .16) / .84);
    if (!reduced) shake = .034 * Math.sin(phase * 21) * (1 - smooth(phase * 1.6));
    if (change?.mode === "warp") {
      const t = transitionAmount(now, change.start, reduced, change.duration);
      lift *= 1 - smooth((t - .72) / .28);
    }
  } else if (cue && !reduced) {
    const age = now - cue.start, span = CUE_MS[cue.kind];
    if (age < span) {
      const fade = 1 - age / span;
      shake = Math.sin(age / (cue.kind === "hum" ? 18 : 28)) * fade * (cue.kind === "hum" ? .018 : .055);
      lift = cue.kind === "rattle" ? Math.max(0, Math.sin(age / 60)) * .025 * fade : 0;
      hum = cue.kind === "hum" ? Math.sin(Math.PI * age / span) : 0;
    }
  }
  return { lift, shake, hum };
}

export function cueActive(now: number, cue: SwordCue | null) {
  return !!cue && (cue.kind === "pull" || now - cue.start < CUE_MS[cue.kind]);
}

/** Brass plate with the machine's number engraved; the name lives in the accessible label. */
function plaqueTexture(index: number) {
  const canvas = document.createElement("canvas"); canvas.width = 192; canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#b8924a"; ctx.fillRect(0, 0, 192, 96);
  ctx.fillStyle = "#14181d"; ctx.fillRect(7, 7, 178, 82);
  ctx.strokeStyle = "#6f5526"; ctx.lineWidth = 2; ctx.strokeRect(8, 8, 176, 80);
  ctx.fillStyle = "#f0cf86"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "bold 58px Georgia, 'Times New Roman', serif"; ctx.fillText(["I", "II", "III", "IV"][index] ?? String(index + 1), 96, 51);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

/** Stone face: centre height, distance from the axis and backward lean of the body tier's flats. */
const FACE = { y: .22, apothem: .248 * Math.cos(Math.PI / 8), tilt: -Math.atan(.04 * Math.cos(Math.PI / 8) / .19) };
/** Three carved marks, each a few strokes as [x, y, length, angle]. */
const RUNES: [number, number, number, number][][] = [
  [[0, 0, .07, 0], [.012, .014, .034, -.8], [.012, -.012, .034, .8]],
  [[-.012, 0, .07, 0], [.012, 0, .07, 0], [0, 0, .04, -.75]],
  [[0, 0, .07, 0], [0, .012, .04, .9], [0, -.012, .04, .9]],
];

/** Original sword geometry built once: faceted blade, winged guard, wrapped grip, brass fittings. */
function useSwordParts() {
  const parts = React.useMemo(() => {
    const guard = new THREE.Shape();
    guard.moveTo(0, .052); guard.quadraticCurveTo(.11, .03, .215, .105); guard.quadraticCurveTo(.2, .03, .1, 0);
    guard.lineTo(.05, -.012); guard.lineTo(0, -.07); guard.lineTo(-.05, -.012); guard.lineTo(-.1, 0);
    guard.quadraticCurveTo(-.2, .03, -.215, .105); guard.quadraticCurveTo(-.11, .03, 0, .052);
    const guardGeometry = new THREE.ExtrudeGeometry(guard, { depth: .03, bevelEnabled: true, bevelThickness: .009, bevelSize: .007, bevelSegments: 2, steps: 1, curveSegments: 10 });
    guardGeometry.translate(0, 0, -.015);
    const lathe = (points: [number, number][], segments = 16) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
    const brass = mergeGeometries([
      lathe([[0, .046], [.031, .046], [.031, .064], [.022, .07]]),
      lathe([[.02, .25], [.03, .254], [.03, .266], [.021, .272], [.036, .288], [.041, .304], [.035, .322], [.019, .333], [0, .336]]),
    ])!;
    const grip = lathe([[.02, .066], [.0235, .12], [.0235, .19], [.02, .252]], 12);
    const wraps = mergeGeometries([0, 1, 2, 3, 4, 5, 6].map(i => new THREE.TorusGeometry(.0235, .0034, 4, 14).rotateX(Math.PI / 2).translate(0, .09 + i * .023, 0)))!;
    const gems = mergeGeometries([1, -1].map(side => new THREE.OctahedronGeometry(.024).scale(1, 1.25, .55).translate(0, .012, side * .026)))!;
    const runes = mergeGeometries(Array.from({ length: 7 }, (_, face) => RUNES[face % RUNES.length].map(([x, y, length, angle]) =>
      new THREE.BoxGeometry(.008, length, .004).rotateZ(angle).translate(x, y, 0).rotateX(FACE.tilt).translate(0, FACE.y, FACE.apothem + .001).rotateY((face + 1) * Math.PI / 4))).flat())!;
    // Flat faces, not corners, point at the camera.
    const stone = boxProjectUVs(stoneGeometry().rotateY(Math.PI / 8), 2.3);
    const spiral = mergeGeometries([0,Math.PI].map(phase=>{
      const path=Array.from({length:65},(_,i)=>{
        const t=i/64,angle=t*9.5+phase,r=.105+.18*Math.sin(t*Math.PI);
        return new THREE.Vector3(r*Math.cos(angle),t*1.62,r*Math.sin(angle));
      });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),72,.009,5,false);
    }))!;
    return { spiral, cracks: crackGeometry(), pointer: pointerGeometry(), numeral1: numeralGeometry(0), numeral2: numeralGeometry(1), numeral3: numeralGeometry(2), numeral4: numeralGeometry(3), bladeGeometry: swordBladeGeometry(), guardGeometry, brass, grip, wraps, gems, runes, stone };
  }, []);
  React.useEffect(() => () => Object.values(parts).forEach(geometry => geometry.dispose()), [parts]);
  return parts;
}

export function SwordPedestal({ index, canPull, busy, onForward, onPull, onWarm, deskY, oldDeskY, scale, oldScale, transition, cue, reduced, portalRef, reveal }: {
  index: number; canPull: boolean; busy: boolean; onForward: () => void; onPull: () => void; onWarm: () => void;
  deskY: number; oldDeskY: number; scale: number; oldScale: number; transition: React.RefObject<SwitchTransition | null>;
  cue: React.RefObject<SwordCue | null>; reduced: boolean; portalRef: React.RefObject<HTMLDivElement>;
  /** Shared intro reveal: the pedestal materialises with the first computer. */
  reveal?: { value: number; outgoing?: { value: number } };
}) {
  const invalidate = useThree(state => state.invalidate), camera = useThree(state => state.camera), size = useThree(state => state.size);
  const { spiral, cracks, pointer, numeral1, numeral2, numeral3, numeral4, bladeGeometry, guardGeometry, brass, grip, wraps, gems, runes, stone } = useSwordParts();
  const hours = [numeral1, numeral2, numeral3, numeral4];
  // Every relic found: the blade turns to gold and stays that way.
  const golden = allEggsFound(useFoundEggs());
  const skins = React.useMemo(() => ({ stone: stoneTexture(), dial: dialTexture() }), []);
  React.useEffect(() => () => { skins.stone.dispose(); skins.dial.dispose(); }, [skins]);
  const lit = React.useRef<(THREE.MeshStandardMaterial | null)[]>([]), hand = React.useRef<THREE.Mesh>(null!), crack = React.useRef<THREE.MeshBasicMaterial>(null!);
  const chips = React.useRef<THREE.InstancedMesh>(null!);
  const hold = React.useRef({ since: 0, charge: 0, done: 0, long: false });
  const plaque = React.useMemo(() => plaqueTexture(index), [index]);
  React.useEffect(() => () => plaque.dispose(), [plaque]);
  const root = React.useRef<THREE.Group>(null!), sword = React.useRef<THREE.Group>(null!);
  const gem = React.useRef<THREE.MeshStandardMaterial>(null!), rune = React.useRef<THREE.MeshStandardMaterial>(null!), button = React.useRef<THREE.MeshStandardMaterial>(null!);
  const vortex=React.useRef<THREE.Group>(null!);
  const aura=React.useRef<THREE.MeshBasicMaterial>(null!);
  const halo=React.useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
    const ctx=canvas.getContext("2d")!,light=ctx.createRadialGradient(64,64,0,64,64,64);
    light.addColorStop(0,"#ffffff");light.addColorStop(.26,"#6db8ffa0");light.addColorStop(.6,"#5aa8ff2e");light.addColorStop(1,"#5aa8ff00");
    ctx.fillStyle=light;ctx.fillRect(0,0,128,128);
    const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return map;
  },[]);
  React.useEffect(()=>()=>halo.dispose(),[halo]);
  const sparks=React.useRef<THREE.InstancedMesh>(null!);
  const sparkPose=React.useMemo(()=>new THREE.Object3D(),[]);
  const cap = React.useRef<THREE.Mesh>(null!), press = React.useRef({ held: false, until: 0, depth: 0, hover: false });
  const buttonHit = React.useRef<HTMLButtonElement>(null), swordHit = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    if (!reveal) return;
    root.current.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) { addPixelDissolve(material, reveal); material.needsUpdate = true; }
    });
  }, [reveal]);
  useFrame((_, delta) => {
    const now = performance.now(), change = transition.current;
    const t = change ? transitionAmount(now, change.start, reduced, change.duration) : 1;
    root.current.position.y = THREE.MathUtils.lerp(oldDeskY, deskY, t);
    root.current.scale.setScalar(THREE.MathUtils.lerp(oldScale, scale, t));
    const pose = swordPose(now, cue.current, change, reduced);
    sword.current.position.y = GUARD_Y + pose.lift;
    sword.current.rotation.z = pose.shake;
    const strength=pose.lift/PULL_LIFT;
    const phase=cue.current?.kind==="pull"?(now-cue.current.start)/1000:0;
    sword.current.rotation.y = reduced ? 0 : strength*(Math.sin(phase*4)*.5+.4);
    if(!reduced)sword.current.position.y+=strength*Math.sin(phase*7)*.036;
    // Real geometry works in both renderers. As the relic lifts, the points
    // leave the stone and climb around the open socket.
    const flare=reduced?0:Math.max(strength,pose.hum);
    sparks.current.visible=vortex.current.visible=flare>.01;
    vortex.current.scale.setScalar(Math.max(.001,flare));
    vortex.current.rotation.y=phase*5;
    aura.current.opacity=flare*.9;
    for(let i=0;i<36;i++){
      const fraction=(i*.61803+phase*.92)%1,angle=i*2.4+phase*3;
      const radius=.26+flare*(.09+.13*Math.sin(i*2+phase*4));
      const pulse=.5+.5*Math.sin(i*19+(reduced?0:now*.005));
      const size=(.004+.016*pulse**6)*(1+flare);
      sparkPose.position.set(radius*Math.sin(angle),.14+fraction*(.25+flare*1.72),radius*Math.cos(angle));
      sparkPose.scale.set(size*.65,size*(1.4+flare*1.8),size*.65);
      sparkPose.updateMatrix();sparks.current.setMatrixAt(i,sparkPose.matrix);
    }
    sparks.current.instanceMatrix.needsUpdate=true;
    // The first machine has nowhere to go back to, so its stone stays dark.
    const idleHint = canPull && !busy ? .55 + .25 * Math.sin(now / 700) : .15;
    const power = Math.max(idleHint, pose.hum * 2.4, pose.lift * 4, HARDWARE_FX.glow.value * 4);
    gem.current.emissiveIntensity = power;
    rune.current.emissiveIntensity = Math.max(canPull ? .35 : .05, pose.hum * 1.8, HARDWARE_FX.glow.value * 3, pose.lift * 2);
    // Down at once, back up on a short spring of its own.
    const p = press.current, down = p.held || now < p.until ? 1 : 0;
    p.depth = reduced ? down : THREE.MathUtils.damp(p.depth, down, down ? 60 : 16, Math.min(delta, .05));
    if (Math.abs(p.depth - down) < .01) p.depth = down;
    cap.current.position.z = .008 - .013 * p.depth;
    const unit = size.height / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)) * camera.position.distanceTo(root.current.position));
    for (const [ref, { width, height, min }] of [[buttonHit, BUTTON_HIT], [swordHit, SWORD_HIT]] as const) if (ref.current) {
      const w = `${Math.round(Math.max(min[0], width * unit))}px`, tall = `${Math.round(Math.max(min[1], height * unit))}px`;
      if (ref.current.style.width !== w) { ref.current.style.width = w; ref.current.style.height = tall; }
    }
    // Holding the button walks light round the dial; letting go early lets it run back.
    const h = hold.current;
    if (h.since) {
      h.charge = Math.min(1, (now - h.since) / HOLD_MS); h.long = now - h.since > 380;
      if (h.charge === 1 && !h.done) { h.done = now; cue.current ??= { kind: "hum", start: now }; findEgg("runes"); }
    } else if (h.done && now - h.done < 900) h.charge = 1;
    else h.charge = Math.max(0, h.charge - Math.min(delta, .1) * 2.2);
    if (!h.since && !h.charge) h.done = 0;
    lit.current.forEach((material, i) => { if (material) material.emissiveIntensity = Math.max(numeralGlow(i, index, h.charge), HARDWARE_FX.glow.value * 2.4 * (i === index ? 1 : .4)); });
    rune.current.emissiveIntensity = Math.max(rune.current.emissiveIntensity, h.charge * 1.6);
    const aim = dialAngle(index) - hand.current.rotation.y, settle = reduced ? 1 : 1 - Math.exp(-7 * Math.min(delta, .1));
    hand.current.rotation.y += aim * settle;
    crack.current.opacity = Math.min(1, Math.max(flare * 1.15, (h.charge - .55) * 1.6));
    // The stone lets go: a few chips jump, bounce once and are gone.
    const burst = cue.current?.kind === "pull" && !reduced ? (now - cue.current.start) / 1000 - .07 : -1;
    chips.current.visible = burst > 0 && burst < 1.5;
    if (chips.current.visible) for (let i = 0; i < CHIPS; i++) {
      const a = i * 2.4, speed = .34 + (i * .618 % 1) * .5, rise = 1.5 + (i * .381 % 1) * 1.3, land = (rise + Math.sqrt(rise * rise + 2 * 5.2 * STONE_TOP)) / 5.2;
      const fall = Math.min(burst, land), after = Math.max(0, burst - land), r = .05 + speed * (fall + after * .3);
      sparkPose.position.set(Math.sin(a) * r, Math.max(DIAL_TOP, STONE_TOP + rise * fall - 2.6 * fall * fall) + Math.max(0, .9 * after - 2.6 * after * after), Math.cos(a) * r);
      sparkPose.rotation.set(burst * (6 + i), burst * 5, i); sparkPose.scale.setScalar((.009 + (i % 5) * .004) * (1 - smooth((burst - 1) / .5)));
      sparkPose.updateMatrix(); chips.current.setMatrixAt(i, sparkPose.matrix);
    }
    if (chips.current.visible) { chips.current.instanceMatrix.needsUpdate = true; sparkPose.rotation.set(0, 0, 0); }
    button.current.emissiveIntensity = (busy ? .9 : .45) + p.depth * .9 + h.charge + (p.hover ? .3 : 0);
    // The hint pulse rides on frames that render anyway (the RTX fans); it never requests its own.
    if (cueActive(now, cue.current) || p.depth > 0 || down || h.since || h.charge || Math.abs(aim) > .002) invalidate();
  });
  const holdOn = () => { press.current.held = true; press.current.until = performance.now() + PRESS_MS; hold.current.since ||= performance.now(); hold.current.long = false; invalidate(); };
  const holdOff = () => { press.current.held = false; hold.current.since = 0; invalidate(); };
  const forward = () => { press.current.until = Math.max(press.current.until, performance.now() + PRESS_MS); try { navigator.vibrate?.(12); } catch {} onForward(); invalidate(); };
  const hover = (on: boolean) => { press.current.hover = on; invalidate(); };
  const stop = (event: React.PointerEvent | React.MouseEvent) => event.stopPropagation();
  const drag = React.useRef<{ id: number; y: number; done: boolean } | null>(null);
  const pull = () => { onPull(); invalidate(); };
  const gold = <meshStandardMaterial color="#c9a24d" metalness={.85} roughness={.3} envMapIntensity={1.3} />;
  return <group position={[SWITCH_POSITION[0], deskY, SWITCH_POSITION[2]]} ref={root}>
    {/* Stone: one stepped octagonal plinth with carved marks on every face but the plaque's. */}
    <group ref={vortex} position={[0,STONE_TOP,0]} visible={false}>
      <mesh geometry={spiral}><meshBasicMaterial color="#54d6ff" transparent opacity={.83} depthWrite={false}/></mesh>
      <mesh position={[0,.007,0]} rotation={[-Math.PI/2,0,0]}><torusGeometry args={[.26,.012,6,48]}/><meshBasicMaterial color="#b9ffff"/></mesh>
    </group>
    <mesh position={[0,.026,0]} rotation={[-Math.PI/2,0,0]}>
      <planeGeometry args={[2.8,2.8]}/><meshBasicMaterial ref={aura} map={halo} transparent depthWrite={false}/>
    </mesh>
    <mesh geometry={stone} castShadow receiveShadow><meshStandardMaterial map={skins.stone} vertexColors roughness={.94} /></mesh>
    {/* The sundial: generations I to IV cut into the ring, with a pointer at the current one. */}
    <mesh position={[0, DIAL_TOP / 2, 0]} receiveShadow><cylinderGeometry args={[DIAL_RADIUS - .008, DIAL_RADIUS + .004, DIAL_TOP, 64]} /><meshStandardMaterial map={skins.dial} roughness={.9} /></mesh>
    {NUMERALS.map(i => <mesh key={i} geometry={hours[i]}><meshStandardMaterial ref={material => { lit.current[i] = material; }} color="#8d7440" emissive={i === index ? "#7ee3ff" : "#4cb8ef"} emissiveIntensity={.03} metalness={.6} roughness={.4} /></mesh>)}
    <mesh ref={hand} geometry={pointer}>{gold}</mesh>
    <mesh geometry={cracks} raycast={() => {}}><meshBasicMaterial ref={crack} color="#a6f1ff" transparent opacity={0} toneMapped={false} /></mesh>
    <instancedMesh ref={chips} args={[undefined, undefined, CHIPS]} visible={false} frustumCulled={false} raycast={() => {}}><tetrahedronGeometry args={[1]} /><meshStandardMaterial color="#8b8e88" roughness={.95} flatShading /></instancedMesh>
    <mesh geometry={runes}><meshStandardMaterial ref={rune} color="#1d3a4a" emissive="#57d6ff" emissiveIntensity={.05} roughness={.6} /></mesh>
    <instancedMesh ref={sparks} args={[undefined,undefined,36]} frustumCulled={false} raycast={()=>{}}>
      <octahedronGeometry args={[1]}/><meshStandardMaterial color="#fff4dc" emissive="#45cfff" emissiveIntensity={1.2}/>
    </instancedMesh>
    {/* Slot in the cap where the blade enters. */}
    <mesh position={[0, STONE_TOP + .001, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[.12, .036]} /><meshBasicMaterial color="#151614" /></mesh>
    {/* Plaque and the forward button, set into the front faces. */}
    <mesh position={[0, FACE.y, FACE.apothem + .002]} rotation={[FACE.tilt, 0, 0]}><planeGeometry args={[.15, .075]} /><meshBasicMaterial map={plaque} toneMapped={false} /></mesh>
    <group position={[0, .058, .312]} rotation={[-.14, 0, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow><cylinderGeometry args={[.066, .074, .024, 24]} />{gold}</mesh>
      <mesh ref={cap} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, .008]} scale={[1, .55, 1]}><sphereGeometry args={[.052, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial ref={button} color="#b23a26" emissive={busy ? "#ffb347" : "#ff6a3d"} emissiveIntensity={.45} roughness={.35} /></mesh>
    </group>
    <group ref={sword} position={[0, GUARD_Y, 0]}>
      <mesh geometry={bladeGeometry} castShadow><meshStandardMaterial vertexColors color={golden ? "#ffc646" : "#ffffff"} emissive={golden ? "#ff9d1c" : "#000000"} emissiveIntensity={golden ? .22 : 0} metalness={golden ? .7 : .82} roughness={.2} envMapIntensity={1.6} /></mesh>
      <mesh geometry={guardGeometry} castShadow><meshStandardMaterial color="#27488a" metalness={.6} roughness={.28} envMapIntensity={1.2} /></mesh>
      <mesh geometry={gems}><meshStandardMaterial ref={gem} color="#2b8fb0" emissive="#6ee6ff" emissiveIntensity={.2} roughness={.12} flatShading /></mesh>
      <mesh geometry={grip} castShadow><meshStandardMaterial color="#1a2542" roughness={.88} /></mesh>
      <mesh geometry={wraps}><meshStandardMaterial color="#3d5ea6" roughness={.7} /></mesh>
      <mesh geometry={brass} castShadow>{gold}</mesh>
      {/* Hidden handle target: drag up (or click/Enter) to pull the sword. */}
      <Html center portal={portalRef} position={[0, .15, .05]} zIndexRange={[150, 101]}>
        <button ref={swordHit} type="button" className={styles.swordHit} aria-disabled={busy} aria-label="Sword in the stone"
          onPointerDown={event => { stop(event); drag.current = { id: event.pointerId, y: event.clientY, done: false }; try { event.currentTarget.setPointerCapture(event.pointerId); } catch {} }}
          onPointerMove={event => { const d = drag.current; if (d && d.id === event.pointerId && !d.done && d.y - event.clientY > 14) { d.done = true; pull(); } }}
          onPointerUp={() => { setTimeout(() => { drag.current = null; }, 0); }} onPointerCancel={() => { drag.current = null; }}
          onClick={event => { stop(event); if (!drag.current?.done) pull(); }} />
      </Html>
    </group>
    <Html center portal={portalRef} position={[0, .06, .32]} zIndexRange={[150, 101]}>
      {/* Its click is left to bubble: that is what gives it a sound when sounds are on. */}
      <button ref={buttonHit} type="button" className={styles.switchHit} aria-disabled={busy} aria-label="Red button on the stone"
        onFocus={onWarm} onPointerEnter={() => { onWarm(); hover(true); }} onPointerDown={event => { stop(event); holdOn(); }} onPointerUp={holdOff} onPointerLeave={() => { hover(false); holdOff(); }} onPointerCancel={holdOff} onContextMenu={event => event.preventDefault()}
        onKeyDown={event => { if (event.key === " " && !event.repeat) holdOn(); }} onKeyUp={holdOff} onBlur={holdOff}
        onClick={() => { if (hold.current.long) { hold.current.long = false; return; } forward(); }} />
    </Html>
  </group>;
}

/** The light column: a white-hot core in a wide blue haze, fading upwards. */
function beamTexture() {
  const width = 64, height = 128, texels = new Uint8Array(width * height * 4);
  for (let j = 0, k = 0; j < height; j++) for (let i = 0; i < width; i++, k += 4) {
    const x = Math.abs((i + .5) * 2 / width - 1), v = (j + .5) / height, core = Math.exp(-((x / .11) ** 2)), haze = Math.exp(-((x / .4) ** 2)) - Math.exp(-6.25);
    const alpha = Math.max(0, .88 * core + .5 * haze * (1 - .88 * core)) * smooth(v / .05) * (1 - v) ** 1.25;
    texels.set([118 + 130 * core, 194 + 58 * core, 255, 255 * alpha], k);
  }
  const map = new THREE.DataTexture(texels, width, height);
  map.colorSpace = THREE.SRGBColorSpace; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return map;
}

/**
 * Blue time-warp: rising motes, a light column from the sword and a ring across the desk.
 * Painted with ordinary "over" alpha, not added light: half of it stands in front of the page, not
 * the desk, and added light burns there and comes out weaker or stronger than it does on the oak.
 */
export function TimeWarpFX({ transition, cue, reduced, deskY: targetDeskY, oldDeskY, forming = false }: {
  transition: React.RefObject<SwitchTransition | null>; cue: React.RefObject<SwordCue | null>; reduced: boolean; deskY: number; oldDeskY: number;
  /** First load, model still arriving: hold a soft version of the warp (motes, column, slow rings) until it lands. */
  forming?: boolean;
}) {
  const count = 320;
  const motes = React.useMemo(() => {
    const random = seeded(1986), geometry = new THREE.BufferGeometry(), seeds = new Float32Array(count * 4), position = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const radius = .25 + Math.pow(random(), .7) * 3.4, angle = random() * Math.PI * 2;
      seeds.set([Math.cos(angle) * radius, Math.sin(angle) * radius, random(), .4 + random() * .9], i * 4);
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 20);
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { time: { value: 0 }, glow: { value: 0 }, origin: { value: new THREE.Vector3() }, pixel: { value: 1 } },
      vertexShader: `attribute vec4 seed; uniform float time; uniform float glow; uniform vec3 origin; uniform float pixel; varying float vAlpha;
        void main(){ float h = fract(seed.z + time * .32 * seed.w); vec3 p = origin + vec3(seed.x * (1. + h * .25), h * 3.6 - .2, seed.y * (1. + h * .25));
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
          vAlpha = glow * smoothstep(0., .15, h) * (1. - smoothstep(.6, 1., h)) * (.55 + .45 * sin(time * 9. * seed.w + seed.z * 40.));
          gl_PointSize = pixel * (7. + 9. * seed.w) * glow * (6. / -mv.z); }`,
      fragmentShader: `varying float vAlpha; void main(){ vec2 c = gl_PointCoord - .5; float d = length(c); if (d > .5) discard;
          float core = smoothstep(.5, 0., d); gl_FragColor = vec4(mix(vec3(.35,.72,1.), vec3(1.), core * core), vAlpha * core); }`,
    });
    return { geometry, material };
  }, []);
  const beam = React.useMemo(() => new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), []);
  // Cut to the desk top: the wave runs over the oak and stops at its edge.
  const wash = React.useMemo(() => {
    const { center: [x, , z], size: [width, , depth] } = DESK_SLAB, geometry = new THREE.PlaneGeometry(width, depth).translate(x - SWITCH_POSITION[0], SWITCH_POSITION[2] - z, 0);
    const at = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 9 + .5, at.getY(i) / 9 + .5);
    return geometry;
  }, []);
  const ring = React.useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { glow: { value: 0 }, phase: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float glow; uniform float phase; varying vec2 vUv; void main(){ float r = length(vUv - .5) * 2.;
      float band = smoothstep(.12, 0., abs(r - phase)) + .35 * smoothstep(.08, 0., abs(r - phase * .62)); gl_FragColor = vec4(vec3(.4,.78,1.), band * glow * (1. - phase * .7)); }`,
  }), []);
  React.useEffect(() => () => { motes.geometry.dispose(); motes.material.dispose(); beam.map!.dispose(); beam.dispose(); ring.dispose(); wash.dispose(); }, [motes, beam, ring, wash]);
  const group = React.useRef<THREE.Group>(null!), column = React.useRef<THREE.Mesh>(null!), wave = React.useRef<THREE.Mesh>(null!), light = React.useRef<THREE.PointLight>(null!);
  const { gl, camera } = useThree();
  const idle = React.useRef(0);
  useFrame((_, delta) => {
    const now = performance.now(), change = transition.current, warp = change?.mode === "warp" ? change : null;
    const t = warp ? transitionAmount(now, warp.start, reduced, warp.duration) : 0;
    const pose = swordPose(now, cue.current, change, reduced);
    // Eases in while forming and back out under the warp-in, so the two never step.
    idle.current = THREE.MathUtils.damp(idle.current, forming && !reduced ? .42 : 0, 5, Math.min(delta, .05));
    if (!forming && idle.current < .004) idle.current = 0;
    const glow = reduced ? 0 : Math.max(idle.current * (.88 + .12 * Math.sin(now / 300)), warp ? Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), .7) : pose.lift / PULL_LIFT * .78);
    HARDWARE_FX.glow.value = glow;
    group.current.visible = glow > .002;
    if (!group.current.visible) { light.current.intensity = 0; return; }
    const time = now / 1000, deskY = THREE.MathUtils.lerp(oldDeskY, targetDeskY, change ? transitionAmount(now, change.start, reduced, change.duration) : 1);
    motes.material.uniforms.time.value = time; motes.material.uniforms.glow.value = glow; motes.material.uniforms.pixel.value = gl.getPixelRatio();
    motes.material.uniforms.origin.value.set(cue.current?.kind==="pull"?SWITCH_POSITION[0]:.25, deskY, .2);
    beam.opacity = Math.min(1, glow * (1.08 + .05 * Math.sin(time * 14)));
    column.current.position.set(SWITCH_POSITION[0], deskY + STONE_TOP + 2.6, SWITCH_POSITION[2]);
    column.current.rotation.y = Math.atan2(camera.position.x - SWITCH_POSITION[0], camera.position.z - SWITCH_POSITION[2]);
    column.current.scale.x = .55 + glow * .75;
    ring.uniforms.glow.value = glow; ring.uniforms.phase.value = warp ? Math.min(1, t * 1.25) : idle.current ? (time * .4) % 1 : 0;
    wave.current.position.set(SWITCH_POSITION[0], deskY + .012, SWITCH_POSITION[2]);
    light.current.position.set(SWITCH_POSITION[0], deskY + 1.2, SWITCH_POSITION[2] + .3);
    light.current.intensity = glow * 7;
  });
  return <>
    {/* Always present (at zero) so the scene's light count, and so its shaders, never change. */}
    <pointLight ref={light} color="#66c8ff" intensity={0} distance={7} decay={1.4} />
    <group ref={group} visible={false} name="time-warp-fx">
      <points geometry={motes.geometry} material={motes.material} frustumCulled={false} renderOrder={20} />
      <mesh ref={column} material={beam} renderOrder={21}><planeGeometry args={[1.5, 5.2]} /></mesh>
      <mesh ref={wave} geometry={wash} material={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={19} />
    </group>
  </>;
}
