"use client";

import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { rustRenderer } from "./rustRenderer";
import { RendererTrial, type Result } from "./RendererTrial";
import { workbenchFinish } from "./workbench";
import { Cappuccino } from "./Cappuccino";
import { DeskControls } from "./DeskControls";
import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as React from "react";
import * as THREE from "three";
import { reportInteraction, RetroKeyboard, RetroMouse, useDeskDrag, type DeskBounds } from "./RetroHardware";
import { useSurfaceGesture } from "./useSurfaceGesture";
import { moveCursor, type DeskWorld, type DeskBody } from "./deskPhysics";
import { readStoredSetting, useIsMobileViewport, useMediaQuery, writeStoredSetting } from "./FullscreenContext";
import { CAMERA_FOV, DESK_SLAB, framingAspect, frontCamera } from "./deskView";
import { HARDWARE_PROFILES, HARDWARE_STORAGE_KEY, TOWER, hardwareProfile, keyboardStart, ROUNDED_MAC_ASSET, type HardwareProfile } from "./hardwareProfiles";
import { addPixelDissolve, alignedDeskObstacles, disposeMergedGeometry, mergeStaticMeshes, seamlessCrtBezel, seatSideVents, addMouldedPlastic, DESK_COLORS, DESK_Y, HARDWARE_FX, prepareFanRotors, quadMatrix3d, rigAlignment, rigReveal, roundedRect, screenFor, switchObstacle, transitionAmount, TRANSITION_MS, WARP_MS, type TransitionMode } from "./hardwareScene";
import { PULL_RISE_MS, SwordPedestal, TimeWarpFX, type SwitchTransition, type SwordCue } from "./SwordPedestal";
import styles from "./HardwareGallery.module.css";

const INITIAL_CAMERA: [number,number,number] = [1.2,1.3,9];
const INTRO_MS = 1050;
const PLAQUE_LABELS:Record<HardwareProfile["id"],string>={classic:"Mac",laptop:"Laptop",rgb:"RTX"};
type ControlsRef = React.RefObject<OrbitControlsImpl|null>;
type Transition = SwitchTransition;
type ScreenFx = {mode:TransitionMode;start:number;duration:number}|null;
/** User Timing marks for profiling cold load and switches; they cost nothing without an observer. */
const mark=(name:string)=>{try{performance.mark(`storm:${name}`);}catch{}};
mark("hardware-chunk");

function initialHardware() {
  const rig=new URLSearchParams(location.search).get("rig");
  return HARDWARE_PROFILES.find(profile=>profile.id===rig) ?? hardwareProfile(readStoredSetting(HARDWARE_STORAGE_KEY));
}

export function preloadHardware() {
  const chosen=initialHardware();
  const soft=readStoredSetting("storm-mac-soft-case-v1")==="1";
  // Only the computer the visitor will see first; the others queue once it is ready,
  // so they never compete with it for bandwidth or parse time.
  useGLTF.preload(chosen.id==="classic"&&soft?ROUNDED_MAC_ASSET:chosen.asset);
}

// Start parsing the first model as soon as this code arrives, in parallel with Canvas setup.
if(typeof window!=="undefined"){try{preloadHardware();}catch{}}

function useSceneMotion(active:boolean) {
  const osReduced=useMediaQuery("(prefers-reduced-motion: reduce)");
  const [visible,setVisible]=React.useState(()=>!document.hidden);
  const [reduced,setReduced]=React.useState(()=>document.documentElement.dataset.reduceEffects==="true");
  React.useEffect(()=>{
    const visibility=()=>setVisible(!document.hidden);
    const observer=new MutationObserver(()=>setReduced(document.documentElement.dataset.reduceEffects==="true"));
    observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-reduce-effects"]});
    document.addEventListener("visibilitychange",visibility);
    return()=>{observer.disconnect();document.removeEventListener("visibilitychange",visibility);};
  },[]);
  return {moving:active&&visible&&!osReduced&&!reduced,reduced:osReduced||reduced};
}

/** Local Blender assets, including clickable laptop keycaps. No network textures or fonts. */
function HardwareModel({ tower, profile, onInteractionChange, enabled, reveal, spin }: { tower:boolean; profile: HardwareProfile; onInteractionChange: (active:boolean) => void; enabled:boolean; reveal:{value:number;outgoing?:{value:number}}; spin:boolean }) {
  const {scene:cached} = useGLTF(profile.asset);
  const {gl,invalidate} = useThree();
  const prepared=React.useMemo(()=>{
    const scene=cached.clone(true),materials=new Map<THREE.Material,THREE.Material>();
    // Keep the tower separate from the monitor when batching static meshes.
    if(profile.id==="rgb") for(const child of [...scene.children]){
      if(/Custom[ _]RTX[ _]workstation/i.test(child.name)!==tower)scene.remove(child);
      else if(tower){
        child.position.set(TOWER.x,DESK_Y+TOWER.footOffset*TOWER.scale,TOWER.z);
        child.rotation.y=TOWER.yaw;
        child.scale.setScalar(TOWER.scale);
      }
    }
    scene.traverse(object=>{if(object instanceof THREE.Mesh){
      const copy=(source:THREE.Material)=>{
        if(!materials.has(source)){const owned=source.clone();addPixelDissolve(owned,reveal);materials.set(source,owned);}
        return materials.get(source)!;
      };
      object.material=Array.isArray(object.material)?object.material.map(copy):copy(object.material);
    }});
    // Ivory case and bezel get a moulded-plastic stipple; one tiny shared normal map.
    if(profile.id==="classic"){seamlessCrtBezel(scene);seatSideVents(scene);addMouldedPlastic(scene,/^ivory$/i);}
    const rotors=prepareFanRotors(scene);mergeStaticMeshes(scene);
    const lights=profile.id==="rgb" ? [...materials.values()].filter((m):m is THREE.MeshStandardMaterial=>
      m instanceof THREE.MeshStandardMaterial && /^(teal|violet|pink)/i.test(m.name)) : [];
    lights.forEach((m,i)=>{
      m.color.setScalar(.012);
      m.emissive.setHSL(.48+i*.17,1,.49);
      m.emissiveIntensity=2.4;
    });
    return {scene,materials,rotors,lights};
  },[cached,reveal,profile.id,tower]);
  const {scene,rotors}=prepared;
  React.useEffect(()=>()=>{prepared.materials.forEach(material=>material.dispose());disposeMergedGeometry(prepared.scene);},[prepared]);
  useFrame((_,delta)=>{
    if(spin)prepared.lights.forEach((m,i)=>m.emissive.setHSL(.48+i*.17+Math.sin(performance.now()*.00063)*.105,1,.49));
    if(spin)rotors.forEach((rotor,i)=>{rotor.rotation.z+=Math.min(delta,.08)*(i%2?-7:9);});
  });
  const press = React.useRef<{ object: THREE.Object3D; y: number; key: string; pointer: number; x: number; cy: number; capture: {releasePointerCapture(id:number):void} | null } | null>(null);
  const latestInteraction = React.useRef(onInteractionChange);
  React.useEffect(() => {latestInteraction.current=onInteractionChange;},[onInteractionChange]);
  React.useLayoutEffect(() => {
    scene.traverse(object => {
      if(object instanceof THREE.Mesh) {
        const materials=Array.isArray(object.material)?object.material:[object.material];
        object.castShadow=!/[ _]blade[ _]\d+$/.test(object.name)&&!materials.some(material=>material.transparent);
        object.receiveShadow=true;
        // Metal and glass catch the studio strips; matte plastics stay soft.
        for(const material of materials) if(material instanceof THREE.MeshStandardMaterial) material.envMapIntensity=material.metalness>.4||material.transparent||material.roughness<.25?1.45:.75;
      }
    });
    gl.shadowMap.needsUpdate=true;invalidate();
  },[scene,gl,invalidate]);
  // Runs before ComputerRig's compile (child effects first), so textures are uploaded by then.
  React.useEffect(()=>{
    for(const material of prepared.materials.values())for(const value of Object.values(material)){
      if(value instanceof THREE.Texture)gl.initTexture(value);
    }
  },[gl,prepared]);
  React.useEffect(() => {
    const end = (event?: PointerEvent) => {
      const active=press.current;
      if(!active || (event && event.pointerId!==active.pointer)) return;
      active.object.position.y=active.y; press.current=null;
      try {active.capture?.releasePointerCapture(active.pointer);} catch {}
      reportInteraction(latestInteraction.current,false);
      if(event?.type==="pointerup" && Math.hypot(event.clientX-active.x,event.clientY-active.cy)<7) {
        window.dispatchEvent(new CustomEvent("storm-hardware-key",{detail:{key:active.key}}));
      }
      invalidate();
    };
    const blur=()=>end();
    window.addEventListener("pointerup",end);window.addEventListener("pointercancel",end);window.addEventListener("blur",blur);window.addEventListener("storm-hardware-cancel",blur);
    return()=>{end();window.removeEventListener("pointerup",end);window.removeEventListener("pointercancel",end);window.removeEventListener("blur",blur);window.removeEventListener("storm-hardware-cancel",blur);};
  },[invalidate]);
  const gesture=useSurfaceGesture(onInteractionChange);
  const cursor=React.useRef({u:.5,v:.5});
  const publish=()=>window.dispatchEvent(new CustomEvent("storm-hardware-pointer",{detail:{...cursor.current}}));
  const down=(event:ThreeEvent<PointerEvent>)=>{
    let hit:THREE.Object3D|null=event.object;
    while(hit && !hit.userData.key && !hit.userData.control) hit=hit.parent;
    if(!enabled || !hit || (event.pointerType==="mouse" && event.button!==0)) return;
    event.stopPropagation();
    if(press.current) return;
    if(hit.userData.control==="trackpad"){
      // Relative motion lets a finger lift and continue, even on a small phone.
      const width=THREE.MathUtils.clamp(gl.domElement.clientWidth*.18,100,270);
      const pad={minX:0,maxX:width,minZ:0,maxZ:width*.6};
      gesture(event,(dx,dy,precise)=>{
        moveCursor(cursor.current,dx,dy,pad,precise);publish();
      },()=>{
        publish();window.dispatchEvent(new CustomEvent("storm-hardware-click"));
      });
      publish();return;
    }
    const key=hit.userData.key;
    const capture=event.target as unknown as {setPointerCapture(id:number):void;releasePointerCapture(id:number):void};
    try{capture.setPointerCapture(event.pointerId);}catch{}
    press.current={object:hit,y:hit.position.y,key,pointer:event.pointerId,x:event.clientX,cy:event.clientY,capture};
    hit.position.y-=.012;reportInteraction(latestInteraction.current,true);invalidate();
  };
  return <primitive object={scene} dispose={null} onPointerDown={enabled?down:undefined}/>;
}

