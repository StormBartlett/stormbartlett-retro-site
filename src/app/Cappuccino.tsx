import * as React from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useDeskDrag, type DeskBounds } from "./RetroHardware";
import type { DeskWorld } from "./deskPhysics";
import type { HardwareId } from "./hardwareProfiles";
import { advanceCoffee, coolCoffee, CUP_BOTTOM, disturbCoffee, dryCoffee, FULL, freshCoffee, isEmpty, pourOffset, RADIUS, REFILL, refillCoffee, RIM, STORM, stirCoffee, turnSpoon, type Coffee } from "./coffee";
import { artFor, LATTE_ARTS, makeFoam } from "./coffeeFoam";
import { COLUMN, columnGeometry, contactTexture, CUP_FOR, CUPS, cupFinish, cupGeometry, cupWalls, lidGeometry, makeGlass, mokaPot, restSpoon, saucerFinish, saucerGeometry, saucerTop, SPOUT, spoonGeometry, type CupKind } from "./coffeeCups";
import { filmGeometry, makeFilm } from "./coffeeFilm";
import { makeSteam } from "./coffeeSteam";
import { makeSpill } from "./coffeeSpill";
import { useSurfaceGesture } from "./useSurfaceGesture";
import { findEgg } from "./eggs";
import { deskStatus } from "./deskStatus";

const smooth=(t:number)=>THREE.MathUtils.smoothstep(t,0,1);
const NO_RAYCAST=()=>null;
/** Steam drifts slowly enough at this rate, and only while the coffee is hot and in view. */
const STEAM_MS=1000/20;
/** Where the takeaway cup's lid lies, and how the spoon lies next to a cup. */
const LID={x:.16,z:.49};
const LYING={spoon:[-.3,.195,.42],stick:[-.09,.44,.16],table:[-.4,.3,.3]} as const;
/** Puddles dry in steps a second apart. */
const DRY_MS=1000;

// A radial grid keeps the milk in contact with the inner wall as its slope changes.
function milkSurface(){
  const geometry=new THREE.RingGeometry(0,1,80,22);
  geometry.rotateX(-Math.PI/2);
  const disc=new Float32Array(geometry.getAttribute("position").count*2);
  for(let i=0;i<disc.length/2;i++){disc[i*2]=geometry.getAttribute("position").getX(i);disc[i*2+1]=geometry.getAttribute("position").getZ(i);}
  // Cover every fill level when raycasting, even after the mug drains.
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,(RIM+CUP_BOTTOM)*.5,0),.31);
  return {geometry,disc};
}
/** Inner radius by height, sampled once: the surface asks for it thousands of times a frame. */
function innerWall(kind:CupKind){
  const steps=96,{inside}=cupWalls(kind),table=Float32Array.from({length:steps+1},(_,i)=>inside(CUP_BOTTOM+(RIM-CUP_BOTTOM)*i/steps)-.0012);
  return (y:number)=>table[Math.max(0,Math.min(steps,Math.round((y-CUP_BOTTOM)/(RIM-CUP_BOTTOM)*steps)))];
}
type Wall=ReturnType<typeof innerWall>;

