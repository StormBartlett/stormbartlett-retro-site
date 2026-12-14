import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { HardwareId } from "./hardwareProfiles";
import { frontCamera } from "./deskView";

export type Result = { fps:number; p95:number; width:number; height:number; frames:number };

/** Time an identical four-second orbit after a half-second warmup on each backend. */
export function RendererTrial({ finish, rig, offset, coffee }: {rig:HardwareId; offset:THREE.Vector3; coffee:boolean; finish:(result:Result | null)=>void}) {
  const {camera,size,invalidate,gl}=useThree();
  const timing=useRef<{start:number;previous:number;durations:number[]}|null>(null);
  useEffect(()=>{
    const stop=()=>finish(null);
    const initialPosition=camera.position.clone(),initialQuaternion=camera.quaternion.clone();
    window.addEventListener("resize",stop);
    document.addEventListener("visibilitychange",stop);
    invalidate();
    return ()=>{
      window.removeEventListener("resize",stop);
      document.removeEventListener("visibilitychange",stop);
      camera.position.copy(initialPosition);
      camera.quaternion.copy(initialQuaternion);
      invalidate();
    };
  },[camera,finish,invalidate]);

  useFrame(()=>{
    const now=performance.now();
    const trial=timing.current??={start:now,previous:now,durations:[]};
    const elapsed=now-trial.start;
    if(trial.previous-trial.start>=500) trial.durations.push(now-trial.previous);
    trial.previous=now;
    if(elapsed>=4500 && trial.durations.length) {
      const ordered=trial.durations.sort((a,b)=>a-b);
      const ms=ordered.reduce((sum,n)=>sum+n,0);
      finish({fps:1000*ordered.length/ms,p95:ordered[Math.ceil(ordered.length*.95)-1],
        width:gl.domElement.width,height:gl.domElement.height,frames:ordered.length});
      return;
    }
    const {position,target}=frontCamera(size.width/size.height,rig,coffee);
    const pivot=new THREE.Vector3(...target).add(offset);
    const angle=Math.sin(Math.max(0,elapsed-500)*Math.PI/2000)*.68;
    camera.position.set(...position).add(offset).sub(pivot).applyAxisAngle(new THREE.Vector3(0,1,0),angle).add(pivot);
    camera.lookAt(pivot);
    invalidate();
  },-.25);
  return null;
}