type ScreenRect=ReturnType<typeof screenFor> & {offset:THREE.Vector3};
/** Cosine between the glass normal and the view direction below which the screen counts as edge-on (about 86°). */
const FACING_MIN=.07;

function ScreenSlot({onSlot,onResized,tapRef,screen,reduced,fx,glass}: {onSlot:(slot:HTMLElement,mounted?:boolean)=>void;onResized:()=>void;tapRef:React.RefObject<(()=>void)|undefined>;screen:ScreenRect;reduced:boolean;fx:ScreenFx;glass:string}) {
  const slotRef=React.useRef<HTMLDivElement>(null!),frameRef=React.useRef<HTMLDivElement>(null!);
  // ScreenPin owns the frame's size from here on; this only covers the first paint.
  React.useLayoutEffect(()=>{const frame=frameRef.current;if(!frame.style.width){frame.style.width=`${screen.cssWidth}px`;frame.style.height=`${screen.cssHeight}px`;}onResized();},[]);// eslint-disable-line react-hooks/exhaustive-deps
  React.useLayoutEffect(()=>{const slot=slotRef.current;onSlot(slot);return()=>onSlot(slot,false);},[onSlot]);
  React.useEffect(()=>{
    const slot=slotRef.current;
    const click=(event:MouseEvent)=>{if(tapRef.current){event.preventDefault();event.stopPropagation();tapRef.current();}};
    slot.addEventListener("click",click,true);return()=>slot.removeEventListener("click",click,true);
  },[tapRef]);
  const duration=fx?.duration??TRANSITION_MS;
  return <div ref={frameRef} className="model-screen-html" data-glass={glass} data-world={[...screen.position,screen.width,screen.height].map(v=>v.toFixed(4)).join(",")} style={{position:"relative",pointerEvents:"auto",borderRadius:screen.radius,overflow:"hidden",transition:reduced?"none":`border-radius ${duration}ms ease`}}>
    <div ref={slotRef} className="embedded-screen model-screen" style={{width:"100%",height:"100%",position:"relative"}}/>
    <div aria-hidden className="model-screen-glass"/>
    {fx&&!reduced&&<div key={fx.start} aria-hidden className={`model-screen-fx model-screen-fx-${fx.mode}`} style={{animationDuration:`${fx.duration}ms`}}/>}
  </div>;
}

/**
 * Pins the live desktop onto the panel with one projective matrix3d per frame: its four
 * corners land exactly on the projected corners of the glass. There is no CSS perspective
 * context, which iOS Safari composited about 10 px away from the WebGL panel on the wider
 * screens while reporting a correct layout box. Position, size and pixel width ease with
 * the model blend, in step with the 3D rigs.
 *
 * The desktop sits beneath the WebGL canvas. A "hole" mesh at the glass writes transparent
 * pixels, so the desktop shows only where the glass itself is visible: anything in front of
 * it (the tower when orbiting, the pedestal, a bezel lip) hides it like real geometry. The
 * hole starts opaque black and fades out once the intro has finished, like a screen powering on.
 * The pointer layer above the canvas has the same quad cut out, so clicks there reach the desktop.
 */
function ScreenPin({screen,from,transition,pinRef,hitRef,reduced,introDone,invalidateRef,onSettled}: {screen:ScreenRect;from:ScreenRect;transition:React.RefObject<Transition|null>;pinRef:React.RefObject<HTMLDivElement>;hitRef:React.RefObject<HTMLDivElement>;reduced:boolean;introDone:boolean;invalidateRef:React.RefObject<()=>void>;onSettled:()=>void}) {
  const {camera,size,invalidate}=useThree();
  React.useLayoutEffect(()=>{invalidateRef.current=invalidate;invalidate();},[invalidate,invalidateRef]);
  React.useEffect(()=>{invalidate();},[size,screen,invalidate]);
  const hole=React.useRef<THREE.Mesh>(null!);
  const material=React.useMemo(()=>new THREE.MeshBasicMaterial({color:0x000000,blending:THREE.NoBlending,toneMapped:false,opacity:1}),[]);
  // Rounded like the desktop frame, built at the target panel's size and scaled while easing.
  const geometry=React.useMemo(()=>{
    const r=screen.radius*screen.width/screen.cssWidth;
    return new THREE.ShapeGeometry(roundedRect(new THREE.Shape(),screen.width/2,screen.height/2,r) as THREE.Shape,8);
  },[screen]);
  React.useEffect(()=>()=>geometry.dispose(),[geometry]);
  React.useEffect(()=>()=>material.dispose(),[material]);
  const on=React.useRef({since:introDone?-Infinity:Infinity});
  React.useEffect(()=>{on.current.since=introDone?performance.now():Infinity;invalidate();},[introDone,invalidate]);
  const scratch=React.useMemo(()=>({center:new THREE.Vector3(),target:new THREE.Vector3(),corner:new THREE.Vector3(),normal:new THREE.Vector3(),euler:new THREE.Euler(),last:"",clip:"",settled:0,facing:true}),[]);
  useFrame(()=>{
    const pin=pinRef.current,frame=pin?.firstElementChild as HTMLElement|null;if(!pin||!frame||!hole.current)return;
    const change=transition.current,t=change?transitionAmount(performance.now(),change.start,reduced,change.duration):1,lerp=THREE.MathUtils.lerp;
    const {center,target,corner,normal,euler}=scratch;
    center.set(...from.position).add(from.offset).lerp(target.set(...screen.position).add(screen.offset),t);euler.set(...screen.rotation);
    const w=lerp(from.width,screen.width,t)/2,h=lerp(from.height,screen.height,t)/2;
    const cssWidth=Math.round(lerp(from.cssWidth,screen.cssWidth,t)*10)/10,cssHeight=Math.round(lerp(from.cssHeight,screen.cssHeight,t)*10)/10;
    // The hole sits a hair in front of the panel's own dark glass mesh.
    normal.set(0,0,1).applyEuler(euler);
    hole.current.position.copy(center).addScaledVector(normal,.004);hole.current.rotation.copy(euler);
    hole.current.scale.set(w*2/screen.width,h*2/screen.height,1);
    // Screen power-on: opaque black until the intro has finished, then fade to the desktop.
    const lit=reduced?1:THREE.MathUtils.clamp((performance.now()-on.current.since)/450,0,1);
    if(material.opacity!==1-lit){material.opacity=1-lit;if(lit<1)invalidate();}
    camera.updateMatrixWorld();
    // The camera can orbit all the way round. From behind or edge-on, or with a corner behind
    // the lens, there is no glass to look through: no hole, no desktop underneath, no click-through.
    let facing=corner.copy(camera.position).sub(center).normalize().dot(normal)>FACING_MIN;
    const quad=([[-w,h],[w,h],[w,-h],[-w,-h]] as const).map(([x,y])=>{
      corner.set(x,y,0).applyEuler(euler).add(center);
      if(target.copy(corner).applyMatrix4(camera.matrixWorldInverse).z>-camera.near)facing=false;
      corner.project(camera);
      return [(corner.x+1)/2*size.width,(1-corner.y)/2*size.height] as [number,number];
    });
    hole.current.visible=facing&&on.current.since!==Infinity;
    if(facing!==scratch.facing){scratch.facing=facing;pin.style.visibility=facing?"":"hidden";pin.dataset.facing=facing?"1":"0";scratch.last="";}
    if(!facing){if(scratch.clip!=="none"&&hitRef.current){scratch.clip="none";hitRef.current.style.clipPath="none";}return;}
    const transform=quadMatrix3d(cssWidth,cssHeight,quad),key=`${cssWidth}x${cssHeight}${transform}`;
    const clip=hole.current.visible?`polygon(evenodd,0 0,${size.width}px 0,${size.width}px ${size.height}px,0 ${size.height}px,0 0,${quad.map(([x,y])=>`${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")},${quad[0][0].toFixed(1)}px ${quad[0][1].toFixed(1)}px,0 0)`:"none";
    if(clip!==scratch.clip&&hitRef.current){scratch.clip=clip;hitRef.current.style.clipPath=clip;}
    if(key===scratch.last)return;
    // A WebKit viewport correction is valid only for the quad it was measured on.
    if(pin.parentElement?.style.transform)pin.parentElement.style.transform="";
    scratch.last=key;frame.style.width=`${cssWidth}px`;frame.style.height=`${cssHeight}px`;pin.style.transform=transform;
    // The desktop re-clamps its windows once, at the final size.
    if(t>=1&&cssWidth!==scratch.settled){scratch.settled=cssWidth;queueMicrotask(onSettled);}
  });
  return <mesh ref={hole} geometry={geometry} material={material} renderOrder={-1} visible={false}/>;
}

/**
 * Reflections from a tiny hand-built studio: warm overhead key, cool side fill, a narrow rim
 * strip and a dark floor card for contrast. One PMREM bake, no environment loaders in the bundle.
 */
function StudioEnvironment(){
  const {gl,scene,invalidate}=useThree();
  React.useLayoutEffect(()=>{
    const studio=new THREE.Scene(),geometry=new THREE.PlaneGeometry(1,1),materials:THREE.Material[]=[];
    const card=(color:string,intensity:number,position:[number,number,number],rotation:[number,number,number],scale:[number,number]):void=>{
      const material=new THREE.MeshBasicMaterial({color:new THREE.Color(color).multiplyScalar(intensity),side:THREE.DoubleSide,toneMapped:false});materials.push(material);
      const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.rotation.set(...rotation);mesh.scale.set(scale[0],scale[1],1);studio.add(mesh);
    };
    card("#fff1dc",3,[0,5,0],[Math.PI/2,0,0],[10,5]);
    card("#dfe8ff",2,[-5,2,2],[0,Math.PI/2,0],[5,5]);
    card("#ffffff",1.8,[4,1,-3],[0,-Math.PI/2,0],[1.2,6]);
    card("#ffe6c4",1.1,[0,1.5,6],[0,Math.PI,0],[8,1.2]);
    card("#0b0c0e",1,[0,-3,0],[-Math.PI/2,0,0],[20,20]);
    const pmrem=new THREE.PMREMGenerator(gl),target=pmrem.fromScene(studio,0,.1,100,{size:128});
    const previous=scene.environment;scene.environment=target.texture;invalidate();
    return()=>{scene.environment=previous;target.dispose();pmrem.dispose();geometry.dispose();materials.forEach(material=>material.dispose());};
  },[gl,scene,invalidate]);
  return null;
}

let contactTexture:THREE.CanvasTexture|undefined;
/** Soft radial falloff shared by every rig's contact shadow. */
function contactShadowTexture(){
  if(contactTexture)return contactTexture;
  const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
  const ctx=canvas.getContext("2d")!,gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,"rgba(0,0,0,1)");gradient.addColorStop(.55,"rgba(0,0,0,.55)");gradient.addColorStop(1,"rgba(0,0,0,0)");
  ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
  return contactTexture=new THREE.CanvasTexture(canvas);
}

