import * as React from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useDeskDrag, type DeskBounds } from "./RetroHardware";
import type { DeskWorld } from "./deskPhysics";
import { advanceCoffee, CUP_BOTTOM, disturbCoffee, freshCoffee, stirCoffee, RADIUS, RIM, type Coffee } from "./coffee";
import { useSurfaceGesture } from "./useSurfaceGesture";
import { makeSpill } from "./coffeeSpill";
import { rustLogoPath } from "./rustLogo";

function corkTexture(){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
  const c=canvas.getContext("2d")!;
  c.fillStyle="#795134";c.fillRect(0,0,256,256);
  let seed=761;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<16384;i++){
    c.fillStyle=noise()<.47?"#34190681":"#d7a9786a";
    c.beginPath();c.ellipse(noise()*256,noise()*256,.4+noise()*2,.3+noise(),noise()*Math.PI,0,2*Math.PI);c.fill();
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return map;
}

function crema(){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const c=canvas.getContext("2d")!;
  c.translate(256,256);
  const g=c.createRadialGradient(-18,12,40,0,0,256);
  g.addColorStop(0,"#fff1d4");g.addColorStop(.73,"#f7dfb9");g.addColorStop(.84,"#e5ad70");
  g.addColorStop(.95,"#ab602b");g.addColorStop(1,"#724125");
  c.fillStyle=g;c.fillRect(-256,-256,512,512);
  // Centre the original SVG viewBox and dust the foam through a cocoa stencil.
  c.save();c.scale(14.4,14.4);
  c.translate(41.583546-27.781801/2,-3.0484439-27.781572/2);
  c.fillStyle="#602a14";c.fill(new Path2D(rustLogoPath),"evenodd");c.restore();
  let seed=419;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<4800;i++){
    const a=noise()*Math.PI*2,r=i<2900?252*Math.sqrt(noise()):211+noise()*40;
    const x=Math.cos(a)*r,y=Math.sin(a)*r,size=.5+noise()**4*(r>190?5:2);
    c.fillStyle=r>190?"#7b401b64":"#ab69312b";c.beginPath();c.arc(x,y,size,0,Math.PI*2);c.fill();
    c.fillStyle="#fff8dd9a";c.beginPath();c.arc(x-size*.28,y-size*.3,size*.49,0,Math.PI*2);c.fill();
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;return texture;
}
const wall=[[0,0],[.188,0],[.21,.008],[.234,.028],[.248,.078],[.257,.412],[.254,.426],[.246,.43],[.238,.425],[.234,.41],[.228,.1],[.21,.068],[0,.062]].map(([r,y])=>new THREE.Vector2(r,y));
const handle=new THREE.CatmullRomCurve3([[.235,.335],[.368,.334],[.405,.22],[.36,.125],[.227,.111]].map(([x,y])=>new THREE.Vector3(x,y,0)));

// A radial grid keeps the milk in contact with the inner wall as its slope changes.
function milkSurface(){
  const geometry=new THREE.RingGeometry(0,RADIUS,112,40);
  geometry.rotateX(-Math.PI/2);
  // Cover every fill level when raycasting, even after the mug drains.
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,(RIM+CUP_BOTTOM)*.5,0),.31);
  return geometry;
}
function ripple(surface:THREE.BufferGeometry,c:Coffee){
  const p=surface.getAttribute("position"),uv=surface.getAttribute("uv");
  const f=c.foam,offset=Math.min(1,.29/(Math.hypot(f.x,f.z)||1));
  const sx=c.x+Math.tan(c.tilt),sz=c.z;
  const amplitude=Math.min(.017,.025*Math.hypot(c.x,c.z)+.002*Math.hypot(c.vx,c.vz));
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),r=Math.hypot(x,z)/RADIUS;
    const wave=amplitude*Math.sin(r*9-c.time*18+z*7);
    // Transport the stencil in UV space. Pin the outer crema ring to the cup.
    const weight=1-r*r;
    const u=x/RADIUS-f.x*offset*weight,v=z/RADIUS-f.z*offset*weight;
    // Faster rotation in the middle pulls cocoa into long curved streaks.
    // Keep a memory of the mixing even after the liquid settles.
    const swirl=f.mixed*(10*weight*weight+.53*weight*Math.sin(11*r+4*v));
    const angle=swirl+f.angle*(1-r**8)+wave*2;
    const sin=Math.sin(angle),cos=Math.cos(angle);
    uv.setXY(i,.5+.5*(cos*u+sin*v),.5-.5*(cos*v-sin*u));
    const cap=.009*(1-r*r)+.007*r**10;
    p.setY(i,THREE.MathUtils.clamp(c.level+sx*x+sz*z+wave+cap,CUP_BOTTOM-.004,RIM-.001));
  }
  uv.needsUpdate=true;p.needsUpdate=true;surface.computeVertexNormals();
}