function ripple({geometry,disc}:ReturnType<typeof milkSurface>,c:Coffee,wall:Wall){
  const p=geometry.getAttribute("position"),uv=geometry.getAttribute("uv");
  const f=c.foam,offset=Math.min(1,.29/(Math.hypot(f.x,f.z)||1))*.6,{width,height}=c.shape;
  const sx=c.x+Math.tan(c.tilt)*width/height,sz=c.z;
  const amplitude=Math.min(.017,.025*Math.hypot(c.x,c.z)+.002*Math.hypot(c.vx,c.vz));
  // The last of it draws in to a puddle in the middle of the floor.
  const dregs=.3+.7*THREE.MathUtils.smoothstep(c.level,CUP_BOTTOM-.004,CUP_BOTTOM+.035);
  for(let i=0;i<p.count;i++){
    const x=disc[i*2],z=disc[i*2+1],r=Math.hypot(x,z);
    const wave=amplitude*Math.sin(r*9-c.time*18+z*1.65);
    // The milk slides and turns as a raft. Pin its outer ring to the cup.
    const weight=1-r*r,u=x-f.x*offset*weight,v=z-f.z*offset*weight;
    const angle=f.angle*(1-r**8)+wave*2,sin=Math.sin(angle),cos=Math.cos(angle);
    uv.setXY(i,.5+.5*(cos*u+sin*v),.5+.5*(cos*v-sin*u));
    const cap=.007*(1-r*r)+.008*r**14;
    const y=Math.min(RIM-.001,c.level+(sx*x+sz*z)*RADIUS*dregs+wave+cap);
    const reach=wall(y)*dregs;
    // Where a tipped cup has run dry the surface goes under the floor.
    p.setXYZ(i,x*reach,y<CUP_BOTTOM-.002?CUP_BOTTOM-.02:y,z*reach);
  }
  uv.needsUpdate=true;p.needsUpdate=true;geometry.computeVertexNormals();
}

const LAYERS=(["#d8b68c","#d2ab7d","#b98654","#7c4520","#4a210e","#5a2c14","#ecd3aa","#f1dfc0"]).map(hex=>new THREE.Color(hex)),BLEND=new THREE.Color("#a26d41"),layer=new THREE.Color();
/** The drink behind clear glass: milk under espresso under foam, until it is stirred together. */
function fillColumn(geometry:THREE.BufferGeometry,c:Coffee,wall:Wall,mixed:number){
  const {rows,sides}=COLUMN,p=geometry.getAttribute("position"),n=geometry.getAttribute("normal"),color=geometry.getAttribute("color");
  const sx=c.x+Math.tan(c.tilt)*c.shape.width/c.shape.height,floor=CUP_BOTTOM-.001;
  for(let j=0;j<=sides;j++){
    const a=j/sides*Math.PI*2,x=Math.cos(a),z=Math.sin(a);
    const top=THREE.MathUtils.clamp(c.level+(sx*x+c.z*z)*RADIUS+.007,floor,RIM-.002),depth=top-floor;
    for(let i=0;i<=rows;i++){
      const t=i/rows,y=floor+depth*t,r=wall(y)-.0006,k=i*(sides+1)+j;
      p.setXYZ(k,x*r,y,z*r);n.setXYZ(k,x,.12,z);
      // The foam keeps its thickness as the coffee under it goes.
      const at=Math.min(1,t<.999?1-(1-t)*depth/(FULL-floor)*Math.min(1,.55+.45*(FULL-floor)/Math.max(.05,depth)):1),s=at*(LAYERS.length-1),q=Math.min(LAYERS.length-2,s|0);
      layer.copy(LAYERS[q]).lerp(LAYERS[q+1],s-q);
      if(q<5)layer.lerp(BLEND,mixed);
      color.setXYZ(k,layer.r,layer.g,layer.b);
    }
  }
  p.needsUpdate=n.needsUpdate=color.needsUpdate=true;
}

/** Everything a cup is made of, built when it is first poured and freed with it. */
function lay(kind:CupKind){
  const surface=milkSurface(),foam=makeFoam(),film=makeFilm(),steam=makeSteam(),spill=makeSpill(),pot=mokaPot();
  const paper=kind==="paper",glass=kind==="glass"?makeGlass(kind):null,spoon=spoonGeometry(paper);
  const parts={
    cup:glass?null:cupGeometry(kind),finish:cupFinish(kind),spoon,film:filmGeometry(kind),lid:paper?lidGeometry():null,
    saucer:paper||glass?null:saucerGeometry(),saucerFinish:saucerFinish(kind),column:glass?columnGeometry():null,shade:contactTexture(),
  };
  const [x,z,yaw]=LYING[paper?"stick":glass?"table":"spoon"];
  const rest=restSpoon(spoon,x,z,yaw,(px,pz)=>{
    if(glass)return 0;
    if(!paper)return saucerTop(Math.hypot(px,pz));
    const r=Math.hypot(px-LID.x,pz-LID.z);return r>.262?0:r>.226?.056:.03;
  });
  film.reset();
  return {...parts,glass,rest,surface,foam,filmPaint:film,steam,spill,pot,wall:innerWall(kind),dispose(){
    for(const part of Object.values(parts))part?.dispose();
    glass?.dispose();surface.geometry.dispose();foam.map.dispose();film.map.dispose();steam.dispose();spill.map.dispose();pot.metal.dispose();pot.dark.dispose();
  }};
}