/** Grounds each computer on the desk with a soft darkened footprint that fades with its reveal. */
function ContactShadow({body,deskY,reveal}:{body:DeskBody;deskY:number;reveal:{value:number}}){
  const material=React.useRef<THREE.MeshBasicMaterial>(null!);
  const footprint={x:body.x,z:body.z,w:body.halfX*2.9,d:body.halfZ*3.2};
  useFrame(()=>{material.current.opacity=.42*reveal.value;});
  return <mesh raycast={()=>{}} position={[footprint.x,deskY+.004,footprint.z]} rotation={[-Math.PI/2,0,0]} scale={[footprint.w,footprint.d,1]} renderOrder={1}>
    <planeGeometry args={[1,1]}/><meshBasicMaterial ref={material} map={contactShadowTexture()} transparent depthWrite={false} opacity={0} toneMapped={false}/>
  </mesh>;
}

function StudioLighting({rust}:{rust:boolean}){
  return <>
    <hemisphereLight intensity={.47} color="#d2e3ff" groundColor="#9b684d"/>
    <directionalLight castShadow position={[-3,6,4]} intensity={2.25} color="#ffeccf" shadow-mapSize={[2048,2048]} shadow-normalBias={.003} shadow-bias={-.0003} shadow-camera-left={-5} shadow-camera-right={5} shadow-camera-top={5} shadow-camera-bottom={-5}/>
    <directionalLight position={[4,2,-4]} intensity={2.1} color="#a1deff"/>
    {!rust && <StudioEnvironment/>}
  </>;
}

function ContextRecovery({onRestore,onRecover,active}:{onRestore:()=>void;onRecover:()=>void;active:boolean}) {
  const {gl,invalidate}=useThree();
  React.useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const clear=()=>{clearTimeout(timer);timer=undefined;};
    const check=()=>{
      if(!active||document.hidden){clear();return;}
      if(gl.getContext().isContextLost()) {
        if(timer===undefined) timer=setTimeout(()=>{timer=undefined;if(gl.getContext().isContextLost())onRecover();},2500);
      } else invalidate();
    };
    const lost=(event:Event)=>{event.preventDefault();check();};
    const restored=()=>{clear();gl.shadowMap.needsUpdate=true;onRestore();invalidate();};
    gl.domElement.addEventListener("webglcontextlost",lost);
    gl.domElement.addEventListener("webglcontextrestored",restored);
    window.addEventListener("pageshow",check);document.addEventListener("visibilitychange",check);
    check();
    return()=>{clear();gl.domElement.removeEventListener("webglcontextlost",lost);gl.domElement.removeEventListener("webglcontextrestored",restored);window.removeEventListener("pageshow",check);document.removeEventListener("visibilitychange",check);};
  },[gl,invalidate,onRestore,onRecover,active]);
  return null;
}

/** Keep orbit and zoom centred on the same point as the DOM screen. */
function SceneFraming({controlsRef,active,home,reduced,rig,coffee,screen,from,transition}: {
  rig:HardwareProfile["id"];coffee:boolean;screen:ScreenRect;from:ScreenRect;transition:React.RefObject<Transition|null>;
  controlsRef:ControlsRef;active:boolean;home:number;reduced:boolean
}) {
  const {camera,size,invalidate}=useThree();
  const aspect=framingAspect(size.width/Math.max(1,size.height));
  const flight=React.useRef<{from:THREE.Vector3;to:THREE.Vector3;start:number}|null>(null);
  const mounted=React.useRef(false);
  const pivot=React.useMemo(()=>new THREE.Vector3(),[]);
  const next=React.useMemo(()=>new THREE.Vector3(),[]);
  React.useEffect(()=>{
    const controls=controlsRef.current;
    if(!controls||!active)return;
    const view=frontCamera(aspect,rig,coffee);
    const to=new THREE.Vector3(...view.position).sub(new THREE.Vector3(...view.target));
    controls.maxDistance=Math.max(24,to.length()*1.5);
    if(!mounted.current||reduced){
      controls.target.set(...screen.position).add(screen.offset);
      camera.position.copy(controls.target).add(to);
      controls.update();
      flight.current=null;
    } else {
      flight.current={from:camera.position.clone().sub(controls.target),to,start:performance.now()};
    }
    mounted.current=true;
    invalidate();
    const cancel=()=>{flight.current=null;};
    controls.addEventListener("start",cancel);
    window.addEventListener("wheel",cancel,true);
    window.addEventListener("pointerdown",cancel,true);
    return ()=>{
      controls.removeEventListener("start",cancel);
      window.removeEventListener("wheel",cancel,true);
      window.removeEventListener("pointerdown",cancel,true);
      flight.current=null;
    };
  },[camera,aspect,controlsRef,invalidate,active,home,reduced,rig,coffee,screen]);

  useFrame((_,delta)=>{
    const controls=controlsRef.current;
    // Keep the world still under the pointer when physically dragging a case.
    if(!active||!controls?.enabled)return;
    const frame=flight.current,change=transition.current,now=performance.now();
    const blend=change?transitionAmount(now,change.start,reduced,change.duration):1;
    pivot.set(...from.position).add(from.offset).lerp(next.set(...screen.position).add(screen.offset),blend);
    if(!change&&!reduced&&controls.target.distanceToSquared(pivot)>1e-8){
      pivot.lerp(controls.target,Math.exp(-15*Math.min(delta,.06)));
      invalidate();
    }
    if(frame){
      const t=THREE.MathUtils.smoothstep(now-frame.start,0,650);
      camera.position.lerpVectors(frame.from,frame.to,t).add(pivot);
      if(t===1)flight.current=null;
      invalidate();
    } else {
      // Follow a moved screen without losing the visitor's orbit or zoom.
      camera.position.sub(controls.target).add(pivot);
    }
    controls.target.copy(pivot);
    camera.lookAt(pivot);
  },-.5);
  return null;
}