export function Cappuccino({desk,physics,interaction,origin,scale}:{
  desk:DeskBounds;physics:DeskWorld;interaction:(active:boolean)=>void;origin:[number,number,number];scale:number
}){
  const {groupRef,begin,hover,leave}=useDeskDrag(desk,{width:.62/scale,depth:.54/scale,angle:0},physics,interaction);
  const {invalidate,gl,camera,viewport}=useThree();
  const gesture=useSurfaceGesture(interaction);
  const cup=React.useRef<THREE.Group>(null!),drops=React.useRef<THREE.InstancedMesh>(null!),pool=React.useRef<THREE.Mesh>(null!);
  const cork=React.useMemo(()=>corkTexture(),[]);
  const art=React.useMemo(()=>crema(),[]),foam=React.useMemo(()=>milkSurface(),[]),spill=React.useMemo(()=>makeSpill(),[]);
  React.useEffect(()=>()=>{art.dispose();foam.dispose();spill.map.dispose();cork.dispose();},[art,foam,spill,cork]);
  const sim=React.useRef(freshCoffee()),last=React.useRef({x:origin[0],z:origin[2],vx:0,vz:0,awake:true,paint:-1});
  const probe=React.useMemo(()=>new THREE.Object3D(),[]);
  useFrame((_,delta)=>{
    if(!groupRef.current)return;
    const p=groupRef.current.position,prev=last.current,c=sim.current;
    const dt=Math.max(.008,Math.min(.05,delta));
    const vx=THREE.MathUtils.clamp((p.x-prev.x)*scale/dt,-5,5),vz=THREE.MathUtils.clamp((p.z-prev.z)*scale/dt,-5,5);
    const displaced=disturbCoffee(c,physics,scale);
    if(!prev.awake&&!displaced&&!vx&&!vz&&!c.pour){
      spill.reflect(pool.current,camera);return;
    }
    c.vx+=.87*(prev.vx-vx);c.vz+=.87*(prev.vz-vz);
    Object.assign(prev,{x:p.x,z:p.z,vx,vz});
    const active=advanceCoffee(c,dt,p.x*scale,p.z*scale,vx,vz);
    const distance=Math.hypot(p.x-origin[0],p.z-origin[2])*scale;
    cup.current.rotation.z=-c.tilt;
    cup.current.position.y=.19*Math.abs(Math.sin(c.tilt))+.032*(1-THREE.MathUtils.smoothstep(distance,.28,.55));
    ripple(foam,c);
    let n=0;
    for(const d of c.drops){
      if(d.y<=0)continue;
      probe.position.set(d.x,d.y,d.z);
      probe.scale.set(d.r*.79,d.r*(1.18+Math.abs(d.vy)*.5),d.r*.8);
      probe.quaternion.setFromUnitVectors(up,direction.set(d.vx,d.vy,d.vz).normalize());
      probe.updateMatrix();drops.current.setMatrixAt(n++,probe.matrix);
    }
    drops.current.count=n;drops.current.instanceMatrix.needsUpdate=true;
    if(c.dirty&&(!active||c.time-prev.paint>=1/30)){
      spill.paint(c.drops,desk,scale,pool.current);prev.paint=c.time;c.dirty=false;
    }
    spill.reflect(pool.current,camera);
    prev.awake=active||!!vx||!!vz;
    if(prev.awake){gl.shadowMap.needsUpdate=true;invalidate();}
  });
  const pour=()=>{
    const c=sim.current;
    if(c.level>CUP_BOTTOM&&!c.pour){
      c.direction=(groupRef.current?.position.x??0)>(desk.minX+desk.maxX)/2?-1:1;
      c.pour=1.1;invalidate();
    }
  };
  return <>
    <group position={origin} scale={1/scale}>
      <mesh position={[0,.016,0]} receiveShadow><cylinderGeometry args={[.368,.36,.032,64]}/><meshStandardMaterial map={cork} roughness={.94}/></mesh>
      <mesh position={[0,.031,0]} rotation={[Math.PI/2,0,0]}><torusGeometry args={[.346,.007,6,64]}/><meshStandardMaterial color="#573a27" roughness={.84}/></mesh>
    </group>
    <group name="cappuccino" ref={groupRef} position={origin} onPointerOver={hover} onPointerOut={leave}
      onPointerDown={e=>begin(e,{onTap:pour})}>
      <group scale={1/scale}>
        <group ref={cup}>
          <mesh castShadow receiveShadow><latheGeometry args={[wall,64]}/><meshStandardMaterial color="#581627" roughness={.235}/></mesh>
          <mesh castShadow><tubeGeometry args={[handle,32,.035,12,false]}/><meshStandardMaterial color="#581627" roughness={.235}/></mesh>
          <mesh geometry={foam} name="milk-foam" onPointerDown={event=>{
            const radius=Math.max(28,viewport.getCurrentViewport(camera,event.point).factor*RADIUS);
            const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
            right.y=0;right.normalize();
            gesture(event,(dx,dy)=>{
              stirCoffee(sim.current,(dx*right.x-dy*right.z)/radius,(dx*right.z+dy*right.x)/radius);
              last.current.awake=true;invalidate();
            },()=>{
              stirCoffee(sim.current,.6,.14);
              last.current.awake=true;invalidate();
            });
          }}><meshStandardMaterial map={art} roughness={.57} side={THREE.DoubleSide}/></mesh>
        </group>
      </group>
    </group>
    <group position={[0,origin[1],0]} scale={1/scale}>
      <instancedMesh ref={drops} name="spilled-coffee" args={[undefined,undefined,420]} frustumCulled={false} raycast={()=>{}}>
        <sphereGeometry args={[1,10,6]}/><meshStandardMaterial color="#764020" roughness={.17}/>
      </instancedMesh>
      <mesh ref={pool} name="coffee-puddle" visible={false} rotation={[-Math.PI/2,0,0]} raycast={()=>{}} renderOrder={2}>
        <planeGeometry args={[1,1,128,128]}/><meshStandardMaterial map={spill.map} roughness={.23} transparent depthWrite={false}/>
      </mesh>
    </group>
  </>;
}
const up=new THREE.Vector3(0,1,0),direction=new THREE.Vector3();
