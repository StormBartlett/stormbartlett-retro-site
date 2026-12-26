"use client";

import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { rustRenderer } from "./rustRenderer";
import type { WebGLDeskRenderer } from "./webglRenderer";
import type { Result } from "./RendererTrial";
import { AdaptiveResolution } from "./AdaptiveResolution";
import { workbenchFinish } from "./workbench";
import { Canvas, useFrame, useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as React from "react";
import * as THREE from "three";
import { reportInteraction, RetroKeyboard, RetroMouse, useDeskDrag, type DeskBounds } from "./RetroHardware";
import { useSurfaceGesture } from "./useSurfaceGesture";
import { moveCursor, type DeskWorld, type DeskBody } from "./deskPhysics";
import { readStoredSetting, useMediaQuery, writeStoredSetting } from "./FullscreenContext";
import { CAMERA_FOV, CUP_PLACE, DESK_SLAB, framingAspect, frontCamera, localDeskY } from "./deskView";
import { HARDWARE_PROFILES, HARDWARE_STORAGE_KEY, hardwareProfile, keyboardStart, peripheralSize, rigPartIndex, rigParts, ROUNDED_MAC_ASSET, type HardwareProfile } from "./hardwareProfiles";
import { bendDesktop, bentRect, glassOutline, type Panel, type View } from "./curvedScreen";
import { addPixelDissolve, alignedDeskObstacles, disposeMergedGeometry, glassDepth, mergeStaticMeshes, seamlessCrtBezel, seatSideVents, addMouldedPlastic, DESK_COLORS, DESK_Y, HARDWARE_FX, prepareFanRotors, quadMatrix3d, rigAlignment, rigReveal, roundedRect, screenFor, switchObstacle, transitionAmount, TRANSITION_MS, WARP_MS, type TransitionMode } from "./hardwareScene";
import { PULL_RISE_MS, SwordPedestal, TimeWarpFX, type SwitchTransition, type SwordCue } from "./SwordPedestal";
import { flatPin, isWorn, useAirPixels, wornCamera } from "./glasses";
import { ERA_REQUEST_EVENT } from "./eras/eraSwitch";
import { dressWorkstation, pressWorkstationControl, WorkstationScene } from "./WorkstationScene";
import { OAK_URL } from "./modelUrl";
import { setEra } from "./eras";
import { findEgg } from "./eggs";
import styles from "./HardwareGallery.module.css";

// Parts that most visits never see, or not yet, come in their own files.
const loadGlasses=()=>Promise.all([import("./SpatialScene"),import("./GlassesView")]);
const SpatialScene=React.lazy(()=>import("./SpatialScene").then(module=>({default:module.SpatialScene})));
const GlassesView=React.lazy(()=>import("./GlassesView").then(module=>({default:module.GlassesView})));
const RendererTrial=React.lazy(()=>import("./RendererTrial").then(module=>({default:module.RendererTrial})));
let Cappuccino:typeof import("./Cappuccino").Cappuccino|undefined;
const loadCup=()=>import("./Cappuccino").then(module=>{Cappuccino=module.Cappuccino;});

const INITIAL_CAMERA: [number,number,number] = [1.2,1.3,9];
const INTRO_MS = 850;
type ControlsRef = React.RefObject<OrbitControlsImpl|null>;
type Transition = SwitchTransition;
type ScreenFx = {mode:TransitionMode;start:number;duration:number}|null;
/** User Timing marks for profiling cold load and switches; they cost nothing without an observer. */
const mark=(name:string)=>{try{performance.mark(`storm:${name}`);}catch{}};
mark("hardware-chunk");
const savesData=()=>!!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData;
const isRust=(gl:object)=>"isRustRenderer" in gl;
const cueNow=(kind:SwordCue["kind"]):SwordCue=>({kind,start:performance.now()});

function initialHardware() {
  const rig=new URLSearchParams(location.search).get("rig");
  return HARDWARE_PROFILES.find(profile=>profile.id===rig) ?? hardwareProfile(readStoredSetting(HARDWARE_STORAGE_KEY));
}

const wantsRust=()=>new URLSearchParams(location.search).get("renderer")!=="webgl"&&"gpu" in navigator&&!!navigator.gpu;

export function preloadHardware() {
  const chosen=initialHardware();
  const soft=readStoredSetting("storm-mac-soft-case-v1")==="1";
  // Only the computer the visitor will see first; the others queue once it is ready,
  // so they never compete with it for bandwidth or parse time.
  useGLTF.preload(chosen.id==="classic"&&soft?ROUNDED_MAC_ASSET:chosen.asset);
  // If the desk still had to wait for its oak on the first render, React would hold the whole scene
  // back for 300 ms (its Suspense throttle), long after the picture had arrived.
  useLoader.preload(THREE.ImageLoader,OAK_URL);
  // Whichever renderer it will be, its code comes along now.
  if(wantsRust())void import("./gpuBridge").then(module=>module.loadDesk()).catch(()=>{});
  else void import("./webglRenderer").catch(()=>{});
  if(chosen.id==="spatial")void loadGlasses().catch(()=>{});
  if(new URLSearchParams(location.search).has("coffee"))void loadCup().catch(()=>{});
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

type Reveal={value:number;outgoing?:{value:number}};
/**
 * One draggable part of a computer, ready to draw: its own batched meshes and dissolving materials.
 * Built once per rig and kept, so neither a switch nor a tidy desk builds or uploads anything again.
 */
function prepareModel(cached:THREE.Group,profile:HardwareProfile,part:number,reveal:Reveal,gl:THREE.WebGLRenderer){
  const scene=cached.clone(false),materials=new Map<THREE.Material,THREE.Material>(),pictures=new Map<THREE.Texture["source"],THREE.Texture>();
  // Each part batches its own static meshes, so it can move on its own.
  const place=rigParts(profile.id)[part].place;
  for(const source of cached.children){
    if(rigPartIndex(profile.id,source.name)!==part)continue;
    const child=source.clone(true);scene.add(child);
    if(place){
      child.position.set(place.x,localDeskY(profile.id)+place.footOffset*place.scale,place.z);
      child.rotation.set(0,place.yaw,0);
      child.scale.setScalar(place.scale);
    }
  }
  // The exporter writes one texture per material even when they show the same picture: upload it once.
  const shared=(map:THREE.Texture|null)=>{if(map&&!pictures.has(map.source))pictures.set(map.source,map);return map&&pictures.get(map.source)!;};
  scene.traverse(object=>{if(object instanceof THREE.Mesh){
    const copy=(source:THREE.Material)=>{
      // Photographed parts (bake_card.py) carry their own light: show the picture as it is.
      // A "glow" is the picture of their light alone, laid over them in the build's current colour.
      const glow=source.name.startsWith("glow"),picture=(glow||source.name.startsWith("photo"))&&source instanceof THREE.MeshStandardMaterial;
      if(!materials.has(source)){const owned=picture?new THREE.MeshBasicMaterial({name:source.name,map:shared(source.map),toneMapped:false,...glow&&{transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}}):source.clone();
        if(picture&&source.map)source.map.anisotropy=8;addPixelDissolve(owned,reveal);materials.set(source,owned);}
      return materials.get(source)!;
    };
    object.material=Array.isArray(object.material)?object.material.map(copy):copy(object.material);
  }});
  // Ivory case and bezel get a moulded-plastic stipple; one tiny shared normal map.
  if(profile.id==="classic"){seamlessCrtBezel(scene);seatSideVents(scene);addMouldedPlastic(scene,/^ivory$/i);}
  const rotors=prepareFanRotors(scene);mergeStaticMeshes(scene);
  const dressing=profile.id==="rgb"?dressWorkstation(scene):null;
  dressing?.materials.forEach(material=>{addPixelDissolve(material,reveal);materials.set(material,material);});
  const lights=profile.id==="rgb" ? [...materials.values()].filter((m):m is THREE.MeshStandardMaterial=>
    m instanceof THREE.MeshStandardMaterial && /^(teal|violet|pink)/i.test(m.name)) : [];
  const glows=(["teal","violet","pink"] as const).flatMap((tone,i)=>[...materials.values()].flatMap(m=>m instanceof THREE.MeshBasicMaterial&&m.name==="glow "+tone?[{m,i}]:[]));
  lights.forEach((m,i)=>{
    m.color.setScalar(.012);
    m.emissive.setHSL(.48+i*.17,1,.49);
    // The Rust shader compresses each glow itself; WebGL's film curve would bleach it.
    m.emissiveIntensity=isRust(gl)?2.4:1.05;
  });
  // Metal and glass catch the studio strips; matte plastics stay soft.
  scene.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    const used=Array.isArray(object.material)?object.material:[object.material];
    // Unlit parts are lights and glowing coolant. As casters, their moving vertices would redraw the shadow every frame.
    object.castShadow=!/[ _]blade[ _]\d+$/.test(object.name)&&!used.some(material=>material.transparent||material instanceof THREE.MeshBasicMaterial);
    object.receiveShadow=true;
    for(const material of used)if(material instanceof THREE.MeshStandardMaterial)material.envMapIntensity=material.metalness>.4||material.transparent||material.roughness<.25?1.45:.75;
  });
  return {scene,materials,rotors,lights,glows,dressing,lit:false};
}
type Model=ReturnType<typeof prepareModel>;