/** Slops gather in the saucer's well and spread as they deepen. */
const slops=(pooled:number)=>{const radius=.2+.09*pooled;return {radius,y:saucerTop(radius)-.0004};};

export function Cappuccino({desk,physics,interaction,origin,scale:deskScale,rig,moving,reduced,waiting=false}:{
  desk:DeskBounds;physics:DeskWorld;interaction:(active:boolean)=>void;origin:[number,number,number];scale:number;
  /** Each generation drinks from its own cup. */
  rig:HardwareId;
  /** False while the scene is hidden or motion is reduced: no steam. */
  moving:boolean;reduced:boolean;
  /** Built and painted once, but asleep: mounted ahead of its reveal, which is no time to be building it. */
  waiting?:boolean;
}){
  const kind=CUP_FOR[rig],design=CUPS[kind],wooden=kind==="paper";
  // Everything below is in cup units, the spill and its puddle too.
  const scale=deskScale/design.size;
  const {groupRef,begin,hover,leave}=useDeskDrag(desk,{width:design.footprint.width/scale,depth:design.footprint.depth/scale,angle:0},physics,interaction);
  const {invalidate,gl,camera,viewport}=useThree();
  const gesture=useSurfaceGesture(interaction);
  const cup=React.useRef<THREE.Group>(null!),drops=React.useRef<THREE.InstancedMesh>(null!),puddle=React.useRef<THREE.Mesh>(null!);
  const spoon=React.useRef<THREE.Mesh>(null!),slop=React.useRef<THREE.Mesh>(null),vapour=React.useRef<THREE.Mesh>(null!);
  const shell=React.useRef<THREE.Mesh>(null!);
  const pot=React.useRef<THREE.Group>(null!),stream=React.useRef<THREE.Mesh>(null!),milk=React.useRef<THREE.MeshStandardMaterial>(null!);
  const set=React.useMemo(()=>lay(kind),[kind]);
  React.useEffect(()=>()=>set.dispose(),[set]);
  const sim=React.useRef<Coffee>(null!);
  if(!sim.current)sim.current=freshCoffee(design.shape);
  const last=React.useRef({x:origin[0],z:origin[2],vx:0,vz:0,awake:true,painted:false,level:-1,wall:0,filled:0});
  const hand=React.useRef({
    /** 0 lying by the cup, 1 in the coffee. */
    hold:0,x:.3,z:.2,toX:.3,toZ:.2,busy:0,circle:0,
    rattle:0,rattling:0,strike:0,flash:0,seed:91,
  });
  const steaming=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined),drying=React.useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  React.useEffect(()=>()=>{deskStatus.cup=null;clearTimeout(steaming.current);clearTimeout(drying.current);},[]);
  React.useEffect(()=>{invalidate();},[moving,waiting,invalidate]);
  const [empty,setEmpty]=React.useState(false);
  const probe=React.useMemo(()=>new THREE.Object3D(),[]);
  const pose=React.useMemo(()=>({matrix:new THREE.Matrix4(),stand:new THREE.Quaternion(),held:new THREE.Quaternion(),a:new THREE.Vector3(),b:new THREE.Vector3(),x:new THREE.Vector3(),y:new THREE.Vector3(),z:new THREE.Vector3(),right:new THREE.Vector3()}),[]);
  const random=()=>{const h=hand.current;h.seed=(Math.imul(1664525,h.seed)+1013904223)>>>0;return h.seed/4294967296;};

  /** Whether the cup or its steam is on screen, with a margin: nothing repeats while it is not. */
  const inView=(x:number,z:number)=>{
    pose.b.set(x,.7,z).divideScalar(scale);pose.b.y+=origin[1];
    groupRef.current!.parent!.localToWorld(pose.b);
    const {x:sx,y:sy,z:sz}=pose.b.project(camera);
    return Math.abs(sx)<1.25&&Math.abs(sy)<1.5&&sz<1;
  };

  /** Spoon first towards the pointer, then the milk along with the spoon. Returns true while it moves. */
  const moveSpoon=(c:Coffee,dt:number)=>{
    const h=hand.current;
    if(h.circle>0){
      // A tap winds the spoon in from the wall, right through the drawing.
      h.circle=Math.max(0,h.circle-dt);h.busy=.35;
      const a=(1-h.circle/.95)*Math.PI*3.2+.6,r=.3+.32*h.circle/.95;h.toX=r*Math.cos(a);h.toZ=r*Math.sin(a);
    }
    h.busy=Math.max(0,h.busy-dt);
    const goal=h.busy>0&&!c.pour&&!c.filling?1:0,follow=1-Math.exp(-26*dt);
    const x=h.x,z=h.z;
    h.hold=goal?Math.min(1,h.hold+dt*5.5):Math.max(0,h.hold-dt*3.4);
    if(h.hold>.35&&goal){
      h.x+=(h.toX-h.x)*follow;h.z+=(h.toZ-h.z)*follow;
      const vx=(h.x-x)/dt,vz=(h.z-z)/dt,speed=Math.hypot(vx,vz),limit=Math.min(1,7/(speed||1));
      if(speed>.05){
        set.foam.stir(h.x,h.z,vx*limit,vz*limit,.2);
        if(turnSpoon(c,h.x-x,h.z-z))brew(c);
      }
    }else if(goal){h.x=h.toX;h.z=h.toZ;}
    const accel=(c.vx*6+c.vz*3);
    h.rattling+=(-420*h.rattle-13*h.rattling+(h.hold?0:accel*9))*dt;h.rattle=THREE.MathUtils.clamp(h.rattle+h.rattling*dt,-.16,.16);
    const {matrix,stand,held,a,b,x:ax,y:ay,z:az}=pose,{width,height}=design.shape;
    cup.current.updateMatrix();matrix.copy(cup.current.matrix);
    // Lying where it was put down. A knock makes it chatter there.
    a.copy(set.rest.position);a.y+=Math.abs(h.rattle)*.05;
    stand.setFromEuler(probe.rotation.set(h.rattle*.8,h.rattle*.6,0)).multiply(set.rest.quaternion);
    const depth=Math.max(CUP_BOTTOM+.03,c.level-.12);
    b.set(h.x*RADIUS*.74*width,depth*height,h.z*RADIUS*.74*width).applyMatrix4(matrix);
    ax.set(.34+h.x*.2,1,-.2+h.z*.16).normalize();ay.set(-h.z,.2,h.x+.001).normalize();az.crossVectors(ax,ay).normalize();ay.crossVectors(az,ax);
    held.setFromRotationMatrix(probe.matrix.makeBasis(ax,ay,az));
    const t=smooth(h.hold);
    // Up and over the lip, never through the wall.
    spoon.current.position.lerpVectors(a,b,t);spoon.current.position.y+=Math.sin(Math.PI*t)*.36;
    spoon.current.quaternion.slerpQuaternions(stand,held,smooth(Math.min(1,t*1.5)));
    return h.hold>0||h.circle>0||Math.abs(h.rattle)+Math.abs(h.rattling)*.05>.0012;
  };

  const brew=(c:Coffee)=>{set.foam.churn();hand.current.strike=.7;hand.current.busy=0;c.vx+=.3;findEgg("tempest");};
  const refilled=(c:Coffee)=>{if(c.fills===LATTE_ARTS.length-1)findEgg("refill");};

  /** The pot, its stream and the milk rising through the new coffee. */
  const serve=(c:Coffee)=>{
    const t=REFILL-c.filling,on=c.filling>0,here=smooth(t/.5)*(1-smooth((t-2.1)/.48)),over=smooth((t-.36)/.34)*(1-smooth((t-1.86)/.3))*1.12;
    pot.current.visible=on&&here>0;stream.current.visible=on&&t>.62&&t<2.05;
    if(!on)return;
    const {height,rest}=design.shape,sin=Math.sin(over),cos=Math.cos(over),lip=RIM*height+rest+.3,size=.8;
    // It tips and rights itself up and to the side, where its foot clears the cup.
    const away=1-here+.9*(1-over/1.12);
    // Hold the spout still over the cup while the pot turns round it.
    pot.current.position.set(-.02-.5*away-(SPOUT[0]*cos+SPOUT[1]*sin)*size,lip+.5*away-(SPOUT[1]*cos-SPOUT[0]*sin)*size,-.12*away);
    pot.current.rotation.set(0,0,-over);pot.current.scale.setScalar(size*Math.max(.001,here));
    if(stream.current.visible){
      const surface=c.level*height+rest,top=THREE.MathUtils.lerp(lip,surface,smooth((t-1.9)/.14)),end=THREE.MathUtils.lerp(lip,surface,smooth((t-.62)/.13));
      const thin=.8+.14*Math.sin(t*41);
      stream.current.position.set(-.02,(top+end)/2,0);stream.current.scale.set(thin,Math.max(.001,top-end),thin);
      (stream.current.material as THREE.MeshStandardMaterial).color.set("#33160a").lerp(layer.set("#ead0a4"),smooth((t-1.1)/.3));
    }
  };

  useFrame((_,delta)=>{
    if(!groupRef.current||(waiting&&last.current.painted))return;
    const p=groupRef.current.position,prev=last.current,c=sim.current,h=hand.current,now=performance.now()/1000;
    const dt=Math.max(.008,Math.min(.05,delta));
    const vx=THREE.MathUtils.clamp((p.x-prev.x)*scale/dt,-5,5),vz=THREE.MathUtils.clamp((p.z-prev.z)*scale/dt,-5,5);
    const displaced=disturbCoffee(c,physics,scale);

    if(prev.wall)coolCoffee(c,now-prev.wall);
    prev.wall=waiting?0:now;
    if(!waiting)deskStatus.cup={level:Math.max(0,(c.level-CUP_BOTTOM)/(FULL-CUP_BOTTOM)),heat:c.heat,stirred:c.foam.mixed>.15};
    const seen=inView(p.x*scale,p.z*scale);
    if(seen)set.glass?.face(shell.current,camera);
    const steam=seen&&moving&&!waiting&&c.heat>0&&c.level>CUP_BOTTOM+.03;
    vapour.current.visible=steam;
    clearTimeout(steaming.current);
    if(steam){
      const {width,height,rest}=design.shape;
      pose.right.set(1,0,0).applyQuaternion(camera.quaternion);
      set.steam.update(now,p.x*scale+pourOffset(c),p.z*scale,c.level*height+rest+c.lifted*design.shape.lift+.01,RADIUS*width*.86,
        Math.min(1,c.heat*1.5)*smooth((c.level-CUP_BOTTOM)/.16)*(1-.7*Math.sin(Math.PI*Math.min(1,c.pour/1.1))),pose.right);
      steaming.current=setTimeout(()=>invalidate(),STEAM_MS);
    }
    if(!prev.awake&&!displaced&&!c.dirty&&!vx&&!vz&&!c.pour&&!c.filling&&!h.busy&&!h.circle){
      set.spill.reflect(puddle.current,camera);return;
    }
    c.vx+=.87*(prev.vx-vx);c.vz+=.87*(prev.vz-vz);
    Object.assign(prev,{x:p.x,z:p.z,vx,vz});
    const before=c.drops.length,flowing=advanceCoffee(c,dt,p.x*scale,p.z*scale,vx,vz);
    if(c.drops.length>before){
      const d=c.drops[c.drops.length-1];
      set.filmPaint.spill(Math.atan2(d.z-p.z*scale,d.x-p.x*scale));
    }
    const {width,height,rest,lift}=design.shape;
    cup.current.rotation.z=-c.tilt;
    // Pivot at the lowest point of the rounded ceramic foot.
    const sin=Math.abs(Math.sin(c.tilt)),cos=Math.cos(c.tilt);
    cup.current.position.set(pourOffset(c),rest+c.lifted*lift+design.outer.reduce((up,[r,y])=>Math.max(up,r*width*sin-y*height*cos),0),0);

    if(c.filling&&prev.filled!==c.fills&&REFILL-c.filling>.6){
      prev.filled=c.fills;set.foam.reset(artFor(c.fills));set.filmPaint.reset(CUP_BOTTOM);
    }
    serve(c);
    const spooning=moveSpoon(c,dt);

    // Slops shake the milk about: it mixes itself a little whenever the sim says it has.
    const agitation=Math.hypot(c.x,c.z)*.9+Math.abs(c.tilt)*.7;
    if(agitation>.09&&!c.filling){
      const a=c.time*2.1;
      set.foam.stir(.45*Math.cos(a),.45*Math.sin(a),2.8*agitation*Math.sin(a*1.7)+c.vx*.3,2.8*agitation*Math.cos(a*1.3)+c.vz*.3,.34);
    }
    const storm=smooth(Math.min(c.storm,STORM-c.storm)/.9);
    if(storm>0){
      set.foam.twist(dt*(reduced?2:9)*storm);
      h.strike-=dt;
      if(h.strike<=0&&!reduced){h.strike=.7+random()*.9;h.flash=1;set.foam.strike(random);}
    }
    h.flash=Math.max(0,h.flash-dt*3.4);
    milk.current.emissiveIntensity=h.flash*h.flash*.2*storm;
    const stirred=set.foam.step(dt),t=REFILL-c.filling;
    if(stirred||c.storm||h.flash||prev.level!==c.level||c.filling||!prev.painted){
      const left=.34+.66*smooth((c.level-CUP_BOTTOM-.004)/.2);
      set.foam.shade({storm,flash:h.flash,body:c.filling?(prev.filled===c.fills?smooth((t-1.05)/1.2):0):left});
    }
    if(prev.level!==c.level||c.tilt||flowing||set.filmPaint.running){
      const lean=(c.x+Math.tan(c.tilt)*width/height)*RADIUS;
      set.filmPaint.update(c.level,lean,c.z*RADIUS,dt);
    }
    prev.level=c.level;prev.painted=true;
    ripple(set.surface,c,set.wall);
    if(set.column)fillColumn(set.column,c,set.wall,Math.min(1,c.foam.mixed*1.1));
    if(slop.current){
      const at=slops(c.pooled);
      slop.current.visible=c.pooled>.02;slop.current.position.y=at.y;slop.current.scale.set(at.radius,1,at.radius);
    }

    let n=0;
    for(const d of c.drops){
      if(d.y<=0)continue;
      probe.position.set(d.x,d.y,d.z);
      // Falling coffee draws out into a rope, so neighbouring drops join.
      probe.scale.set(d.r*.62,d.r*(1.1+Math.abs(d.vy)*.95),d.r*.62);
      probe.quaternion.setFromUnitVectors(up,direction.set(d.vx,d.vy,d.vz).normalize());
      probe.updateMatrix();drops.current.setMatrixAt(n++,probe.matrix);
    }
    drops.current.count=n;drops.current.instanceMatrix.needsUpdate=true;
    const active=flowing||spooning||stirred||h.flash>0||h.busy>0||set.filmPaint.running;
    if(c.dirty&&(!active||c.time-spilled.current>=1/30)){
      set.spill.paint(c.drops,desk,scale,puddle.current);spilled.current=c.time;c.dirty=false;
    }
    set.spill.reflect(puddle.current,camera);
    clearTimeout(drying.current);
    if(!active&&c.drops.some(d=>d.wet!==0))drying.current=setTimeout(()=>{if(dryCoffee(c,DRY_MS/1000))invalidate();},DRY_MS);
    if(isEmpty(c)&&!c.pour!==empty)setEmpty(isEmpty(c)&&!c.pour);
    prev.awake=active||!!vx||!!vz;
    if(prev.awake&&!waiting){gl.shadowMap.needsUpdate=true;invalidate();}
  });
  const spilled=React.useRef(-1);
  const pour=()=>{
    const c=sim.current;
    if(c.pour||c.filling)return;
    if(refillCoffee(c))refilled(c);
    else{
      c.direction=(groupRef.current?.position.x??0)>(desk.minX+desk.maxX)/2?-1:1;
      c.pour=1.1;
    }
    invalidate();
  };
  const stirOnce=()=>{
    const c=sim.current;
    if(isEmpty(c)){pour();return;}
    if(c.pour||c.filling||hand.current.circle)return;
    hand.current.circle=.95;stirCoffee(c,.16,.05);
    invalidate();
  };
  return <>
    <group name="cappuccino" ref={groupRef} position={origin} onPointerOver={hover} onPointerOut={leave}
      onPointerDown={e=>begin(e,{onTap:pour})}>
      <group scale={1/scale}>
        <Shade map={set.shade} radius={set.saucer?.4:.21}/>
        {set.saucer&&<mesh castShadow receiveShadow geometry={set.saucer}><meshStandardMaterial map={set.saucerFinish} roughness={design.roughness}/></mesh>}
        {set.saucer&&<mesh ref={slop} visible={false} raycast={NO_RAYCAST} name="saucer-coffee"><cylinderGeometry args={[1,1,.0004,64]}/><meshStandardMaterial color="#745038" roughness={.1}/></mesh>}
        {set.lid&&<group position={[LID.x,0,LID.z]}>
          <Shade map={set.shade} radius={.27}/>
          <mesh castShadow receiveShadow geometry={set.lid}><meshStandardMaterial color="#ebe8e1" roughness={.5}/></mesh>
          <mesh position={[0,.0305,-.17]} scale={[1,1,.5]} raycast={NO_RAYCAST}><cylinderGeometry args={[.026,.026,.002,20]}/><meshStandardMaterial color="#2c2520" roughness={.9}/></mesh>
        </group>}
        <group ref={cup}>
          <group scale={[design.shape.width,design.shape.height,design.shape.width]}>
            {set.column&&<mesh castShadow geometry={set.column} raycast={NO_RAYCAST}><meshStandardMaterial vertexColors roughness={.3}/></mesh>}
            {set.glass?<mesh ref={shell} geometry={set.glass.geometry} renderOrder={6}><meshBasicMaterial map={set.glass.map} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide}/></mesh>
              :<mesh castShadow receiveShadow geometry={set.cup!}><meshStandardMaterial map={set.finish} roughness={design.roughness}/></mesh>}
            <mesh geometry={set.film} raycast={NO_RAYCAST} renderOrder={4}><meshStandardMaterial map={set.filmPaint.map} roughness={.26} transparent depthWrite={false}/></mesh>
            {/* The same surface twice: glossy coffee, then whatever foam still covers it. */}
            <mesh geometry={set.surface.geometry} receiveShadow raycast={NO_RAYCAST} name="coffee-surface"><meshStandardMaterial color="#30140a" roughness={.075} side={THREE.DoubleSide}/></mesh>
            <mesh geometry={set.surface.geometry} receiveShadow name="milk-foam" renderOrder={5} onPointerDown={event=>{
              const c=sim.current,h=hand.current,reach=RADIUS*design.shape.width;
              const radius=Math.max(28,viewport.getCurrentViewport(camera,event.point).factor*reach);
              const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
              right.y=0;right.normalize();
              // A low camera squashes the surface, so an upward swipe covers more of it.
              const facing=Math.max(.3,Math.abs(new THREE.Vector3(0,0,1).applyQuaternion(camera.quaternion).y));
              const at=cup.current.worldToLocal(event.point.clone()).divideScalar(reach);
              let x=at.x,z=at.z;
              gesture(event,(px,py)=>{
                const down=py/facing,dx=(px*right.x-down*right.z)/radius,dz=(px*right.z+down*right.x)/radius;
                if(isEmpty(c)||c.pour||c.filling)return;
                x+=dx;z+=dz;
                const limit=Math.max(1,Math.hypot(x,z)/.82);x/=limit;z/=limit;
                h.toX=x;h.toZ=z;h.busy=.5;h.circle=0;
                stirCoffee(c,dx*.3,dz*.3);invalidate();
              },stirOnce);
            }}><meshStandardMaterial ref={milk} map={set.foam.map} roughness={.46} emissive="#a9c4ff" emissiveIntensity={0} transparent depthWrite={false} side={THREE.DoubleSide}/></mesh>
          </group>
        </group>
        <mesh ref={spoon} castShadow geometry={set.spoon} raycast={NO_RAYCAST} name="spoon">
          <meshStandardMaterial color={wooden?"#cfa774":"#d6d9dc"} metalness={wooden?0:.94} roughness={wooden?.75:.3} side={THREE.DoubleSide}/>
        </mesh>
        <group ref={pot} visible={false} name="moka-pot">
          <mesh castShadow geometry={set.pot.metal} raycast={NO_RAYCAST}><meshStandardMaterial color="#c6cace" metalness={.9} roughness={.3}/></mesh>
          <mesh castShadow geometry={set.pot.dark} raycast={NO_RAYCAST}><meshStandardMaterial color="#17181b" roughness={.38}/></mesh>
        </group>
        <mesh ref={stream} visible={false} raycast={NO_RAYCAST} name="coffee-stream"><cylinderGeometry args={[.0145,.0105,1,12,1]}/><meshStandardMaterial roughness={.12}/></mesh>
      </group>
      {/* The canvas has no focus of its own: the same two gestures, for a keyboard and a screen reader. */}
      {!waiting&&<Html position={[0,.75/scale,0]} center zIndexRange={[100,90]} style={{pointerEvents:"none",display:"flex",gap:6}}>
        <CupButton onClick={stirOnce}>Stir the coffee</CupButton>
        <CupButton onClick={pour}>{empty?"Refill the coffee":"Pour the coffee out"}</CupButton>
      </Html>}
    </group>
    <group position={[0,origin[1],0]} scale={1/scale}>
      <instancedMesh ref={drops} name="spilled-coffee" args={[undefined,undefined,420]} frustumCulled={false} raycast={()=>{}}>
        <sphereGeometry args={[1,10,6]}/><meshStandardMaterial color="#7f573b" roughness={.16}/>
      </instancedMesh>
      <mesh ref={puddle} name="coffee-puddle" visible={false} rotation={[-Math.PI/2,0,0]} raycast={()=>{}} renderOrder={2}>
        <planeGeometry args={[1,1,128,128]}/><meshStandardMaterial map={set.spill.map} roughness={.24} transparent depthWrite={false}/>
      </mesh>
      <mesh ref={vapour} name="coffee-steam" visible={false} geometry={set.steam.geometry} frustumCulled={false} raycast={NO_RAYCAST} renderOrder={8}>
        <meshBasicMaterial map={set.steam.map} transparent opacity={.8} depthWrite={false} toneMapped={false} side={THREE.DoubleSide}/>
      </mesh>
    </group>
  </>;
}
/** Shade under whatever stands on the wood, dark to its edge and gone soon after. */
function Shade({map,radius}:{map:THREE.Texture;radius:number}){
  return <mesh rotation={[-Math.PI/2,0,0]} position={[0,.002,0]} scale={radius*3} raycast={NO_RAYCAST} renderOrder={1}>
    <planeGeometry/><meshBasicMaterial map={map} transparent opacity={.62} depthWrite={false} toneMapped={false}/>
  </mesh>;
}
/** Seen only while it has keyboard focus, and never in the way of the pointer. */
function CupButton({onClick,children}:{onClick:()=>void;children:React.ReactNode}){
  const [focused,setFocused]=React.useState(false);
  return <button type="button" onClick={onClick} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
    style={{pointerEvents:"none",whiteSpace:"nowrap",padding:"8px 12px",font:"inherit",color:"#f7e9d2",background:"#2a130d",border:"1px solid #c08a5c",opacity:focused?1:0}}>{children}</button>;
}
const up=new THREE.Vector3(0,1,0),direction=new THREE.Vector3();