/**
 * Scroll and pinch zoom, eased. A plain scroll over the live screen still scrolls the desktop;
 * a trackpad pinch (ctrl + wheel) and a two-finger pinch zoom from anywhere on the stage, the
 * screen included, so the browser never zooms the page instead.
 */
function ZoomGestures({controlsRef,stageRef,screenRef,active}:{controlsRef:ControlsRef;stageRef:React.RefObject<HTMLDivElement>;screenRef:React.RefObject<HTMLDivElement>;active:boolean}) {
  const {camera,invalidate}=useThree();
  const goal=React.useRef<number|null>(null);
  const offset=React.useMemo(()=>new THREE.Vector3(),[]);
  React.useEffect(()=>{
    const stage=stageRef.current;
    if(!stage||!active){goal.current=null;return;}
    const cancelZoom=()=>{goal.current=null;};
    const current=()=>{const controls=controlsRef.current;return goal.current??(controls?camera.position.distanceTo(controls.target):0);};
    const zoomTo=(distance:number)=>{
      const controls=controlsRef.current;
      if(!controls||!Number.isFinite(distance))return;
      goal.current=THREE.MathUtils.clamp(distance,controls.minDistance,controls.maxDistance);invalidate();
    };
    const wheel=(event:WheelEvent)=>{
      if(!event.ctrlKey&&screenRef.current?.contains(event.target as Node))return;
      event.preventDefault();
      const unit=event.deltaMode===1?16:event.deltaMode===2?400:1;
      zoomTo(current()*Math.exp(THREE.MathUtils.clamp(event.deltaY*unit,-240,240)*(event.ctrlKey?.01:.0012)));
    };
    let pinch:{span:number;from:number}|null=null;
    let rotating:OrbitControlsImpl|null=null;
    const finishPinch=()=>{
      pinch=null;
      if(rotating)rotating.enableRotate=true;
      rotating=null;
    };
    const span=(touches:TouchList)=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    const start=(event:TouchEvent)=>{
      if(event.touches.length!==2)return;
      // If one finger lands on the desktop and one on the canvas, orbit
      // sees a single contact. Do not let it turn the camera during a pinch.
      if(controlsRef.current?.enableRotate){
        rotating=controlsRef.current;
        rotating.enableRotate=false;
      }
      pinch={span:Math.max(1,span(event.touches)),from:current()};
      // A second finger turns whatever the first one was doing (a drag, an orbit) into a pinch.
      window.dispatchEvent(new Event("storm-hardware-cancel"));
    };
    const move=(event:TouchEvent)=>{
      if(!pinch||event.touches.length<2)return;
      if(event.cancelable)event.preventDefault();
      zoomTo(pinch.from*pinch.span/Math.max(1,span(event.touches)));
    };
    const end=(event:TouchEvent)=>{if(event.touches.length<2)finishPinch();};
    const gesture=(event:Event)=>event.preventDefault();
    const options={passive:false,capture:true};
    window.addEventListener("storm-hardware-cancel",cancelZoom);
    stage.addEventListener("wheel",wheel,options);
    stage.addEventListener("touchstart",start,options);stage.addEventListener("touchmove",move,options);
    stage.addEventListener("touchend",end,options);stage.addEventListener("touchcancel",end,options);
    // Safari's own pinch gesture would scale the page.
    stage.addEventListener("gesturestart",gesture,options);stage.addEventListener("gesturechange",gesture,options);
    return()=>{
      window.removeEventListener("storm-hardware-cancel",cancelZoom);
      stage.removeEventListener("wheel",wheel,options);
      stage.removeEventListener("touchstart",start,options);stage.removeEventListener("touchmove",move,options);
      stage.removeEventListener("touchend",end,options);stage.removeEventListener("touchcancel",end,options);
      stage.removeEventListener("gesturestart",gesture,options);stage.removeEventListener("gesturechange",gesture,options);
      finishPinch();
    };
  },[stageRef,screenRef,controlsRef,camera,invalidate,active]);
  // After orbit (-1), before framing (-.5) and the DOM screen projection (0).
  // Otherwise the desktop uses the preceding frame’s camera during a zoom.
  useFrame((_,delta)=>{
    const controls=controlsRef.current,target=goal.current;
    if(!controls||target===null)return;
    offset.copy(camera.position).sub(controls.target);
    const distance=offset.length(),next=THREE.MathUtils.damp(distance,target,16,Math.min(delta,.05));
    const done=Math.abs(next-target)<.003;
    offset.setLength(done?target:next);camera.position.copy(controls.target).add(offset);
    if(done)goal.current=null;
    invalidate();
  },-.75);
  return null;
}

/**
 * The shadow map only redraws on request (autoUpdate is off). Rigs request it on every frame of a
 * swap or the intro, but the last of those frames is still mid-dissolve, and the final state
 * (outgoing rig hidden, incoming rig whole) was never redrawn: each device kept whichever
 * in-between shadow it happened to capture. Redraw once whenever the scene settles.
 */
function ShadowRefresh({settled}:{settled:string}) {
  const {gl,invalidate}=useThree();
  React.useEffect(()=>{gl.shadowMap.needsUpdate=true;invalidate();},[settled,gl,invalidate]);
  return null;
}

/** compileAsync, settling on success or failure alike; a synchronous throw settles too. */
function compileScene(gl:THREE.WebGLRenderer,scene:THREE.Object3D,camera:THREE.Camera,target?:THREE.Scene){
  try{return gl.compileAsync(scene,camera,target).then(()=>{},()=>{});}catch{return Promise.resolve();}
}

/**
 * Holds the very first WebGL frame until every program the forming desk needs (desk, stone,
 * sword, warp effect, screen hole, and the rig if its model is already parsed) has been linked
 * through parallel compile. Drawing first would link each of them synchronously on first use,
 * which froze the main thread for seconds on a cold shader cache. Until then the 2D FormingDesk
 * keeps shimmering. There is no timer: with a warm cache this settles on its first check.
 */
function FirstFrameGate({onWarm}:{onWarm:()=>void}) {
  const {gl,scene,camera}=useThree();
  const latest=React.useRef(onWarm);
  React.useLayoutEffect(()=>{latest.current=onWarm;},[onWarm]);
  React.useEffect(()=>{
    // A passive effect: StudioEnvironment's layout effect has already set scene.environment,
    // which is part of every standard material's program key.
    let cancelled=false;
    const hidden:THREE.Object3D[]=[];
    scene.traverse(object=>{if(!object.visible&&object.name==="time-warp-fx"){hidden.push(object);object.visible=true;}});
    // compile() gathers the programs synchronously, so visibility can be restored straight away.
    const linked=compileScene(gl,scene,camera);
    hidden.forEach(object=>{object.visible=false;});
    void linked.then(()=>{if(!cancelled){mark("first-frame-compiled");latest.current();}});
    return()=>{cancelled=true;};
  },[gl,scene,camera]);
  return null;
}

/**
 * Before the first reveal, compile every program the scene will need (desk, pedestal, peripherals,
 * shadow and warp-effect shaders), not just the GLB's. compileAsync uses parallel shader compile
 * where available, so the warp-in does not stall on its first frames.
 */
function SceneCompileGate({ready,onCompiled}:{ready:boolean;onCompiled:()=>void}) {
  const {gl,scene,camera}=useThree();
  const done=React.useRef(false),latest=React.useRef(onCompiled);
  React.useLayoutEffect(()=>{latest.current=onCompiled;},[onCompiled]);
  React.useEffect(()=>{
    if(!ready||done.current)return;
    done.current=true;
    const hidden:THREE.Object3D[]=[];
    scene.traverse(object=>{if(!object.visible&&object.name==="time-warp-fx"){hidden.push(object);object.visible=true;}});
    const finish=()=>{hidden.forEach(object=>{object.visible=false;});mark("scene-compiled");latest.current();};
    void compileScene(gl,scene,camera).then(finish);
  },[ready,gl,scene,camera]);
  return null;
}

/**
 * Viewport size for screen-space dissolves; one write per rendered frame.
 *
 * It also drives the first load. There is no loading screen: while the computer's model is
 * still on its way, the desk and the sword's stone (procedural, so already here) half-form out
 * of the blue warp cells and shimmer. When the model is ready, the same reveal runs on to solid
 * with the computer warping in. A cached model skips straight to that; nothing waits on a timer.
 */