/** Local Blender assets, including clickable laptop keycaps. No network textures or fonts. */
function HardwareModel({model:prepared,onInteractionChange,enabled,spin,shown}:{model:Model;shown:React.RefObject<boolean>;onInteractionChange:(active:boolean)=>void;enabled:boolean;spin:boolean}) {
  const {gl,invalidate} = useThree();
  const {scene,rotors}=prepared;
  useFrame((_,delta)=>{
    if(!shown.current)return;
    const now=performance.now(),rush=prepared.dressing?.rush(now)??0;
    prepared.dressing?.update(now,spin);
    const hue=(i:number)=>THREE.MathUtils.lerp(.48+i*.17+(spin?Math.sin(now*.00063)*.105:0),1.02+i*.03,rush);
    // Driven past 1, the brightest part of each LED clips towards white and its falloff keeps the colour.
    if(spin||!prepared.lit){prepared.glows.forEach(({m,i})=>m.color.setHSL(hue(i),1,.53).multiplyScalar(1.9+rush*.5));prepared.lit=true;}
    if(!spin)return;
    // Pushed, every light drifts up through magenta into a hot orange.
    prepared.lights.forEach((m,i)=>m.emissive.setHSL(hue(i),1,.49+rush*.08*Math.sin(now*.021)));
    rotors.forEach((rotor,i)=>{rotor.rotation.z+=Math.min(delta,.08)*(i%2?-7:9)*(1+rush*2.2);});
  });
  const press = React.useRef<{ object: THREE.Object3D; y: number; key: string; pointer: number; x: number; cy: number; capture: {releasePointerCapture(id:number):void} | null } | null>(null);
  const latestInteraction = React.useRef(onInteractionChange);
  React.useEffect(() => {latestInteraction.current=onInteractionChange;},[onInteractionChange]);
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
    while(hit && !hit.userData.key && hit.userData.control!=="trackpad") hit=hit.parent;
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

type ScreenRect=ReturnType<typeof screenFor> & {offset:THREE.Vector3;
  /** No glass at all: airDesk.ts hangs every window in the room by itself. */
  loose?:boolean};
/** Cosine between the glass normal and the view direction below which the screen counts as edge-on (about 86°). */
const FACING_MIN=.07;

function ScreenSlot({onSlot,onResized,tapRef,screen,reduced,fx,glass}: {onSlot:(slot:HTMLElement,mounted?:boolean)=>void;onResized:()=>void;tapRef:React.RefObject<(()=>void)|undefined>;screen:ScreenRect;reduced:boolean;fx:ScreenFx;glass:string}) {
  const slotRef=React.useRef<HTMLDivElement>(null!),frameRef=React.useRef<HTMLDivElement>(null!);
  // ScreenPin owns the frame's size from here on; this only covers the first paint.
  React.useLayoutEffect(()=>{const frame=frameRef.current;if(!frame.style.width){frame.style.width=`${screen.cssWidth}px`;frame.style.height=`${screen.cssHeight}px`;}onResized();},[]);// eslint-disable-line react-hooks/exhaustive-deps
  React.useLayoutEffect(()=>{const slot=slotRef.current;onSlot(slot);return()=>onSlot(slot,false);},[onSlot]);
  React.useEffect(()=>{
    const slot=slotRef.current;
    const click=(event:MouseEvent)=>{if(tapRef.current&&!isWorn()){event.preventDefault();event.stopPropagation();tapRef.current();}};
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
 *
 * On a curved monitor nothing is pinned as a whole: curvedScreen.ts lays every piece of the desktop
 * on the glass by itself, and the layer is clipped to the outline of the glass.
 */
/** The bounding box of curved glass, in canvas pixels. */
type Outline={l:number;r:number;t:number;b:number};
function ScreenPin({screen,from,transition,pinRef,hitRef,reduced,introDone,invalidateRef,onSettled,outlined}: {outlined:React.RefObject<Outline|null>;screen:ScreenRect;from:ScreenRect;transition:React.RefObject<Transition|null>;pinRef:React.RefObject<HTMLDivElement>;hitRef:React.RefObject<HTMLDivElement>;reduced:boolean;introDone:boolean;invalidateRef:React.RefObject<()=>void>;onSettled:()=>void}) {
  const {camera,gl,size,invalidate}=useThree();
  React.useLayoutEffect(()=>{invalidateRef.current=invalidate;invalidate();},[invalidate,invalidateRef]);
  React.useEffect(()=>{invalidate();},[size,screen,invalidate]);
  const hole=React.useRef<THREE.Mesh>(null!);
  const material=React.useMemo(()=>new THREE.MeshBasicMaterial({color:0x000000,blending:THREE.NoBlending,toneMapped:false,opacity:1}),[]);
  // Rounded like the desktop frame, built at the target panel's size and scaled while easing.
  const geometry=React.useMemo(()=>{
    if(screen.curve){
      const plane=new THREE.PlaneGeometry(screen.width,screen.height,56,1),position=plane.getAttribute("position");
      for(let i=0;i<position.count;i++)position.setZ(i,glassDepth(screen.curve.radius,screen.width/2,position.getX(i)));
      return plane;
    }
    const r=screen.radius*screen.width/screen.cssWidth;
    return new THREE.ShapeGeometry(roundedRect(new THREE.Shape(),screen.width/2,screen.height/2,r) as THREE.Shape,8);
  },[screen]);
  React.useEffect(()=>()=>geometry.dispose(),[geometry]);
  React.useEffect(()=>()=>material.dispose(),[material]);
  const on=React.useRef({since:introDone?-Infinity:Infinity});
  React.useEffect(()=>{on.current.since=introDone?performance.now():Infinity;invalidate();},[introDone,invalidate]);
  const scratch=React.useMemo(()=>({center:new THREE.Vector3(),target:new THREE.Vector3(),corner:new THREE.Vector3(),normal:new THREE.Vector3(),euler:new THREE.Euler(),projection:new THREE.Matrix4(),inverse:new THREE.Matrix4(),last:"",clip:"",outline:"",settled:0,tall:0,covered:false,facing:true}),[]);
  const bend=React.useRef<ReturnType<typeof bendDesktop>|null>(null);
  React.useEffect(()=>()=>{bend.current?.release();bend.current=null;document.documentElement.removeAttribute("data-screen-close");},[]);
  useFrame(()=>{
    const pin=pinRef.current,frame=pin?.firstElementChild as HTMLElement|null;if(!pin||!frame||!hole.current)return;
    const change=transition.current,t=change?transitionAmount(performance.now(),change.start,reduced,change.duration):1,lerp=THREE.MathUtils.lerp;
    const {center,target,corner,normal,euler}=scratch;
    center.set(...from.position).add(from.offset).lerp(target.set(...screen.position).add(screen.offset),t);euler.set(...screen.rotation);
    const curve=screen.curve;
    // The picture bends only once the old screen has gone: before that, its flat glass would cover the hollow middle.
    const bent=curve?THREE.MathUtils.smoothstep(t,.6,1):0,curvature=curve?bent/curve.radius:0,arc=lerp(from.width,screen.arc,t),w=curvature?Math.sin(arc*curvature/2)/curvature:arc/2;
    const h=lerp(from.height,screen.height,t)/2;
    camera.updateMatrixWorld();
    // The desktop is laid out once, at its final size, in the first frame of a switch; from there only the matrix moves.
    const {cssWidth,cssHeight}=screen;
    // The hole sits a hair in front of the panel's own dark glass mesh.
    normal.set(0,0,1).applyEuler(euler);
    hole.current.position.copy(center).addScaledVector(normal,.004);hole.current.rotation.copy(euler);
    hole.current.scale.set(w*2/screen.width,h*2/screen.height,curve?bent:1);
    // Screen power-on: opaque black until the intro has finished, then fade to the desktop.
    const lit=reduced?1:THREE.MathUtils.clamp((performance.now()-on.current.since)/450,0,1);
    if(material.opacity!==1-lit){material.opacity=1-lit;if(lit<1)invalidate();}
    // The camera can orbit all the way round. From behind or edge-on, or with a corner behind
    // the lens, there is no glass to look through: no hole, no desktop underneath, no click-through.
    let facing=corner.copy(camera.position).sub(center).normalize().dot(normal)>FACING_MIN;
    const quad=([[-w,h],[w,h],[w,-h],[-w,-h]] as const).map(([x,y])=>{
      corner.set(x,y,0).applyEuler(euler).add(center);
      if(target.copy(corner).applyMatrix4(camera.matrixWorldInverse).z>-camera.near)facing=false;
      corner.project(camera);
      return [(corner.x+1)/2*size.width,(1-corner.y)/2*size.height] as [number,number];
    });
    if(screen.loose){
      // The page itself is the frame. Only the old screen's last picture still lies where the glass was.
      bend.current?.release();bend.current=null;delete pin.parentElement!.dataset.bent;pin.parentElement!.style.clipPath="";scratch.outline="";outlined.current=null;
      hole.current.visible=false;scratch.last="";scratch.clip="none";pin.style.visibility="";scratch.facing=true;if(hitRef.current)hitRef.current.style.clipPath="none";
      pin.style.transform="";frame.style.width=`${cssWidth}px`;frame.style.height=`${cssHeight}px`;
      if(cssWidth!==scratch.settled){frame.style.setProperty("--ghost-x",String(cssWidth/(scratch.settled||cssWidth)));frame.style.setProperty("--ghost-y",String(cssHeight/(scratch.tall||cssHeight)));scratch.settled=cssWidth;scratch.tall=cssHeight;queueMicrotask(onSettled);}
      const ghost=change&&facing?frame.querySelector<HTMLElement>(".era-ghost"):null;if(ghost){ghost.style.transformOrigin="0 0";ghost.style.transform=quadMatrix3d(cssWidth,cssHeight,quad);}
      return;
    }
    hole.current.visible=facing&&on.current.since!==Infinity;
    if(facing!==scratch.facing){scratch.facing=facing;pin.style.visibility=facing?"":"hidden";pin.dataset.facing=facing?"1":"0";scratch.last="";}
    if(!facing){if(scratch.clip!=="none"&&hitRef.current){scratch.clip="none";hitRef.current.style.clipPath="none";}return;}
    let outline="",box:Outline|null=null;
    const layer=pin.parentElement!;
    if(curve){
      const eye=camera.position;
      const panel:Panel={center:[center.x,center.y,center.z],arc,height:h*2,curvature,cssWidth,cssHeight};
      const view:View={matrix:scratch.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements,inverse:scratch.inverse.copy(scratch.projection).invert().elements,eye:[eye.x,eye.y,eye.z],width:size.width,height:size.height};
      if(!bend.current){bend.current=bendDesktop(frame);layer.dataset.bent="";pin.style.transform="";}
      frame.style.width=`${cssWidth}px`;frame.style.height=`${cssHeight}px`;
      bend.current.draw(panel,view,gl.domElement);
      const edge=glassOutline(panel,view),px=edge.map(p=>p[0]),py=edge.map(p=>p[1]);
      box={l:Math.min(...px),r:Math.max(...px),t:Math.min(...py),b:Math.max(...py)};
      quad.splice(0,4,...edge);
      outline=`polygon(${edge.map(([x,y])=>`${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
    }else if(bend.current){bend.current.release();bend.current=null;delete layer.dataset.bent;scratch.last="";}
    outlined.current=box;
    // Zoomed in this far, the page's own name would lie over the desktop's menu bar.
    const covered=Math.min(...quad.map(p=>p[0]))<300&&Math.min(...quad.map(p=>p[1]))<96&&!isWorn();
    if(covered!==scratch.covered){scratch.covered=covered;document.documentElement.toggleAttribute("data-screen-close",covered);}
    if(outline!==scratch.outline){scratch.outline=outline;layer.style.clipPath=outline;}
    const transform=curve?"":flatPin(cssWidth,cssHeight,quad)??quadMatrix3d(cssWidth,cssHeight,quad),key=`${cssWidth}x${cssHeight}${curve?outline:transform}`;
    const clip=hole.current.visible?`polygon(evenodd,0 0,${size.width}px 0,${size.width}px ${size.height}px,0 ${size.height}px,0 0,${quad.map(([x,y])=>`${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")},${quad[0][0].toFixed(1)}px ${quad[0][1].toFixed(1)}px,0 0)`:"none";
    if(clip!==scratch.clip&&hitRef.current){scratch.clip=clip;hitRef.current.style.clipPath=clip;}
    if(key===scratch.last)return;
    // A WebKit viewport correction is valid only for the quad it was measured on.
    if(pin.parentElement?.style.transform)pin.parentElement.style.transform="";
    scratch.last=key;frame.style.width=`${cssWidth}px`;frame.style.height=`${cssHeight}px`;pin.style.transform=transform;
    if(cssWidth!==scratch.settled){
      if(scratch.settled){frame.style.setProperty("--ghost-x",String(cssWidth/scratch.settled));frame.style.setProperty("--ghost-y",String(cssHeight/scratch.tall));}
      scratch.settled=cssWidth;scratch.tall=cssHeight;queueMicrotask(onSettled);
    }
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
    const pmrem=(gl as WebGLDeskRenderer).reflections(),target=pmrem.fromScene(studio,0,.1,100,{size:128});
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
  // Read, not followed: `screen` changes with the page whenever the worn view depends on it.
  const page=React.useRef(size);React.useLayoutEffect(()=>{page.current=size;},[size]);
  const flight=React.useRef<{from:THREE.Vector3;to:THREE.Vector3;start:number}|null>(null);
  const mounted=React.useRef(false);
  const pivot=React.useMemo(()=>new THREE.Vector3(),[]);
  const next=React.useMemo(()=>new THREE.Vector3(),[]);
  React.useEffect(()=>{
    const controls=controlsRef.current;
    if(!controls||!active)return;
    // Through the glasses the panel is closer, and stays so after a resize or a tidy desk.
    const view=rig==="spatial"&&isWorn()?wornCamera(page.current.width,page.current.height):frontCamera(aspect,rig,coffee);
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
function ScreenAlignmentGuard({overlayRef,screen,transition,outlined}:{outlined:React.RefObject<Outline|null>;overlayRef:React.RefObject<HTMLDivElement>;screen:ScreenRect;transition:React.RefObject<Transition|null>}) {
  const {camera,gl,size,setSize,invalidate}=useThree();
  const retry=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  const checkRef=React.useRef<()=>void>(()=>{});
  const check=React.useCallback(()=>{
    const overlay=overlayRef.current,frame=overlay?.querySelector<HTMLElement>(".model-screen-html");
    if(!overlay||!frame)return;
    if(screen.loose){overlay.style.transform="";return;}
    // Nothing to align while the glass faces away; a stale correction must not linger either.
    if(frame.parentElement?.dataset.facing==="0"){overlay.style.transform="";return;}
    // A correction measured for the previous computer is wrong for the next one:
    // clear it while the screen moves, then measure again once it has settled.
    if(transition.current){overlay.style.transform="";clearTimeout(retry.current);retry.current=setTimeout(()=>requestAnimationFrame(()=>checkRef.current()),120);return;}
    const canvas=gl.domElement.getBoundingClientRect();
    if(canvas.width<2||canvas.height<2)return;
    if(Math.abs(canvas.width-size.width)>1||Math.abs(canvas.height-size.height)>1){setSize(canvas.width,canvas.height,canvas.top,canvas.left);invalidate();return;}
    camera.updateMatrixWorld();
    const [x,y,z]=screen.position,w=screen.width/2,h=screen.height/2,glass=outlined.current,box={l:Infinity,r:-Infinity,t:Infinity,b:-Infinity};
    for(const [dx,dy] of [[-w,-h],[w,-h],[w,h],[-w,h]]){
      const p=new THREE.Vector3(x+dx,y+dy,z).add(screen.offset).project(camera);
      const px=canvas.left+(p.x+1)/2*canvas.width,py=canvas.top+(1-p.y)/2*canvas.height;
      box.l=Math.min(box.l,px);box.r=Math.max(box.r,px);box.t=Math.min(box.t,py);box.b=Math.max(box.b,py);
    }
    if(glass){box.l=canvas.left+glass.l;box.r=canvas.left+glass.r;box.t=canvas.top+glass.t;box.b=canvas.top+glass.b;}
    overlay.style.transform="";
    const actual=(glass&&bentRect(frame))||frame.getBoundingClientRect();
    if(actual.width<2)return;
    const k=(box.r-box.l)/actual.width,dx=box.l-actual.left*k+overlay.getBoundingClientRect().left*(k-1),dy=box.t-actual.top*k+overlay.getBoundingClientRect().top*(k-1);
    const drift=Math.max(Math.abs(box.l-actual.left),Math.abs(box.t-actual.top),Math.abs(box.r-actual.right),Math.abs(box.b-actual.bottom));
    overlay.dataset.alignDrift=drift.toFixed(2);
    if(drift>1.5)overlay.style.transform=`translate(${dx}px,${dy}px) scale(${k})`;
  },[overlayRef,gl,size,setSize,camera,screen,transition,invalidate,outlined]);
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
  const oak=useLoader(THREE.ImageLoader,OAK_URL);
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
  const studio=useThree(state=>state.scene);
  React.useLayoutEffect(()=>{
    // WebGL only: at this low angle the studio's full reflection lays a grey haze over the oak and the mat.
    material.current.envMap=studio.environment;material.current.envMapIntensity=.3;
    addPixelDissolve(material.current,reveal);material.current.needsUpdate=true;
  },[reveal,studio]);
  const colors=React.useMemo(()=>({from:new THREE.Color(DESK_COLORS[(previous??current).id]),to:new THREE.Color(DESK_COLORS[current.id])}),[current,previous]);
  useFrame(()=>{
    const change=transition.current,t=change?transitionAmount(performance.now(),change.start,reduced,change.duration):1;
    material.current.color.copy(colors.from).lerp(colors.to,t);
  });
  return <mesh receiveShadow position={DESK_SLAB.center} geometry={slab}><meshStandardMaterial map={surface} ref={material} color={DESK_COLORS[current.id]} roughness={.7}/></mesh>;
}

/** How far each part has been dragged, in world units. Part 0 carries the live screen. */
type Placement = THREE.Vector3[];
/** The glass and its hit region follow the same translation as the case. Heavy
 * hardware pushes peripherals, but the mouse cannot knock a monitor over. */
function CaseBody({body,desk,physics,interaction,offset,scale,enabled,reset,children}:{
  body:DeskBody;desk:DeskBounds;physics:DeskWorld;interaction:(busy:boolean)=>void;
  offset:THREE.Vector3;scale:number;enabled:boolean;reset:()=>void;children:React.ReactNode
}){
  const drag=useDeskDrag(desk,{width:body.halfX*2,depth:body.halfZ*2,angle:0},physics,interaction,true,true);
  const down=(event:ThreeEvent<PointerEvent>)=>{
    // Through the glasses the stand is out of reach: dragging it would carry the whole view along.
    if(!enabled||isWorn())return;
    // A tap can land on a control inside the case: look through the glass, but not through metal.
    const solid=event.intersections.find(({object})=>object instanceof THREE.Mesh&&!(object.material as THREE.Material).transparent)?.object;
    drag.begin(event,{
      onTap:()=>pressWorkstationControl(solid),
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

const webgl=async(options:unknown)=>(await import("./webglRenderer")).webglRenderer(options as THREE.WebGLRendererParameters);

/** Runs `work` once the page has nothing better to do, and soon enough in any case. */
function whenIdle(work:()=>void,after=700){
  let id=0;
  const timer=setTimeout(()=>{if(typeof requestIdleCallback==="function")id=requestIdleCallback(work,{timeout:1500});else work();},after);
  return()=>{clearTimeout(timer);if(id)cancelIdleCallback(id);};
}
const MUTE=()=>false;
type Warmable={prepare?:(root:THREE.Object3D)=>Promise<void>};

/**
 * One computer with its keyboard, mouse and cup. Once loaded it stays mounted and uploaded, hidden,
 * so a switch only has to change which one is visible.
 */
function ComputerRig({coffee,brewing,placement,reset,loading,profile,current,previous,transition,onReady,interaction,moving,reduced,home}: {coffee:boolean;/** The next switch may show its cup: build it now. */brewing:boolean;placement:Placement;reset:()=>void;loading:boolean;home:number;profile:HardwareProfile;current:string;previous:string|null;transition:React.RefObject<Transition|null>;onReady:(asset:string)=>void;interaction:(active:boolean)=>void;moving:boolean;reduced:boolean}) {
  const root=React.useRef<THREE.Group>(null!);
  const {gl,camera,scene:world,invalidate}=useThree();
  const {scene:cached}=useGLTF(profile.asset);
  const reveal=React.useMemo(()=>({value:0,outgoing:{value:0}}),[]);
  const models=React.useMemo(()=>rigParts(profile.id).map((_,part)=>prepareModel(cached,profile,part,reveal,gl)),[cached,profile,reveal,gl]);
  React.useEffect(()=>()=>models.forEach(model=>{model.materials.forEach(material=>material.dispose());disposeMergedGeometry(model.scene);model.dressing?.dispose();}),[models]);
  const warmPhase=React.useRef<"compile"|"upload"|"ready">("compile");
  const warmTimer=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  React.useEffect(()=>()=>clearTimeout(warmTimer.current),[]);
  const alignment=React.useMemo(()=>rigAlignment(profile),[profile]);
  const bodies=React.useMemo(()=>alignedDeskObstacles(profile),[profile]);
  const physics=React.useMemo<DeskWorld>(()=>new Map([["pedestal",switchObstacle(profile)]]),[profile]);
  /** A cup that has not been earned yet must not stop the mouse. */
  const elsewhere=React.useMemo<DeskWorld>(()=>new Map(),[]);
  const desk=React.useMemo(()=>{
    const {offset,scale}=alignment,[cx,,cz]=DESK_SLAB.center,hx=DESK_SLAB.size[0]/2-.05,hz=DESK_SLAB.size[2]/2-.05;
    return {minX:(cx-hx-offset.x)/scale,maxX:(cx+hx-offset.x)/scale,minZ:(cz-hz-offset.z)/scale,maxZ:(cz+hz-offset.z)/scale};
  },[alignment]);
  const pad=React.useMemo(()=>({minX:profile.bounds[0],maxX:profile.bounds[1],minZ:profile.bounds[2],maxZ:profile.bounds[3]}),[profile]);
  const shown=profile.asset===current||profile.asset===previous;
  const visible=React.useRef(shown);
  React.useLayoutEffect(()=>{visible.current=shown;},[shown]);
  /** `tidy` puts hardware the visitor moved back in its place, `visit` pours a new cup; both happen after the rig has left. */
  const touched=React.useRef(false),[tidy,setTidy]=React.useState(0),[visit,setVisit]=React.useState(0),[cup,setCup]=React.useState(coffee&&shown&&!!Cappuccino);
  const interacting=React.useCallback((busy:boolean)=>{if(busy)touched.current=true;interaction(busy);},[interaction]);
  React.useEffect(()=>{
    if(shown)return;
    // The glasses hang their panel in front of the visitor by moving it: that ends with the visit.
    if(!touched.current)placement.forEach(offset=>offset.set(0,0,0));
    return whenIdle(()=>{
      if(touched.current){touched.current=false;placement.forEach(offset=>offset.set(0,0,0));setTidy(value=>value+1);}
      if(cup)setVisit(value=>value+1);
    });
  },[shown,placement]);// eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(()=>{
    let left=false;
    const pour=()=>void loadCup().then(()=>{if(!left)setCup(true);},()=>{});
    const cancel=coffee&&shown?pour():brewing?whenIdle(pour):undefined;
    return()=>{left=true;cancel?.();};
  },[coffee,shown,brewing]);
  const parts=`${tidy}|${visit}|${cup}|${home}`;
  // Every part dissolves with the case, using its own materials.
  React.useLayoutEffect(()=>{
    root.current.traverse(object=>{if(object instanceof THREE.Mesh){
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials)if(material.customProgramCacheKey()!=="storm-pixel-dissolve-v3"){
        addPixelDissolve(material,reveal);material.needsUpdate=true;
      }
    }});
    gl.shadowMap.needsUpdate=true;
  },[parts,gl,reveal]);
  // A hidden computer must not catch the pointer, nor cost a ray test per triangle on every move.
  React.useLayoutEffect(()=>{
    if(shown)return;
    const muted:[THREE.Object3D,THREE.Object3D["raycast"]|undefined][]=[];
    root.current.traverse(object=>{muted.push([object,Object.hasOwn(object,"raycast")?object.raycast:undefined]);object.raycast=MUTE as never;});
    return()=>{for(const [object,own] of muted)if(own)object.raycast=own;else delete (object as Partial<THREE.Object3D>).raycast;};
  },[shown,parts]);
  /*
   * Compile the whole rig against the studio's lights and environment, then upload it. compile walks hidden
   * objects, so the root can stay invisible; it runs after the layout effect above, so the keys match.
   */
  React.useEffect(()=>{
    let cancelled=false;
    const upload=(gl as unknown as Warmable).prepare;
    if(!upload)root.current.traverse(object=>{if(object instanceof THREE.Mesh)for(const material of [object.material].flat())for(const value of Object.values(material))if(value instanceof THREE.Texture)gl.initTexture(value);});
    void compileScene(gl,root.current,camera,world).then(async()=>{
      if(cancelled)return;
      mark(`compiled:${profile.id}`);
      if(upload)await upload(root.current);
      if(cancelled||warmPhase.current!=="compile")return;
      if(upload){warmPhase.current="ready";gl.shadowMap.needsUpdate=true;onReady(profile.asset);}
      else warmPhase.current="upload";
      invalidate();
    });
    return()=>{cancelled=true;};
  },[gl,camera,world,invalidate,onReady,profile,parts]);
  useFrame(()=>{
    if(warmPhase.current!=="ready"){
      // WebGL uploads through one draw that discards every fragment.
      root.current.visible=warmPhase.current==="upload";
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
    {bodies.map((body,i)=><CaseBody key={home+"-"+i+"-"+tidy} body={body} desk={desk} physics={physics} interaction={interacting}
      scale={alignment.scale} offset={placement[i]} reset={reset}
      enabled={shown&&!loading&&profile.asset===current&&!transition.current}>
      {/* Shadows have no pointer surface of their own. */}
      <ContactShadow body={body} deskY={alignment.deskY} reveal={reveal}/>
      <group position={screen} quaternion={alignment.rotation}>
        <group position={[-screen[0],-screen[1],-screen[2]]}>
          <HardwareModel model={models[i]} shown={visible} onInteractionChange={interacting} enabled={warmPhase.current==="ready"&&profile.asset===current&&!transition.current} spin={moving&&profile.id==="rgb"&&shown}/>
        </group>
      </group>
    </CaseBody>)}
    <React.Fragment key={home+"-"+tidy}>
      {cup&&Cappuccino&&<group visible={coffee}><Cappuccino key={visit} waiting={!coffee||!shown} desk={desk} physics={coffee?physics:elsewhere} interaction={interacting} scale={alignment.scale} rig={profile.id} moving={moving&&shown} reduced={reduced}
        origin={[(CUP_PLACE[profile.id].x-alignment.offset.x)/alignment.scale,alignment.deskY,(CUP_PLACE[profile.id].z-alignment.offset.z)/alignment.scale]}/></group>}
      {profile.keyboard&&<RetroKeyboard position={keyboard} tone={profile.id==="rgb"?"modern":"classic"} size={peripheralSize(profile.id)} cableEnd={profile.id==="rgb"?[1.02,-.62]:undefined} bounds={desk} physics={physics} onInteractionChange={interacting}/>}
      {(profile.id==="classic"||profile.id==="rgb")&&<RetroMouse position={mouse} bounds={desk} pad={pad} tone={profile.id==="classic"?"classic":"modern"} size={peripheralSize(profile.id)} shape={profile.id==="rgb"?"ergo":"box"} physics={physics} onInteractionChange={interacting}/>}
    </React.Fragment>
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
  const [profiles]=React.useState(()=>HARDWARE_PROFILES.map(profile=>profile.id==="classic"&&readStoredSetting("storm-mac-soft-case-v1")==="1"?{...profile,asset:ROUNDED_MAC_ASSET}:profile));
  const [selected,setSelected]=React.useState(()=>initialHardware().id);
  const [current,setCurrent]=React.useState(()=>profiles.find(profile=>profile.id===selected)!);
  const [previous,setPrevious]=React.useState<HardwareProfile|null>(null);
  const [library,setLibrary]=React.useState(()=>[selected]);
  const [prepared,setPrepared]=React.useState<string[]>([]);
  const [failed,setFailed]=React.useState<string[]>([]);
  const [requested]=React.useState(()=>new URLSearchParams(location.search).get("renderer"));
  const compare=new URLSearchParams(location.search).has("perf") && (requested==="webgpu" || requested==="webgl");
  const [rust,setRust]=React.useState(wantsRust);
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
  const [sceneCompiled,setSceneCompiled]=React.useState(false);
  const [lightingVersion,setLightingVersion]=React.useState(0);
  const [contextFailed,setContextFailed]=React.useState(false);
  const recoveryAttempts=React.useRef(0);
  const controlsRef=React.useRef<OrbitControlsImpl|null>(null);
  const screenPinRef=React.useRef<HTMLDivElement>(null!),screenLayerRef=React.useRef<HTMLDivElement>(null!),invalidateRef=React.useRef<()=>void>(()=>{});
  const screenResized=React.useCallback(()=>{invalidateRef.current();window.dispatchEvent(new Event("resize"));},[]);
  const curvedOutline=React.useRef<Outline|null>(null);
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
  // Requests from outside the canvas: the desktop's menus, the terminal, the timeline by the glasses.
  React.useEffect(()=>{
    const order=(id:typeof selected)=>profiles.findIndex(profile=>profile.id===id);
    const request=(event:Event)=>{
      const {id}=(event as CustomEvent<{id:typeof selected}>).detail;
      if(order(id)<0||id===selected)return;
      pendingMode.current=order(id)<order(selected)?"warp":"scan";setNotice("");select(id);
    };
    const brew=()=>setUnlocked(true);
    window.addEventListener(ERA_REQUEST_EVENT,request);window.addEventListener("storm-coffee",brew);
    return()=>{window.removeEventListener(ERA_REQUEST_EVENT,request);window.removeEventListener("storm-coffee",brew);};
  },[profiles,selected,select]);
  const index=profiles.findIndex(profile=>profile.id===selected);
  const available=profiles.filter(profile=>!failed.includes(profile.asset));
  const position=available.findIndex(profile=>profile.id===selected);
  const isLast=position===available.length-1;
  const following=available[position+1];
  // The sword always goes home to the first Mac, however far the visitor has come.
  const oldest=available[0]?.id==="classic"&&selected!=="classic"?available[0]:undefined;
  const busy=trial||selected!==current.id||!!previous||pulling||intro!=="done";
  // Two quick taps on empty desk or background tidy up: camera, computer, keyboard, mouse and cup go home.
  const lastTap=React.useRef({at:-Infinity,x:0,y:0});
  const tidy=(event:MouseEvent)=>{
    if(event.type!=="click"||event.button!==0)return;
    const {at,x,y}=lastTap.current,again=event.timeStamp-at<360&&Math.hypot(event.clientX-x,event.clientY-y)<24;
    lastTap.current=again?{at:-Infinity,x:0,y:0}:{at:event.timeStamp,x:event.clientX,y:event.clientY};
    if(again&&!busy)reset();
  };
  const load=(id:typeof selected)=>setLibrary(value=>value.includes(id)?value:[...value,id]);
  const warm=()=>{if(following)load(following.id);};
  const forward=()=>{
    if(busy)return;
    if(isLast){swordCue.current=cueNow("hum");setNotice("The sword hums.");return;}
    mark(`switch-click:${following.id}`);pendingMode.current="scan";setNotice("");select(following.id);findEgg("button");
  };
  const pull=()=>{
    if(busy)return;
    if(!oldest){swordCue.current=cueNow("rattle");setNotice("The sword will not move.");return;}
    mark(`switch-click:${oldest.id}`);swordCue.current=cueNow("pull");setPulling(true);setNotice("");
    load(oldest.id);
    setTimeout(()=>{pendingMode.current="warp";select(oldest.id);},reduced?0:PULL_RISE_MS);
  };
  const rigFailure=React.useCallback((asset:string)=>{
    setFailed(value=>value.includes(asset)?value:[...value,asset]);
    if(asset===current.asset)setContextFailed(true);
    else setSelected(current.id);
  },[current]);
  const complete=React.useCallback(()=>{
    mark("switch-end");transition.current=null;
    if(swordCue.current?.kind==="pull"){swordCue.current=null;setUnlocked(true);findEgg("sword");}
    setPulling(false);setPrevious(null);setScreenFx(null);
    setIntro(value=>value==="revealing"?"done":value);
  },[]);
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
    setEra(nextProfile.id,mode,reduced?0:duration);
    mark("switch-start");transition.current={from:current.asset,to:nextProfile.asset,start,mode,duration};
    setPrevious(current);setCurrent(nextProfile);setScreenFx({mode,start,duration});
  },[nextProfile,current,prepared,previous,reduced]);
  /*
   * Whatever a press can lead to is loaded, built and uploaded while nothing else happens: first the next
   * computer, then the one the sword returns to, then the rest. Data Saver waits for the visitor to reach for the button.
   */
  const glasses=current.id==="spatial"||previous?.id==="spatial"||selected==="spatial";
  // Their code comes with their model.
  React.useEffect(()=>{if(library.includes("spatial"))void loadGlasses().catch(()=>{});},[library]);
  const ahead=following?.asset;
  React.useEffect(()=>{
    // The network has nothing to do during the intro: the next model can already cross it. Parsing waits.
    if(sceneCompiled&&ahead&&!savesData())void fetch(ahead,{priority:"low"} as RequestInit).then(response=>response.arrayBuffer()).catch(()=>{});
  },[sceneCompiled,ahead]);
  const upcoming=active&&!busy?[following,oldest,...available].find(profile=>profile&&!prepared.includes(profile.asset))?.id:undefined;
  React.useEffect(()=>{
    // One at a time: the next one starts when this one is on the GPU.
    if(!upcoming||savesData())return;
    return whenIdle(()=>setLibrary(value=>value.includes(upcoming)?value:[...value,upcoming]),150);
  },[upcoming]);
  const restoreLighting=React.useCallback(()=>setLightingVersion(value=>value+1),[]);
  const recoverContext=React.useCallback(()=>{
    transition.current=null;swordCue.current=null;setPulling(false);setPrevious(null);setPrepared([]);setScreenFx(null);setIntro("loading");
    if(recoveryAttempts.current++===0){setShadersWarm(false);setCanvasVersion(value=>value+1);}else setContextFailed(true);
  },[]);
  const currentId=current.id;
  const switchRenderer=React.useCallback((next:boolean,failed=false)=>{
    window.dispatchEvent(new Event("storm-hardware-cancel"));
    transition.current=null;swordCue.current=null;setPulling(false);setPrevious(null);
    setSelected(currentId);setPrepared([]);setScreenFx(null);setIntro("loading");
    setSceneCompiled(false);setShadersWarm(false);setTrial(false);
    setRust(next);setFallback(failed);setCanvasVersion(v=>v+1);
    if(!failed){
      const url=new URL(location.href);
      url.searchParams.set("renderer",next?"webgpu":"webgl");
      history.replaceState(history.state,"",url);
    }
  },[currentId]);
  const factory=React.useCallback(({canvas}:{canvas:unknown})=>rustRenderer(canvas as HTMLCanvasElement,reason=>{
    console.warn("Rust renderer unavailable. Switching to WebGL.",reason);
    switchRenderer(false,true);
  }),[switchRenderer]);
  const finishTrial=React.useCallback((result:Result|null)=>{
    if(result)setSamples(records=>({...records,[current.id+backend]:result}));
    setTrial(false);
  },[current.id,backend]);
  React.useEffect(()=>{if(!active)setTrial(false);},[active]);
  const placements=React.useMemo(()=>new Map(profiles.map(p=>[p.id,rigParts(p.id).map(()=>new THREE.Vector3())])),[profiles]);
  React.useLayoutEffect(()=>{
    placements.forEach(parts=>parts.forEach(offset=>offset.set(0,0,0)));
  },[placements,home,canvasVersion]);
  const airPixels=useAirPixels();
  const screenOf=React.useCallback((profile:HardwareProfile)=>({...screenFor(profile),...(profile.id==="spatial"?airPixels:null),offset:placements.get(profile.id)![0]}),[placements,airPixels]);
  const screen=React.useMemo(()=>screenOf(current),[current,screenOf]);
  const fromScreen=React.useMemo(()=>previous?screenOf(previous):screen,[previous,screen,screenOf]);
  if(contextFailed)throw new Error("The 3D desk could not be drawn.");
  return <div ref={stageRef} className={`r3f-wrap ${styles.stage}`} data-intro={intro} data-hardware={current.id} data-renderer={rust?"webgpu":"webgl"} data-prepared-models={prepared.length} data-transition={previous?transition.current?.mode??"dissolve":"idle"}>
    <div ref={screenLayerRef} className={styles.screenLayer}>
      {/* Never keyed by hardware: the desktop's DOM host and all app state survive every change. */}
      <div ref={screenPinRef} className={styles.screenPin}>
        <ScreenSlot screen={screen} glass={current.id} reduced={reduced} fx={screenFx} onSlot={onScreenSlot} onResized={screenResized} tapRef={tapRef}/>
      </div>
    </div>
    <div className={styles.canvas}>
      <Canvas gl={rust?factory:webgl} key={canvasVersion} frameloop={active&&shadersWarm?"demand":"never"} shadows dpr={[1,2]} eventSource={eventSourceRef} camera={{position:INITIAL_CAMERA,fov:CAMERA_FOV}} onPointerMissed={tidy} onCreated={state=>{mark("canvas-created");if(location.search.includes("perf"))Object.assign(window,{__stormThree:state});state.gl.shadowMap.autoUpdate=false;state.gl.shadowMap.needsUpdate=true;}}>
        <StudioLighting key={lightingVersion} rust={rust}/>
        {!rust&&<ContextRecovery onRestore={restoreLighting} onRecover={recoverContext} active={active}/>}
        {profiles.filter(profile=>library.includes(profile.id)).map(profile=><RigBoundary key={profile.asset} asset={profile.asset} onFailure={rigFailure}><React.Suspense fallback={null}>
          <ComputerRig coffee={coffee||(revealingCoffee&&profile.id===current.id)} brewing={!busy&&(coffee?profile===following||profile===oldest:profile===oldest)} reset={reset} placement={placements.get(profile.id)!} loading={intro==="loading"} home={home} profile={profile} current={current.asset} previous={previous?.asset??null} transition={transition} onReady={ready} interaction={interaction} moving={moving} reduced={reduced}/>
        </React.Suspense></RigBoundary>)}
        <FirstFrameGate onWarm={warmed}/>
        <SceneCompileGate ready={prepared.includes(current.asset)} onCompiled={()=>setSceneCompiled(true)}/>
        <FxDriver transition={transition} reduced={reduced} intro={introReveal} introDone={intro==="done"} onFirstFrame={onFirstFrame}/>
        <SwordPedestal portalRef={screenOverlayRef} index={index} canPull={!!oldest} busy={busy} onForward={forward} onPull={pull} onWarm={warm}
          deskY={DESK_Y} oldDeskY={DESK_Y} scale={1} oldScale={1} transition={transition} cue={swordCue} reduced={reduced} reveal={introReveal}/>
        <TimeWarpFX transition={transition} cue={swordCue} reduced={reduced} deskY={DESK_Y} oldDeskY={DESK_Y} forming={intro==="loading"}/>
        <SharedDesk current={current} previous={previous} transition={transition} reduced={reduced} reveal={introReveal}/>
        <WorkstationScene active={current.id==="rgb"} leaving={previous?.id==="rgb"} transition={transition} reduced={reduced} moving={moving}/>
        {glasses&&<React.Suspense fallback={null}><SpatialScene active={current.id==="spatial"} leaving={previous?.id==="spatial"} transition={transition} reduced={reduced} home={home} screen={current.id==="spatial"?screen:fromScreen}/></React.Suspense>}
        <ScreenPin screen={screen} from={fromScreen} transition={transition} pinRef={screenPinRef} hitRef={eventSourceRef} reduced={reduced} introDone={intro==="done"} invalidateRef={invalidateRef} onSettled={screenResized} outlined={curvedOutline}/>
        <OrbitControls makeDefault ref={controlsRef} enabled={active&&!trial} enableDamping dampingFactor={.1} rotateSpeed={.65} enablePan={false} enableZoom={false} minDistance={3} maxDistance={24} minPolarAngle={Math.PI/4} maxPolarAngle={Math.PI/2.02}/>
        <ZoomGestures controlsRef={controlsRef} stageRef={stageRef} screenRef={screenLayerRef} active={active&&!trial}/>
        {!busy&&!compare&&<AdaptiveResolution/>}
        {trial&&<React.Suspense fallback={null}><RendererTrial rig={current.id} offset={screen.offset} coffee={coffee} finish={finishTrial}/></React.Suspense>}
        <SceneFraming rig={current.id} coffee={coffee||revealingCoffee} screen={screen} from={fromScreen} transition={transition} controlsRef={controlsRef} active={active} home={home} reduced={reduced}/>
        <ScreenAlignmentGuard outlined={curvedOutline} overlayRef={screenLayerRef} screen={screen} transition={transition}/>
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
    {glasses&&<React.Suspense fallback={null}><GlassesView active={active} shown={current.id==="spatial"&&!previous&&intro==="done"}/></React.Suspense>}
    <span className={styles.status} role="status">{intro==="loading"?"Loading the 3D desk…":selected!==current.id?"Preparing computer…":notice||`${current.label}.`}</span>
  </div>;
}
