import * as React from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useDeskDrag, type DeskBounds } from "./RetroHardware";
import type { DeskWorld } from "./deskPhysics";
import { advanceCoffee, freshCoffee } from "./coffee";

function crema(){
  const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
  const c=canvas.getContext("2d")!;
  c.translate(256,256);
  const g=c.createRadialGradient(0,0,80,0,0,255);
  g.addColorStop(0,"#bc7235");g.addColorStop(.75,"#d88b48");g.addColorStop(.94,"#ffcf82");g.addColorStop(1,"#704328");
  c.fillStyle=g;c.fillRect(-256,-256,512,512);
  c.fillStyle="#fff4cf";
  for(let i=0;i<11;i++)for(const sign of [-1,1]){
    const y=132-i*24,w=165-i*10;
    c.save();c.scale(sign,1);c.beginPath();c.moveTo(0,y+28);
    c.bezierCurveTo(w*.65,y+33,w*1.28,y-43,w,y-108);
    c.bezierCurveTo(w*.93,y-43,w*.39,y-4,0,y+7);c.fill();c.restore();
  }
  c.beginPath();c.moveTo(0,196);c.quadraticCurveTo(-24,26,0,-150);c.quadraticCurveTo(24,26,0,196);c.fill();
  for(const x of [-21,21]){c.beginPath();c.arc(x,-148,30,0,Math.PI*2);c.fill();}
  for(let i=0;i<520;i++){
    const a=i*2.39996,r=213+35*Math.sin(i*i);
    c.fillStyle=i%2?"#ffefbe88":"#70421c66";c.beginPath();c.arc(Math.cos(a)*r,Math.sin(a)*r,.6+i%4*.56,0,Math.PI*2);c.fill();
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;return texture;
}
const wall=[[0,0],[.16,0],[.19,.014],[.198,.046],[.235,.093],[.265,.22],[.275,.411],[.27,.427],[.258,.433],[.245,.42],[.238,.20],[.19,.075],[0,.07]].map(([r,y])=>new THREE.Vector2(r,y));
const handle=new THREE.CatmullRomCurve3([[.235,.338],[.388,.334],[.41,.22],[.35,.132],[.225,.116]].map(p=>new THREE.Vector3(p[0],p[1],0)));

export function Cappuccino({desk,physics,interaction,origin,scale}:{
  desk:DeskBounds;physics:DeskWorld;interaction:(active:boolean)=>void;origin:[number,number,number];scale:number
}){
  const {groupRef,begin,hover,leave}=useDeskDrag(desk,{width:.62/scale,depth:.54/scale,angle:0},physics,interaction);
  const {invalidate,gl}=useThree();
  const cup=React.useRef<THREE.Group>(null!),foam=React.useRef<THREE.Mesh>(null!),drops=React.useRef<THREE.InstancedMesh>(null!);
  const art=React.useMemo(()=>crema(),[]);
  React.useEffect(()=>()=>art.dispose(),[art]);
  const sim=React.useRef(freshCoffee()),last=React.useRef({x:origin[0],z:origin[2],vx:0,vz:0});
  const shade=React.useMemo(()=>new THREE.Color(),[]);
  const probe=React.useMemo(()=>new THREE.Object3D(),[]);
  useFrame((_,delta)=>{
    if(!groupRef.current)return;
    const p=groupRef.current.position,prev=last.current,c=sim.current;
    const dt=Math.max(.008,Math.min(.05,delta));
    const vx=THREE.MathUtils.clamp((p.x-prev.x)*scale/dt,-5,5),vz=THREE.MathUtils.clamp((p.z-prev.z)*scale/dt,-5,5);
    c.vx+=.87*(prev.vx-vx);c.vz+=.87*(prev.vz-vz);
    Object.assign(prev,{x:p.x,z:p.z,vx,vz});
    const active=advanceCoffee(c,dt,p.x*scale,p.z*scale,vx,vz);
    cup.current.rotation.z=-c.tilt;
    cup.current.position.y=.165*Math.sin(c.tilt);
    foam.current.position.y=c.level;
    foam.current.rotation.set(-Math.PI/2,0,0);
    foam.current.rotateOnWorldAxis(probe.position.set(0,0,1),THREE.MathUtils.clamp(c.x+c.tilt,-.6,.7));
    foam.current.rotateOnWorldAxis(probe.position.set(1,0,0),-THREE.MathUtils.clamp(c.z,-.6,.6));
    let n=0;
    for(const d of c.drops){
      if(d.x<desk.minX*scale||d.x>desk.maxX*scale||d.z<desk.minZ*scale||d.z>desk.maxZ*scale)continue;
      const spread=1+(d.r<.019?1.25:3.1)*(1-Math.exp(-6*d.age));
      probe.position.set(d.x,d.y+.006,d.z);
      probe.scale.set(d.r*spread,d.y>0?d.r*1.6:.004+d.r*.14,d.r*spread*.9);
      probe.updateMatrix();
      const brightness=d.r<.019?1.8:.75+9*d.r;
      drops.current.setColorAt(n,shade.setRGB(brightness,brightness,brightness));
      drops.current.setMatrixAt(n++,probe.matrix);
    }
    if(drops.current.instanceColor)drops.current.instanceColor.needsUpdate=true;
    drops.current.count=n;drops.current.instanceMatrix.needsUpdate=true;
    if(active||vx||vz){gl.shadowMap.needsUpdate=true;invalidate();}
  });
  return <>
    <group name="cappuccino" ref={groupRef} position={origin} onPointerOver={hover} onPointerOut={leave}
      onPointerDown={e=>begin(e,{onTap:()=>{const c=sim.current;if(c.level>.205){c.pour=1.1;invalidate();}}})}>
      <group scale={1/scale}>
        <group ref={cup}>
          <mesh castShadow receiveShadow><latheGeometry args={[wall,56]}/><meshStandardMaterial color="#24262c" roughness={.24}/></mesh>
          <mesh castShadow><tubeGeometry args={[handle,30,.038,10,false]}/><meshStandardMaterial color="#202127" roughness={.22}/></mesh>
          {[.065,.36,.408].map((y,i)=><mesh key={y} position={[0,y,0]} rotation={[Math.PI/2,0,0]}>
            <torusGeometry args={[i===0?.214:i===1?.274:.276,i===1?.006:.009,6,48]}/>
            <meshStandardMaterial color="#aa8e61" metalness={.63} roughness={.27}/></mesh>)}
          <mesh position={[0,.222,.262]} rotation={[.13,0,.15]}><circleGeometry args={[.084,24]}/><meshStandardMaterial color="#c2ac7e"/></mesh>
          <mesh position={[.026,.243,.269]} rotation={[.13,0,0]}><circleGeometry args={[.068,24]}/><meshStandardMaterial color="#22242a"/></mesh>
          <mesh ref={foam} rotation={[-Math.PI/2,0,0]} position={[0,.391,0]}><circleGeometry args={[.249,64]}/><meshStandardMaterial map={art} roughness={.33}/></mesh>
        </group>
      </group>
    </group>
    <instancedMesh ref={drops} name="spilled-coffee" args={[undefined,undefined,160]} frustumCulled={false}
      raycast={()=>{}} position={[0,origin[1],0]} scale={1/scale}>
      <sphereGeometry args={[1,10,6]}/><meshStandardMaterial color="#673012" roughness={.13} metalness={.12}/>
    </instancedMesh>
  </>;
}