function FxDriver({transition,reduced,intro,introDone,onFirstFrame}:{transition:React.RefObject<Transition|null>;reduced:boolean;intro:{value:number};introDone:boolean;onFirstFrame?:()=>void}) {
  const {gl,invalidate}=useThree();
  const began=React.useRef(0),announce=React.useRef(onFirstFrame);
  React.useLayoutEffect(()=>{announce.current=onFirstFrame;},[onFirstFrame]);
  // Set in the frame itself, before React has unmounted the 2D desk, so it stops drawing at once.
  const live=()=>{document.documentElement.dataset.sceneLive="1";queueMicrotask(()=>announce.current?.());};
  useFrame(()=>{
    const now=performance.now();
    gl.getDrawingBufferSize(HARDWARE_FX.viewport.value);HARDWARE_FX.time.value=now/1000;
    if(introDone||reduced){if(!began.current){began.current=now;live();}intro.value=introDone||!transition.current?1:transitionAmount(now,transition.current.start,reduced,transition.current.duration);return;}
    if(!began.current){
      // The 2D placeholder has been showing this same shimmer: carry on from where its ramp is now.
      const handed=Number(document.documentElement.dataset.deskForming);
      began.current=Number.isFinite(handed)&&handed>0&&handed<=now?handed:now;
      delete document.documentElement.dataset.deskForming;live();
    }
    HARDWARE_FX.mode.value=1;
    const change=transition.current,t=change&&change.from===""?transitionAmount(now,change.start,reduced,change.duration):0;
    const formed=Math.min(1,(now-began.current)/900),forming=formed*formed*(3-2*formed)*(.4+.05*Math.sin(now/380));
    intro.value=THREE.MathUtils.lerp(forming,1,t);
    // The shimmer needs frames of its own until the warp-in takes over.
    if(!change)invalidate();
  },-1);
  return null;
}

/**
 * Some WebKit views (notably in-app browsers) let the CSS3D layer drift from the WebGL
 * canvas after toolbar or visual-viewport changes. This compares the projected glass with
 * the live screen's DOM rect after each resize and corrects size or offset when they differ.
 */
function ScreenAlignmentGuard({overlayRef,screen,transition}:{overlayRef:React.RefObject<HTMLDivElement>;screen:ScreenRect;transition:React.RefObject<Transition|null>}) {
  const {camera,gl,size,setSize,invalidate}=useThree();
  const retry=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const checkRef=React.useRef<()=>void>(()=>{});
  const check=React.useCallback(()=>{
    const overlay=overlayRef.current,frame=overlay?.querySelector<HTMLElement>(".model-screen-html");
    if(!overlay||!frame)return;
    // Nothing to align while the glass faces away; a stale correction must not linger either.
    if(frame.parentElement?.dataset.facing==="0"){overlay.style.transform="";return;}
    // A correction measured for the previous computer is wrong for the next one:
    // clear it while the screen moves, then measure again once it has settled.
    if(transition.current){overlay.style.transform="";clearTimeout(retry.current);retry.current=setTimeout(()=>requestAnimationFrame(()=>checkRef.current()),120);return;}
    const canvas=gl.domElement.getBoundingClientRect();
    if(canvas.width<2||canvas.height<2)return;
    if(Math.abs(canvas.width-size.width)>1||Math.abs(canvas.height-size.height)>1){setSize(canvas.width,canvas.height,canvas.top,canvas.left);invalidate();return;}
    camera.updateMatrixWorld();
    const [x,y,z]=screen.position,w=screen.width/2,h=screen.height/2,box={l:Infinity,r:-Infinity,t:Infinity,b:-Infinity};
    for(const [dx,dy] of [[-w,-h],[w,-h],[w,h],[-w,h]]){
      const p=new THREE.Vector3(x+dx,y+dy,z).add(screen.offset).project(camera);
      const px=canvas.left+(p.x+1)/2*canvas.width,py=canvas.top+(1-p.y)/2*canvas.height;
      box.l=Math.min(box.l,px);box.r=Math.max(box.r,px);box.t=Math.min(box.t,py);box.b=Math.max(box.b,py);
    }
    overlay.style.transform="";
    const actual=frame.getBoundingClientRect();
    if(actual.width<2)return;
    const k=(box.r-box.l)/actual.width,dx=box.l-actual.left*k+overlay.getBoundingClientRect().left*(k-1),dy=box.t-actual.top*k+overlay.getBoundingClientRect().top*(k-1);
    const drift=Math.max(Math.abs(box.l-actual.left),Math.abs(box.t-actual.top),Math.abs(box.r-actual.right),Math.abs(box.b-actual.bottom));
    overlay.dataset.alignDrift=drift.toFixed(2);
    if(drift>1.5)overlay.style.transform=`translate(${dx}px,${dy}px) scale(${k})`;
  },[overlayRef,gl,size,setSize,camera,screen,transition,invalidate]);
  React.useLayoutEffect(()=>{checkRef.current=check;},[check]);
  React.useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const later=()=>{clearTimeout(timer);timer=setTimeout(()=>requestAnimationFrame(check),160);};
    later();
    const vv=window.visualViewport;
    window.addEventListener("resize",later);window.addEventListener("orientationchange",later);window.addEventListener("pageshow",later);
    vv?.addEventListener("resize",later);vv?.addEventListener("scroll",later);
    const frame=overlayRef.current?.querySelector(".model-screen-html");frame?.addEventListener("transitionend",later);
    return()=>{clearTimeout(timer);clearTimeout(retry.current);window.removeEventListener("resize",later);window.removeEventListener("orientationchange",later);window.removeEventListener("pageshow",later);vv?.removeEventListener("resize",later);vv?.removeEventListener("scroll",later);frame?.removeEventListener("transitionend",later);};
  },[check,overlayRef]);
  return null;
}

/** One level desk for every computer; only its finish blends during a switch. */
function SharedDesk({current,previous,transition,reduced,reveal}:{current:HardwareProfile;previous:HardwareProfile|null;transition:React.RefObject<Transition|null>;reduced:boolean;reveal:{value:number;outgoing:{value:number}}}) {
  const material=React.useRef<THREE.MeshStandardMaterial>(null!);
  const oak=useLoader(THREE.ImageLoader,"/aged-oak.jpg");
  const surface=React.useMemo(()=>workbenchFinish(oak),[oak]);
  const slab=React.useMemo(()=>{
    const geometry=new RoundedBoxGeometry(...DESK_SLAB.size,3,.032);
    // Project from above so the veneer continues around the bevel without wrapping a second mat onto the edge.
    const {position,uv}=geometry.attributes;
    const [width,height,depth]=DESK_SLAB.size;
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),z=position.getZ(i),drop=height/2-position.getY(i);
      // Fold a strip of oak down the sides so the grain has depth at the lip.
      const u=x-Math.sign(x)*drop*Math.abs(geometry.attributes.normal.getX(i));
      const v=z-Math.sign(z)*drop*Math.abs(geometry.attributes.normal.getZ(i));
      uv.setXY(i,u/width+.5,.5-v/depth);
    }
    return geometry;
  },[]);
  React.useEffect(()=>()=>{surface.dispose();slab.dispose();},[surface,slab]);
  // The desk materialises with the first computer, then stays.
  React.useLayoutEffect(()=>{addPixelDissolve(material.current,reveal);material.current.needsUpdate=true;},[reveal]);
  const colors=React.useMemo(()=>({from:new THREE.Color(DESK_COLORS[(previous??current).id]),to:new THREE.Color(DESK_COLORS[current.id])}),[current,previous]);
  useFrame(()=>{
    const change=transition.current,t=change?transitionAmount(performance.now(),change.start,reduced,change.duration):1;
    material.current.color.copy(colors.from).lerp(colors.to,t);
  });
  return <mesh receiveShadow position={DESK_SLAB.center} geometry={slab}><meshStandardMaterial map={surface} ref={material} color={DESK_COLORS[current.id]} roughness={.7}/></mesh>;
}

type Placement = { display: THREE.Vector3; tower: THREE.Vector3 };
/** The glass and its hit region follow the same translation as the case. Heavy
 * hardware pushes peripherals, but the mouse cannot knock a monitor over. */
function CaseBody({body,desk,physics,interaction,offset,scale,enabled,reset,children}:{
  body:DeskBody;desk:DeskBounds;physics:DeskWorld;interaction:(busy:boolean)=>void;
  offset:THREE.Vector3;scale:number;enabled:boolean;reset:()=>void;children:React.ReactNode
}){
  const drag=useDeskDrag(desk,{width:body.halfX*2,depth:body.halfZ*2,angle:0},physics,interaction,true,true);
  const down=(event:ThreeEvent<PointerEvent>)=>{
    if(!enabled)return;
    drag.begin(event,{
      onTravel:()=>{
        const p=drag.groupRef.current!.position;
        offset.set((p.x-body.x)*scale,0,(p.z-body.z)*scale);
      },
      onEnd:()=>{
        const p=drag.groupRef.current?.position;
        if(p&&(p.x<desk.minX||p.x>desk.maxX||p.z<desk.minZ||p.z>desk.maxZ))reset();
      },
    });
  };
  return <group name="movable-case" ref={drag.groupRef} position={[body.x,0,body.z]}>
    <group position={[-body.x,0,-body.z]} onPointerDown={down}>{children}</group>
  </group>;
}

/** Retains loaded cases, but only active/transition peripherals need scene resources. */
function ComputerRig({coffee,placement,reset,loading,profile,current,previous,transition,onReady,interaction,moving,reduced,home}: {coffee:boolean;placement:Placement;reset:()=>void;loading:boolean;home:number;profile:HardwareProfile;current:string;previous:string|null;transition:React.RefObject<Transition|null>;onReady:(asset:string)=>void;interaction:(active:boolean)=>void;moving:boolean;reduced:boolean}) {
  const root=React.useRef<THREE.Group>(null!);
  const {gl,camera,scene:world,invalidate}=useThree();
  const reveal=React.useMemo(()=>({value:0,outgoing:{value:0}}),[]);
  const warmPhase=React.useRef<"compile"|"upload"|"ready">("compile");
  const warmTimer=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  // Stable identity: a new one would re-run the rig's shader warm-up and hide it again.
  const compiled=React.useCallback(()=>{
    if(warmPhase.current!=="compile")return;
    mark(`compiled:${profile.id}`);warmPhase.current="upload";invalidate();
  },[invalidate,profile.id]);
  React.useEffect(()=>()=>clearTimeout(warmTimer.current),[]);
  const alignment=React.useMemo(()=>rigAlignment(profile),[profile]);
  const bodies=React.useMemo(()=>alignedDeskObstacles(profile),[profile]);
  const physics=React.useMemo<DeskWorld>(()=>new Map([["pedestal",switchObstacle(profile)]]),[profile]);
  const desk=React.useMemo(()=>{
    const {offset,scale}=alignment,[cx,,cz]=DESK_SLAB.center,hx=DESK_SLAB.size[0]/2-.05,hz=DESK_SLAB.size[2]/2-.05;
    return {minX:(cx-hx-offset.x)/scale,maxX:(cx+hx-offset.x)/scale,minZ:(cz-hz-offset.z)/scale,maxZ:(cz+hz-offset.z)/scale};
  },[alignment]);
  const pad=React.useMemo(()=>({minX:profile.bounds[0],maxX:profile.bounds[1],minZ:profile.bounds[2],maxZ:profile.bounds[3]}),[profile]);
  const shown=profile.asset===current||profile.asset===previous;
  React.useLayoutEffect(()=>{
    // Peripherals remount at their original positions on a hardware swap.
    if(!shown){placement.display.set(0,0,0);placement.tower.set(0,0,0);}
  },[placement,shown]);
  // Compile the whole rig (case, keyboard, mouse, contact shadow) against the studio's lights and
  // environment, not just the GLB: compile walks hidden objects, so the root can stay invisible.
  // It runs after the layout effects that attach each material's dissolve, so the keys match.
  React.useEffect(()=>{
    let cancelled=false;
    void compileScene(gl,root.current,camera,world).then(()=>{if(!cancelled)compiled();});
    return()=>{cancelled=true;};
  },[gl,camera,world,compiled,shown]);
  React.useLayoutEffect(()=>{
    if(!shown)return;
    // Peripherals and the desk dissolve with the case, using their owned materials.
    root.current.traverse(object=>{if(object instanceof THREE.Mesh){
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials)if(material.customProgramCacheKey()!=="storm-pixel-dissolve-v3"){
        addPixelDissolve(material,reveal);material.needsUpdate=true;
      }
    }});
    gl.shadowMap.needsUpdate=true;
  },[shown,gl,reveal,home]);
  useFrame(()=>{
    if(warmPhase.current!=="ready"){
      // Only WebGL uploads through a zero-opacity draw. WebGPU ignores those
      // draws, so keep its scene graph hidden until the actual reveal.
      root.current.visible=warmPhase.current==="upload" && gl instanceof THREE.WebGLRenderer;
      reveal.value=0;reveal.outgoing.value=0;
      if(warmPhase.current==="upload"&&warmTimer.current===undefined){
        const casters:THREE.Mesh[]=[];
        root.current.traverse(object=>{if(object instanceof THREE.Mesh&&object.castShadow){casters.push(object);object.castShadow=false;}});
        // Runs after this normal render uploads the hidden rig's buffers and textures.
        warmTimer.current=setTimeout(()=>{
          casters.forEach(mesh=>{mesh.castShadow=true;});warmPhase.current="ready";
          gl.shadowMap.needsUpdate=true;onReady(profile.asset);invalidate();
        },0);
      }
      return;
    }
    const change=transition.current;
    const t=change?transitionAmount(performance.now(),change.start,reduced,change.duration):1;
    // A warm rig can finish a frame before the scene is compiled. Keep it hidden
    // until the parent commits the reveal, including on a cached page reload.
    reveal.value=rigReveal(loading,profile.asset,current,change?.from,t);
    reveal.outgoing.value=change&&profile.asset===change.from?1:0;
    root.current.visible=reveal.value>0;
    if(change)gl.shadowMap.needsUpdate=true;
  });
  const keyboard=keyboardStart(profile.id);keyboard[1]=alignment.deskY;
  const mouse:[number,number,number]=[profile.mouse[0],alignment.deskY,profile.mouse[2]];
  const screen=profile.screen.position;
  return <group ref={root} position={alignment.offset} scale={alignment.scale} visible={false}>
    {bodies.map((body,i)=><CaseBody key={home+"-"+i+"-"+shown} body={body} desk={desk} physics={physics} interaction={interaction}
      scale={alignment.scale} offset={i===0?placement.display:placement.tower} reset={reset}
      enabled={shown&&!loading&&profile.asset===current&&!transition.current}>
      {/* Shadows have no pointer surface of their own. */}
      {shown&&<ContactShadow body={body} deskY={alignment.deskY} reveal={reveal}/>}
      <group position={screen} quaternion={alignment.rotation}>
        <group position={[-screen[0],-screen[1],-screen[2]]}>
          <HardwareModel tower={i===1} profile={profile} onInteractionChange={interaction} reveal={reveal} enabled={warmPhase.current==="ready"&&profile.asset===current&&!transition.current} spin={moving&&profile.id==="rgb"&&shown}/>
        </group>
      </group>
    </CaseBody>)}
    {shown&&<React.Fragment key={home}>
      {coffee&&<Cappuccino desk={desk} physics={physics} interaction={interaction} scale={alignment.scale}
        origin={[(3.71-alignment.offset.x)/alignment.scale,alignment.deskY,(1.94-alignment.offset.z)/alignment.scale]}/>}
      {profile.keyboard&&<RetroKeyboard position={keyboard} tone={profile.id==="rgb"?"modern":"classic"} bounds={desk} physics={physics} onInteractionChange={interaction}/>}
      {profile.id!=="laptop"&&<RetroMouse position={mouse} bounds={desk} pad={pad} tone={profile.id==="classic"?"classic":"modern"} shape={profile.id==="rgb"?"ergo":"box"} physics={physics} onInteractionChange={interaction}/>}
    </React.Fragment>}
  </group>;
}

/** Fans ask for at most 30fps; static rigs and hidden pages have no recurring timer. */
function SceneTicker({moving,spinning,transition,reduced,onComplete,version}: {moving:boolean;spinning:boolean;version:string;transition:React.RefObject<Transition|null>;reduced:boolean;onComplete:()=>void}) {
  const invalidate=useThree(state=>state.invalidate);
  const timer=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  React.useEffect(()=>{
    clearTimeout(timer.current);timer.current=undefined;
    if(moving||transition.current)invalidate();
    return()=>clearTimeout(timer.current);
  },[moving,spinning,transition,invalidate,reduced,version]);
  useFrame(()=>{
    clearTimeout(timer.current);timer.current=undefined;
    const change=transition.current;
    if(change){
      if(transitionAmount(performance.now(),change.start,reduced,change.duration)>=1)onComplete();
      else {invalidate();return;}
    }
    if(moving&&spinning)timer.current=setTimeout(()=>invalidate(),1000/30);
  });
  return null;
}

class RigBoundary extends React.Component<{asset:string;onFailure:(asset:string)=>void;children:React.ReactNode},{failed:boolean}> {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){this.props.onFailure(this.props.asset);}
  render(){return this.state.failed?null:this.props.children;}
}

export default function OldMac3D({onScreenSlot,onScreenTap,onFirstFrame,active=true}: {onScreenSlot:(slot:HTMLElement,mounted?:boolean)=>void;onScreenTap?:()=>void;
  /** The scene has drawn its first frame, so the page's 2D placeholder can go. */
  onFirstFrame?:()=>void;active?:boolean}) {
  const isMobile=useIsMobileViewport();
  const [profiles]=React.useState(()=>HARDWARE_PROFILES.map(profile=>profile.id==="classic"&&readStoredSetting("storm-mac-soft-case-v1")==="1"?{...profile,asset:ROUNDED_MAC_ASSET}:profile));
  const [selected,setSelected]=React.useState(()=>initialHardware().id);
  const [current,setCurrent]=React.useState(()=>profiles.find(profile=>profile.id===selected)!);
  const [previous,setPrevious]=React.useState<HardwareProfile|null>(null);
  const [library,setLibrary]=React.useState(()=>[selected]);
  const [prepared,setPrepared]=React.useState<string[]>([]);
  const [failed,setFailed]=React.useState<string[]>([]);
  const [requested]=React.useState(()=>new URLSearchParams(location.search).get("renderer"));
  const compare=new URLSearchParams(location.search).has("perf") && (requested==="webgpu" || requested==="webgl");
  const [rust,setRust]=React.useState(()=>requested!=="webgl" && "gpu" in navigator && !!navigator.gpu);
  const [fallback,setFallback]=React.useState(false);
  const [trial,setTrial]=React.useState(false);
  const [samples,setSamples]=React.useState<Record<string,Result>>({});
  const backend=rust?"webgpu":"webgl";
  const other=rust?"webgl":"webgpu";
  const sample=samples[current.id+backend], baseline=samples[current.id+other];
  const [canvasVersion,setCanvasVersion]=React.useState(0);
  /** No WebGL frame is drawn until FirstFrameGate has the first frames' programs linked. */
  const [shadersWarm,setShadersWarm]=React.useState(false);
  const warmed=React.useCallback(()=>setShadersWarm(true),[]);
  const [lightingVersion,setLightingVersion]=React.useState(0);
  const [contextFailed,setContextFailed]=React.useState(false);
  const recoveryAttempts=React.useRef(0);
  const controlsRef=React.useRef<OrbitControlsImpl|null>(null);
  const screenPinRef=React.useRef<HTMLDivElement>(null!),screenLayerRef=React.useRef<HTMLDivElement>(null!),invalidateRef=React.useRef<()=>void>(()=>{});
  const screenResized=React.useCallback(()=>{invalidateRef.current();window.dispatchEvent(new Event("resize"));},[]);
  const eventSourceRef=React.useRef<HTMLDivElement>(null!);
  const stageRef=React.useRef<HTMLDivElement>(null!);
  const screenOverlayRef=React.useRef<HTMLDivElement>(null!);
  const tapRef=React.useRef(onScreenTap);
  const transition=React.useRef<Transition|null>(null);
  const swordCue=React.useRef<SwordCue|null>(null);
  const pendingMode=React.useRef<TransitionMode>("scan");
  const [screenFx,setScreenFx]=React.useState<ScreenFx>(null);
  const [notice,setNotice]=React.useState("");
  const [home,setHome]=React.useState(0);
  const [coffeeLink]=React.useState(()=>new URLSearchParams(location.search).has("coffee"));
  const [unlocked,setUnlocked]=React.useState(false);
  const reset=()=>{
    window.dispatchEvent(new Event("storm-hardware-cancel"));
    setUnlocked(false);setHome(value=>value+1);
  };
  const [pulling,setPulling]=React.useState(false);
  // The first mug forms with the arriving computer, never on the departing one.
  const coffee=coffeeLink||unlocked;
  const revealingCoffee=pulling&&!!previous;
  /** First load: the desk shimmers half-formed over the rain, then the computer warps in once it is fully ready. */
  const [intro,setIntro]=React.useState<"loading"|"revealing"|"done">("loading");
  const introReveal=React.useMemo(()=>({value:0,outgoing:{value:0}}),[]);
  const {moving,reduced}=useSceneMotion(active);
  const nextProfile=profiles.find(profile=>profile.id===selected)!;
  React.useEffect(()=>{tapRef.current=onScreenTap;},[onScreenTap]);
  React.useEffect(()=>{if(!active)window.dispatchEvent(new Event("storm-hardware-cancel"));},[active]);
  const ready=React.useCallback((asset:string)=>{mark(`ready:${asset}`);setPrepared(value=>value.includes(asset)?value:[...value,asset]);},[]);
  const activeRef=React.useRef(active);React.useLayoutEffect(()=>{activeRef.current=active;},[active]);
  const interaction=React.useCallback((busy:boolean)=>{if(controlsRef.current)controlsRef.current.enabled=activeRef.current&&!busy;},[]);
  const select=React.useCallback((id:typeof selected)=>{
    setLibrary(value=>value.includes(id)?value:[...value,id]);
    setSelected(id);
    const url=new URL(location.href);
    if(url.searchParams.has("rig")){
      url.searchParams.set("rig",id);
      history.replaceState(history.state,"",url);
    }else writeStoredSetting(HARDWARE_STORAGE_KEY,id);
  },[]);
  const index=profiles.findIndex(profile=>profile.id===selected);
  const available=profiles.filter(profile=>!failed.includes(profile.asset));
  const position=available.findIndex(profile=>profile.id===selected);
  const isLast=position===available.length-1;
  const following=available[position+1],earlier=available[position-1];
  const busy=trial||selected!==current.id||!!previous||pulling||intro!=="done";
  const warm=()=>{if(!following)return;useGLTF.preload(following.asset);setLibrary(value=>value.includes(following.id)?value:[...value,following.id]);};
  const forward=()=>{
    if(busy)return;
    if(isLast){swordCue.current={kind:"hum",start:performance.now()};setNotice("The sword hums.");return;}
    mark(`switch-click:${following.id}`);pendingMode.current="scan";setNotice("");select(following.id);
  };
  const pull=()=>{
    if(busy||!earlier)return;
    mark(`switch-click:${earlier.id}`);swordCue.current={kind:"pull",start:performance.now()};setPulling(true);setNotice("");
    setLibrary(value=>value.includes(earlier.id)?value:[...value,earlier.id]);
    setTimeout(()=>{pendingMode.current="warp";select(earlier.id);},reduced?0:PULL_RISE_MS);
  };
  const rigFailure=React.useCallback((asset:string)=>{
    setFailed(value=>value.includes(asset)?value:[...value,asset]);
    if(asset===current.asset)setContextFailed(true);
    else setSelected(current.id);
  },[current]);
  const complete=React.useCallback(()=>{
    mark("switch-end");transition.current=null;
    if(swordCue.current?.kind==="pull"){swordCue.current=null;setUnlocked(true);}
    setPulling(false);setPrevious(null);setScreenFx(null);
    setIntro(value=>value==="revealing"?"done":value);
  },[]);
  const [sceneCompiled,setSceneCompiled]=React.useState(false);
  React.useEffect(()=>{
    if(intro!=="loading"||!prepared.includes(current.asset)||!sceneCompiled||transition.current)return;
    // Warp in from nothing: no outgoing rig, same blue effect as pulling the sword.
    const start=performance.now();HARDWARE_FX.mode.value=1;
    mark("intro-start");transition.current={from:"",to:current.asset,start,mode:"warp",duration:INTRO_MS};
    setScreenFx({mode:"warp",start,duration:INTRO_MS});setIntro("revealing");
  },[intro,prepared,current,sceneCompiled]);
  React.useEffect(()=>{
    if(nextProfile.asset===current.asset||!prepared.includes(nextProfile.asset)||transition.current)return;
    window.dispatchEvent(new Event("storm-hardware-cancel"));
    const mode=pendingMode.current,duration=mode==="warp"?WARP_MS:TRANSITION_MS,start=performance.now();
    pendingMode.current="scan";HARDWARE_FX.mode.value=mode==="warp"?1:0;
    mark("switch-start");transition.current={from:current.asset,to:nextProfile.asset,start,mode,duration};
    setPrevious(current);setCurrent(nextProfile);setScreenFx({mode,start,duration});
  },[nextProfile,current,prepared,previous]);
  React.useEffect(()=>{
    if(!active||!prepared.includes(current.asset)||library.some(id=>{const asset=profiles.find(profile=>profile.id===id)!.asset;return !prepared.includes(asset)&&!failed.includes(asset);}))return;
    const next=profiles.find(profile=>!library.includes(profile.id)&&!failed.includes(profile.asset));if(!next)return;
    const timer=setTimeout(()=>setLibrary(value=>value.includes(next.id)?value:[...value,next.id]),400);
    return()=>clearTimeout(timer);
  },[active,prepared,current,library,profiles,failed]);
  const restoreLighting=React.useCallback(()=>setLightingVersion(value=>value+1),[]);
  const recoverContext=React.useCallback(()=>{
    transition.current=null;swordCue.current=null;setPulling(false);setPrevious(null);setPrepared([]);setScreenFx(null);setIntro("loading");
    if(recoveryAttempts.current++===0){setShadersWarm(false);setCanvasVersion(value=>value+1);}else setContextFailed(true);
  },[]);
  const switchRenderer=React.useCallback((next:boolean,failed=false)=>{
    window.dispatchEvent(new Event("storm-hardware-cancel"));
    transition.current=null;swordCue.current=null;setPulling(false);setPrevious(null);
    setSelected(current.id);setPrepared([]);setScreenFx(null);setIntro("loading");
    setSceneCompiled(false);setShadersWarm(false);setTrial(false);
    setRust(next);setFallback(failed);setCanvasVersion(v=>v+1);
    if(!failed){
      const url=new URL(location.href);
      url.searchParams.set("renderer",next?"webgpu":"webgl");
      history.replaceState(history.state,"",url);
    }
  },[current.id]);
  const factory=React.useCallback(({canvas}:{canvas:unknown})=>rustRenderer(canvas as HTMLCanvasElement,reason=>{
    console.warn("Rust renderer unavailable. Switching to WebGL.",reason);
    switchRenderer(false,true);
  }),[switchRenderer]);
  const finishTrial=React.useCallback((result:Result|null)=>{
    if(result)setSamples(records=>({...records,[current.id+backend]:result}));
    setTrial(false);
  },[current.id,backend]);
  React.useEffect(()=>{if(!active)setTrial(false);},[active]);
  const placements=React.useMemo(()=>new Map(profiles.map(p=>[p.id,{
    display:new THREE.Vector3(),tower:new THREE.Vector3()
  }])),[profiles]);
  React.useLayoutEffect(()=>{
    placements.forEach(({display,tower})=>{display.set(0,0,0);tower.set(0,0,0);});
  },[placements,home,canvasVersion]);
  const screen=React.useMemo(()=>({...screenFor(current),offset:placements.get(current.id)!.display}),[current,placements]);
  const fromScreen=React.useMemo(()=>previous?{...screenFor(previous),offset:placements.get(previous.id)!.display}:screen,[previous,screen,placements]);
  if(contextFailed)throw new Error("The graphics context could not be restored.");
  return <div ref={stageRef} className={`r3f-wrap ${styles.stage}`} data-intro={intro} data-hardware={current.id} data-renderer={rust?"webgpu":"webgl"} data-prepared-models={prepared.length} data-transition={previous?transition.current?.mode??"dissolve":"idle"}>
    <div ref={screenLayerRef} className={styles.screenLayer}>
      {/* Never keyed by hardware: the desktop's DOM host and all app state survive every change. */}
      <div ref={screenPinRef} className={styles.screenPin}>
        <ScreenSlot screen={screen} glass={current.id} reduced={reduced} fx={screenFx} onSlot={onScreenSlot} onResized={screenResized} tapRef={tapRef}/>
      </div>
    </div>
    <div className={styles.canvas}>
      <Canvas gl={rust?factory:undefined} key={canvasVersion} frameloop={active&&shadersWarm?"demand":"never"} shadows dpr={isMobile?[1,1.5]:[1,2]} eventSource={eventSourceRef} camera={{position:INITIAL_CAMERA,fov:CAMERA_FOV}} onCreated={state=>{mark("canvas-created");if(location.search.includes("perf"))Object.assign(window,{__stormThree:state});state.gl.shadowMap.autoUpdate=false;state.gl.shadowMap.needsUpdate=true;}}>
        <StudioLighting key={lightingVersion} rust={rust}/>
        {!rust&&<ContextRecovery onRestore={restoreLighting} onRecover={recoverContext} active={active}/>}
        {profiles.filter(profile=>library.includes(profile.id)).map(profile=><RigBoundary key={profile.asset} asset={profile.asset} onFailure={rigFailure}><React.Suspense fallback={null}>
          <ComputerRig coffee={coffee||(revealingCoffee&&profile.id===current.id)} reset={reset} placement={placements.get(profile.id)!} loading={intro==="loading"} home={home} profile={profile} current={current.asset} previous={previous?.asset??null} transition={transition} onReady={ready} interaction={interaction} moving={moving} reduced={reduced}/>
        </React.Suspense></RigBoundary>)}
        <FirstFrameGate onWarm={warmed}/>
        <SceneCompileGate ready={prepared.includes(current.asset)} onCompiled={()=>setSceneCompiled(true)}/>
        <FxDriver transition={transition} reduced={reduced} intro={introReveal} introDone={intro==="done"} onFirstFrame={onFirstFrame}/>
        <SwordPedestal portalRef={screenOverlayRef} index={index} label={PLAQUE_LABELS[profiles[index].id]} isLast={isLast} rewindTo={earlier?.label} busy={busy} onForward={forward} onPull={pull} onWarm={warm}
          deskY={DESK_Y} oldDeskY={DESK_Y} scale={1} oldScale={1} transition={transition} cue={swordCue} reduced={reduced} reveal={introReveal}/>
        <TimeWarpFX transition={transition} cue={swordCue} reduced={reduced} deskY={DESK_Y} oldDeskY={DESK_Y} forming={intro==="loading"}/>
        <SharedDesk current={current} previous={previous} transition={transition} reduced={reduced} reveal={introReveal}/>
        <pointLight position={[4,.5,-.55]} color="#77f7dd" intensity={current.id==="rgb"?1.3:0} distance={2.4}/><pointLight position={[3.5,-.45,-.6]} color="#be91ff" intensity={current.id==="rgb"?.8:0} distance={2}/>
        <ScreenPin screen={screen} from={fromScreen} transition={transition} pinRef={screenPinRef} hitRef={eventSourceRef} reduced={reduced} introDone={intro==="done"} invalidateRef={invalidateRef} onSettled={screenResized}/>
        <OrbitControls makeDefault ref={controlsRef} enabled={active&&!trial} enableDamping dampingFactor={.1} rotateSpeed={.65} enablePan={false} enableZoom={false} minDistance={3} maxDistance={24} minPolarAngle={Math.PI/4} maxPolarAngle={Math.PI/2.02}/>
        <ZoomGestures controlsRef={controlsRef} stageRef={stageRef} screenRef={screenLayerRef} active={active&&!trial}/>
        {trial&&<RendererTrial rig={current.id} offset={screen.offset} coffee={coffee} finish={finishTrial}/>}
        <SceneFraming rig={current.id} coffee={coffee||revealingCoffee} screen={screen} from={fromScreen} transition={transition} controlsRef={controlsRef} active={active} home={home} reduced={reduced}/>
        <ScreenAlignmentGuard overlayRef={screenLayerRef} screen={screen} transition={transition}/>
        <ShadowRefresh settled={`${current.asset}|${previous?.asset??""}|${intro}`}/>
        <SceneTicker version={current.asset+intro} moving={moving} spinning={current.id==="rgb"||previous?.id==="rgb"} transition={transition} reduced={reduced} onComplete={complete}/>
      </Canvas>
    </div>
    {/* Pointer layer for the 3D scene; ScreenPin cuts the live screen's quad out of it. */}
    {trial && <div className={styles.trialShield}/>}
    <div ref={eventSourceRef} className={styles.hitLayer}/>
    <div ref={screenOverlayRef} className={styles.screenOverlay}/>
    {compare && <aside className={styles.compare} aria-label="Renderer comparison">
      <div><strong>{rust?"Rust · WebGPU":"Three.js · WebGL"}</strong>
        <button type="button" disabled={busy} onClick={()=>switchRenderer(!rust)}>{rust?"Try WebGL":"Try WebGPU"}</button>
      </div>
      {fallback && <span role="alert">WebGPU unavailable. Using WebGL.</span>}
      <div>
        <output data-engine={backend}>{trial?"Measuring orbit…":sample?
          `${sample.fps.toFixed(1)} fps · ${sample.p95.toFixed(1)} ms p95`:"4 second orbit"}</output>
        <button type="button" disabled={!trial&&(busy||prepared.length+failed.length<profiles.length)}
          onClick={()=>{if(trial){finishTrial(null);return;}window.dispatchEvent(new Event("storm-hardware-cancel"));setTrial(true);}}>{trial?"Cancel":"Run test"}</button>
      </div>
      {baseline && <small>{rust?"WebGL":"WebGPU"} · {baseline.fps.toFixed(1)} fps · {baseline.p95.toFixed(1)} ms p95</small>}
      {sample && <small>{sample.width} × {sample.height} · {sample.frames} frames</small>}
      {sample && baseline && (sample.width!==baseline.width || sample.height!==baseline.height) && <span>Different resolutions. Rerun both tests.</span>}
    </aside>}
    <DeskControls current={current.id} busy={busy} unavailable={profiles.filter(p=>failed.includes(p.asset)).map(p=>p.id)}
      select={select} reset={reset}/>
    <span className={styles.status} role="status">{intro==="loading"?"Loading the 3D desk…":selected!==current.id?"Preparing computer…":notice||`${current.label}. ${earlier?"Pull the sword to go back. ":""}${following?"Press the stone button to move forward.":""}`}</span>
  </div>;
}
