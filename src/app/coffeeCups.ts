import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CUP_BOTTOM, RADIUS, RIM, type CupShape } from "./coffee";
import type { HardwareId } from "./hardwareProfiles";

/**
 * The crockery, one cup per generation, all turned from profiles in the same units: the inside of
 * every cup starts at CUP_BOTTOM and ends at RIM, so one liquid fits them all.
 */
export type CupKind="diner"|"paper"|"mug"|"glass";
export const CUP_FOR:Record<HardwareId,CupKind>={classic:"diner",laptop:"paper",rgb:"mug",spatial:"glass"};
type Point=[r:number,y:number,round?:number];
export type CupDesign={
  shape:CupShape;
  /** World units to one cup unit. The desk is not to one scale: the first two computers and their
   * keyboards are drawn about twice life size, the last two are 25 cm to a unit. Each cup is about
   * 9 cm across the lip by its own computer's measure. */
  size:number;
  /** Collision box on the desk, in cup units. */
  footprint:{width:number;depth:number};
  /** Underside of the foot, up the outside, over the lip and down to the middle of the floor. */
  outer:Point[];inner:Point[];
  handle?:[number,number][];
  roughness:number;
};
/** A 15 cm saucer under a 9 cm cup. */
const SAUCER=.435;
/** Glazed inside of a bowl that narrows to its foot. */
const BOWL:Point[]=[[.2365,.405,.02],[.2355,.3,1],[.223,.17,1],[.184,.085,1],[.1,CUP_BOTTOM,.04],[0,CUP_BOTTOM-.005]];
export const CUPS:Record<CupKind,CupDesign>={
  diner:{
    shape:{width:1,height:.82,saucer:SAUCER,rest:.021,lift:.17},size:1.12,footprint:{width:.89,depth:.87},roughness:.36,
    outer:[[0,.018],[.12,.018,.006],[.127,0,.005],[.147,0,.007],[.153,.024,.012],[.214,.075,1],[.249,.185,1],[.2575,.32,1],[.2605,.41,.02],[.2565,.4315,.009],[.2435,.431,.009]],
    inner:BOWL,handle:[[.235,.35],[.29,.372],[.352,.35],[.374,.272],[.344,.19],[.283,.146],[.215,.15]],
  },
  mug:{
    shape:{width:1,height:.82,saucer:SAUCER,rest:.021,lift:.17},size:.74,footprint:{width:.89,depth:.87},roughness:.44,
    outer:[[0,.016],[.146,.016,.005],[.152,0,.004],[.166,0,.005],[.172,.018,.01],[.226,.05,1],[.247,.15,1],[.253,.3,1],[.2575,.415,.01],[.2545,.4305,.0075],[.2435,.4298,.0075]],
    inner:[[.2365,.405,.02],[.234,.27,1],[.224,.14,1],[.19,.075,1],[.11,CUP_BOTTOM,.04],[0,CUP_BOTTOM-.005]],
    handle:[[.232,.345],[.288,.36],[.346,.334],[.362,.258],[.33,.18],[.273,.142],[.21,.15]],
  },
  paper:{
    shape:{width:1,height:1.42,saucer:0,rest:0,lift:0},size:1.08,footprint:{width:.54,depth:.54},roughness:.7,
    outer:[[0,.014],[.168,.014,.002],[.171,0,.002],[.1755,0,.002],[.2465,.402,.004],[.2505,.405,.004],[.2605,.412,.007],[.2595,.4265,.007],[.249,.4315,.006],[.2425,.42,.005]],
    inner:[[.2405,.402,.008],[.178,.071,.006],[0,CUP_BOTTOM-.005]],
  },
  glass:{
    shape:{width:1,height:1.16,saucer:0,rest:0,lift:0},size:.68,footprint:{width:.56,depth:.56},roughness:.05,
    outer:[[0,.006],[.12,.006,.01],[.15,0,.012],[.2,.018,1],[.255,.11,1],[.2715,.24,1],[.263,.36,1],[.252,.415,.02],[.2475,.4315,.005],[.2425,.4305,.005]],
    inner:[[.2375,.4,.03],[.234,.28,1],[.214,.145,1],[.15,.075,1],[.05,CUP_BOTTOM,.04],[0,CUP_BOTTOM-.002]],
  },
};

/** Rounds the corners of a polyline by the radius on each point. */
function turned(points:Point[]){
  const path=new THREE.Path();
  points.forEach(([r,y,round=0],i)=>{
    if(!i){path.moveTo(r,y);return;}
    const prev=points[i-1],next=points[i+1];
    if(!next||!round){path.lineTo(r,y);return;}
    const a=Math.min(round,Math.hypot(prev[0]-r,prev[1]-y)*.49),b=Math.min(round,Math.hypot(next[0]-r,next[1]-y)*.49);
    const la=Math.hypot(prev[0]-r,prev[1]-y),lb=Math.hypot(next[0]-r,next[1]-y);
    path.lineTo(r+(prev[0]-r)*a/la,y+(prev[1]-y)*a/la);
    path.quadraticCurveTo(r,y,r+(next[0]-r)*b/lb,y+(next[1]-y)*b/lb);
  });
  // Lathe normals average the two sides of every point: drop repeats, which have no direction.
  return path.getPoints(8).filter((p,i,all)=>!i||p.distanceToSquared(all[i-1])>1e-9);
}

/** Radius at a height along one side of a profile. */
function radiusAt(points:THREE.Vector2[],y:number){
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(Math.abs(b.y-a.y)>1e-6&&(y-a.y)*(y-b.y)<=0)return a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y);
  }
  return y>RIM/2?RADIUS:points[points.length-2].x;
}
/** Where a profile leaves the desk, and its lip. Heights inside the foot ring come before the first. */
function landmarks(points:THREE.Vector2[]){
  const rim=points.reduce((best,p,i)=>p.y>points[best].y?i:best,0);
  let foot=0;for(let i=0;i<rim;i++)if(points[i].y<1e-6)foot=i;
  return {rim,foot};
}
/** Inner and outer radius of the finished wall by height, from the same rounded profile it is turned from. */
export function cupWalls(kind:CupKind){
  const {outer,inner}=CUPS[kind],points=turned([...outer,...inner]);
  const {rim,foot}=landmarks(points),outside=points.slice(foot,rim+1),inside=points.slice(rim);
  // Asked for thousands of times over, so looked up.
  const steps=256,table=(side:THREE.Vector2[])=>{const radii=Float32Array.from({length:steps+1},(_,i)=>radiusAt(side,RIM*i/steps));return (y:number)=>radii[Math.max(0,Math.min(steps,Math.round(y/RIM*steps)))];};
  return {inside:table(inside),outside:table(outside)};
}

/** Turned on a wheel. `rows` is the slice of the finish texture it takes, by length along the profile. */
function lathe(points:THREE.Vector2[],rows:[number,number]=[0,1],segments=96){
  const geometry=new THREE.LatheGeometry(points,segments),uv=geometry.getAttribute("uv"),length=[0];
  for(let i=1;i<points.length;i++)length.push(length[i-1]+points[i].distanceTo(points[i-1]));
  const total=length[length.length-1];
  for(let i=0;i<uv.count;i++)uv.setY(i,rows[0]+(rows[1]-rows[0])*length[i%points.length]/total);
  return geometry;
}

/** A pulled handle: a strap, wider than it is thick, that swells into the wall it is pressed against. */
function pulledHandle(points:[number,number][],row:(y:number)=>number,wall:(y:number)=>number,squash:number){
  const curve=new THREE.CatmullRomCurve3(points.map(([x,y])=>new THREE.Vector3(x,y*squash,0)),false,"centripetal");
  const rings=72,sides=20,position:number[]=[],uv:number[]=[],index:number[]=[];
  const p=new THREE.Vector3(),t=new THREE.Vector3();
  for(let i=0;i<=rings;i++){
    // Closer together at the ends, where the shape turns fastest.
    const s=i/rings-.13*Math.sin(i/rings*Math.PI*2);curve.getPointAt(s,p);curve.getTangentAt(s,t);
    // A fillet that opens only as it meets the glaze.
    const gap=Math.max(0,p.x-wall(p.y/squash)),join=.7*Math.exp(-gap/.02)+.6*Math.exp(-gap/.006),wide=.026+.02*join,thick=.0165+.018*join;
    for(let j=0;j<sides;j++){
      const a=j/sides*Math.PI*2,c=Math.cos(a),q=Math.sin(a);
      // Slightly squared off, like a strap smoothed with a wet thumb.
      const cx=Math.sign(c)*Math.abs(c)**.86*thick,z=Math.sign(q)*Math.abs(q)**.86*wide,y=p.y+t.x*cx;
      // Stop inside the wall, never through it: the lathe is only that thick.
      const x=Math.max(p.x-t.y*cx,Math.sqrt(Math.max(0,(wall(y/squash)-.006)**2-z*z)));
      position.push(x,y/squash,z);uv.push(.03+.01*c,row(p.y/squash));
      if(i<rings){const k=i*sides+j,n=i*sides+(j+1)%sides;index.push(k,n,k+sides,n,n+sides,k+sides);}
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);geometry.computeVertexNormals();
  // One piece of clay: near the wall the light has to fall on the handle as it falls on the wall.
  const normal=geometry.getAttribute("normal"),n=new THREE.Vector3(),w=new THREE.Vector3();
  for(let i=0;i<normal.count;i++){
    const x=position[i*3],y=position[i*3+1],z=position[i*3+2],r=Math.hypot(x,z),weld=(1-THREE.MathUtils.smoothstep(r-wall(y),-.004,.016));
    if(!weld)continue;
    w.set(x/r,(wall(y-.006)-wall(y+.006))/.012,z/r).normalize();
    n.fromBufferAttribute(normal,i).lerp(w,weld).normalize();normal.setXYZ(i,n.x,n.y,n.z);
  }
  // Towards the drinker's right hand.
  return geometry.rotateY(-HANDLE_YAW);
}
const HANDLE_YAW=.42;

function merged(parts:THREE.BufferGeometry[]){
  const geometry=mergeGeometries(parts);parts.forEach(part=>part.dispose());
  return geometry;
}

const PAPER_ROWS:[number,number]=[0,.62],SLEEVE_ROWS:[number,number]=[.66,1];
const SLEEVE:[number,number]=[.1,.3];

export function cupGeometry(kind:CupKind){
  const {outer,inner,handle}=CUPS[kind],profile=turned([...outer,...inner]);
  if(kind==="paper"){
    const [low,high]=SLEEVE,at=(y:number)=>cupWalls(kind).outside(y);
    const sleeve:Point[]=[[at(low)+.001,low],[at(low)+.0065,low,.001],[at(high)+.0065,high,.001],[at(high)+.001,high]];
    return merged([lathe(profile,PAPER_ROWS),lathe(turned(sleeve),SLEEVE_ROWS)]);
  }
  const body=lathe(profile);
  if(!handle)return body;
  const row=profileAt(kind)(.2);
  return merged([body,pulledHandle(handle,()=>row,cupWalls(kind).outside,CUPS[kind].shape.height)]);
}

/** Where a height on the outside of the cup falls along its profile, 0 to 1. */
function profileAt(kind:CupKind){
  const {outer,inner}=CUPS[kind],points=turned([...outer,...inner]),length=[0];
  for(let i=1;i<points.length;i++)length.push(length[i-1]+points[i].distanceTo(points[i-1]));
  const {rim,foot}=landmarks(points),total=length[length.length-1];
  const find=(y:number,from:number,to:number)=>{
    for(let i=from+1;i<=to;i++)if((points[i-1].y-y)*(points[i].y-y)<=0&&points[i].y!==points[i-1].y)
      return (length[i-1]+(length[i]-length[i-1])*(y-points[i-1].y)/(points[i].y-points[i-1].y))/total;
    return length[to]/total;
  };
  return (y:number,inside=false)=>inside?find(y,rim,points.length-1):find(y,foot,rim);
}

type Ink=[number,number,number];
const ink=(hex:string):Ink=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)) as Ink;
const blend=(a:Ink,b:Ink,t:number):Ink=>{const k=THREE.MathUtils.clamp(t,0,1);return [a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k];};
/** A finish that only changes along the profile, but for a paper cup's ribs. Written straight into the
 * texture: the first 2D canvas of a page costs more than all of this. */
function finished(row:(at:number)=>Ink,ribs?:(x:number,at:number)=>number){
  const W=ribs?256:4,H=512,SUB=4,rgba=new Uint8Array(W*H*4);
  for(let j=0,k=0;j<H;j++){
    const c:Ink=[0,0,0];
    for(let i=0;i<SUB;i++)row((j+(i+.5)/SUB)/H).forEach((v,n)=>{c[n]+=v/SUB;});
    for(let i=0;i<W;i++,k+=4){const m=ribs?ribs(i,j/H):1;rgba[k]=c[0]*m;rgba[k+1]=c[1]*m;rgba[k+2]=c[2]*m;rgba[k+3]=255;}
  }
  const texture=new THREE.DataTexture(rgba,W,H);
  texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.anisotropy=8;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}
const SHADE=ink("#3a1c10"),BAND=ink("#7f2430");
const GLAZE={
  diner:{body:ink("#e9dfcb"),liner:ink("#efe7d7"),lip:ink("#dccbaa"),clay:ink("#c4a680")},
  mug:{body:ink("#5f2a33"),liner:ink("#eee4d3"),lip:ink("#8d5a50"),clay:ink("#b08a68")},
};
/** Up to one colour, then across to another. */
const across=(at:number,from:number,to:number,a:Ink,b:Ink,c:Ink)=>{const t=(at-from)/(to-from);return t<.5?blend(a,b,t*2):blend(b,c,t*2-1);};

export function cupFinish(kind:CupKind){
  if(kind==="glass")return null;
  const at=profileAt(kind);
  if(kind==="paper"){
    // Plain kraft sleeve, ribbed, over a white cup with a glued seam.
    const [,cup]=PAPER_ROWS,[sleeve]=SLEEVE_ROWS,white=ink("#f1eee7"),kraft=ink("#b58c61"),wood=ink("#8a6a4a"),foot=at(.004)*cup,rise=at(.05)*cup,seam=at(.4)*cup;
    return finished(t=>t>(cup+sleeve)/2?kraft:blend(white,wood,t<foot?.5:.5*(1-(t-foot)/(rise-foot))),
      (x,t)=>t>(cup+sleeve)/2?(x%2?.94:1):x===156&&t>foot&&t<seam?.93:1);
  }
  const {body,liner,lip,clay}=GLAZE[kind],foot=at(.012),belly=at(.15),low=at(.35),high=at(.368),edge=at(.412),inside=at(.408,true);
  return finished(t=>{
    // The glaze stops short of a bare clay foot, and shade gathers under the belly.
    if(t<foot)return blend(clay,SHADE,t>foot-.004?.35:0);
    if(t<edge)return kind==="diner"&&t>low&&t<high?BAND:blend(body,SHADE,.22*(1-(t-foot)/(belly-foot)));
    // It draws thin over the lip and lets the clay warm it.
    return t<inside?across(t,edge,inside,body,lip,liner):liner;
  });
}

/** Underside of the foot, out to the lip and back over the top to the middle of the well. */
const PLATE=turned([[0,.01],[.166,.01,.006],[.174,0,.004],[.196,0,.005],[.204,.01,.01],[.33,.024,.07],[SAUCER-.004,.05,.014],[SAUCER,.058,.006],[SAUCER-.012,.06,.007],[.33,.036,.07],[.2,.0255,.02],[.17,.0205,.01],[0,.02]]);
const plateRim=PLATE.reduce((best,p,i)=>p.x>PLATE[best].x?i:best,0);
/** Height of the saucer's upper face. */
export function saucerTop(r:number){
  for(let i=plateRim+1;i<PLATE.length;i++){
    const a=PLATE[i-1],b=PLATE[i];
    if(r<=a.x&&r>=b.x&&a.x>b.x)return b.y+(a.y-b.y)*(r-b.x)/(a.x-b.x);
  }
  return r>SAUCER?-Infinity:.02;
}
export function saucerGeometry(){return lathe(PLATE);}

export function saucerFinish(kind:CupKind){
  if(kind==="paper"||kind==="glass")return null;
  const {body,lip,clay}=GLAZE[kind],length=[0];
  for(let i=1;i<PLATE.length;i++)length.push(length[i-1]+PLATE[i].distanceTo(PLATE[i-1]));
  const total=length[length.length-1],foot=length[PLATE.findIndex(p=>p.x>.203)]/total,rim=length[plateRim]/total;
  /** Where a radius of the upper face falls along the profile: the lathe runs under the plate first. */
  const at=(r:number)=>{
    let i=plateRim+1;while(i<PLATE.length-1&&PLATE[i].x>r)i++;
    const a=PLATE[i-1],b=PLATE[i];
    return (length[i-1]+(length[i]-length[i-1])*THREE.MathUtils.clamp((a.x-r)/Math.max(1e-6,a.x-b.x),0,1))/total;
  };
  const shoulder=at(.415),low=at(.391),high=at(.374),well=at(.27),under=at(.17);
  return finished(t=>{
    if(t<foot)return clay;
    if(t<shoulder)return t>rim?across(t,rim,shoulder,body,lip,body):body;
    if(kind==="diner"&&t>low&&t<high)return BAND;
    // The cup's own shade in the well.
    return blend(body,SHADE,t<under?.34*(t-well)/(under-well):.3);
  });
}

/** The takeaway cup's lid, lying next to it: a raised ring, a sunk middle and a hole to drink from. */
export function lidGeometry(){
  return lathe(turned([[.262,.004],[.268,0,.003],[.271,.016,.005],[.262,.024,.005],[.258,.05,.012],[.236,.056,.008],[.226,.034,.01],[0,.03]]));
}

/**
 * Teaspoon, lofted from bowl to handle along x, or a flat wooden stick for the takeaway cup.
 * The origin is under the bowl, so stirring only has to put it where the spoon goes.
 */
export function spoonGeometry(wooden=false){
  const length=.66,stations=wooden?24:52,across=10,position:number[]=[],index:number[]=[];
  const smooth=THREE.MathUtils.smoothstep;
  for(let i=0;i<=stations;i++){
    // Closer together at the two round ends.
    const s=i/stations-.11*Math.sin(i/stations*Math.PI*2),x=s*length-.095;
    let half:number,cup=0,lift=0,thick=.007,crown=0;
    if(wooden)half=.019*Math.sqrt(Math.max(0,1-Math.abs(2*s-1)**24))+.0004;
    else{
      // An egg-shaped bowl a third of the length with a level rim, a narrow neck, and a handle that widens to its end.
      const b=Math.min(1,s/.31),bowl=Math.sqrt(Math.max(0,1-(2*b**.86-1)**2));
      const stem=smooth(s,.24,.33)*(.0125+.014*smooth(s,.42,.93))*Math.sqrt(Math.max(0,1-Math.max(0,(s-.94)/.06)**2));
      half=Math.max(bowl*.062,stem,.0004);cup=bowl**1.4*.026;crown=.003*smooth(s,.28,.36);
      lift=.026+.02*Math.sin(Math.PI*smooth(s,.22,1)**.8)-.012*smooth(s,.5,1);thick=.0055+.006*smooth(s,.24,.34)-.003*smooth(s,.5,1);
    }
    for(let side=0;side<2;side++)for(let j=0;j<=across;j++){
      const q=(side?1-j/across:j/across)*2-1;
      const top=lift-cup*(1-q*q)+crown*(1-q*q)+thick;
      position.push(x,side?top-thick*Math.sqrt(Math.max(0,1-q*q*.96)):top,q*half);
    }
    const ring=(across+1)*2;
    if(i<stations)for(let j=0;j<ring;j++){
      const k=i*ring+j,n=i*ring+(j+1)%ring;index.push(k,k+ring,n,n,k+ring,n+ring);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(new Float32Array(position.length/3*2),2));
  geometry.setIndex(index);geometry.computeVertexNormals();
  return geometry;
}

/** Lays a spoon down where it would come to rest: the pitch that lets its middle sink lowest without
 * going through what is under it. `ground` is the height of that, by position around the cup. */
export function restSpoon(spoon:THREE.BufferGeometry,x:number,z:number,yaw:number,ground:(x:number,z:number)=>number){
  const p=spoon.getAttribute("position"),cos=Math.cos(yaw),sin=Math.sin(yaw),middle=.17,along:number[]=[],need:number[]=[];
  for(let i=0;i<p.count;i++){
    const h=ground(x+p.getX(i)*cos-p.getZ(i)*sin,z+p.getX(i)*sin+p.getZ(i)*cos);
    if(h>-Infinity){along.push(p.getX(i));need.push(h-p.getY(i));}
  }
  const at=(slope:number)=>need.reduce((y,n,i)=>Math.max(y,n+slope*(middle-along[i])),-Infinity);
  let low=-.4,high=.4;
  for(let i=0;i<34;i++){const a=low+(high-low)/3,b=high-(high-low)/3;if(at(a)<at(b))high=b;else low=a;}
  const slope=(low+high)/2;
  return {position:new THREE.Vector3(x,at(slope)-slope*middle+.0006,z),
    quaternion:new THREE.Quaternion().setFromEuler(new THREE.Euler(0,-yaw,Math.atan(slope),"YXZ"))};
}

/** Soft shade where something stands on the wood. */
export function contactTexture(){
  const N=48,rgba=new Uint8Array(N*N*4);
  for(let k=0;k<N*N;k++){
    const r=Math.hypot(k%N+.5-N/2,((k/N)|0)+.5-N/2)*2/N;
    rgba.set([10,6,4,255*(1-THREE.MathUtils.smoothstep(r,.5,1))**1.6],k*4);
  }
  const map=new THREE.DataTexture(rgba,N,N);
  map.colorSpace=THREE.SRGBColorSpace;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  return map;
}

/**
 * Blown glass, for both renderers: a picture of how it looks from every angle, looked up by the way
 * each point faces the viewer. Clear in the middle, a dark then a bright line where the wall turns
 * away, and two windows. The double wall shows as two sets of those lines with air between them.
 */
export function makeGlass(kind:CupKind){
  const geometry=lathe(turned([...CUPS[kind].outer,...CUPS[kind].inner])),uv=geometry.getAttribute("uv"),normal=geometry.getAttribute("normal");
  const N=128,rgba=new Uint8Array(N*N*4),{smoothstep}=THREE.MathUtils;
  for(let j=0,k=0;j<N;j++)for(let i=0;i<N;i++,k+=4){
    const x=(i+.5)*2/N-1,y=(j+.5)*2/N-1,r=Math.hypot(x,y);
    const line=.6*smoothstep(r,.93,.985),shade=.34*Math.exp(-(((r-.88)/.06)**2))*(1-line);
    const box=(at:number,wide:number,low:number,high:number)=>smoothstep(x,at-wide-.06,at-wide)*(1-smoothstep(x,at+wide,at+wide+.06))*smoothstep(y,low-.1,low)*(1-smoothstep(y,high,high+.1));
    const light=Math.max(line,.42*box(-.52,.09,.08,.6),.2*box(.7,.025,-.4,.45)),alpha=.03+light+shade*(1-light);
    const white=(light+.03)/alpha;
    rgba[k]=58+178*white;rgba[k+1]=72+171*white;rgba[k+2]=86+163*white;rgba[k+3]=255*Math.min(1,alpha);
  }
  const map=new THREE.DataTexture(rgba,N,N);
  map.colorSpace=THREE.SRGBColorSpace;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;
  const turn=new THREE.Matrix3(),seen=new THREE.Matrix3(),n=new THREE.Vector3(),eye=new THREE.Vector3(),basis=new THREE.Matrix4(),view=new THREE.Matrix3(),up=new THREE.Vector3(0,1,0);
  return {geometry,map,
    /** Call before drawing. Costs nothing until the glass or the camera has moved. */
    face(object:THREE.Object3D,camera:THREE.Camera){
      object.updateWorldMatrix(true,false);
      eye.setFromMatrixPosition(camera.matrixWorld);n.setFromMatrixPosition(object.matrixWorld);
      view.setFromMatrix4(basis.lookAt(eye,n,up)).transpose();
      turn.getNormalMatrix(object.matrixWorld).premultiply(view);
      if(turn.elements.every((v,i)=>Math.abs(v-seen.elements[i])<.002*Math.abs(turn.elements[0]||1)))return;
      seen.copy(turn);
      for(let i=0;i<uv.count;i++){n.fromBufferAttribute(normal,i).applyMatrix3(turn).normalize();uv.setXY(i,.5+n.x*.495,.5+n.y*.495);}
      uv.needsUpdate=true;
    },
    dispose(){geometry.dispose();map.dispose();}};
}

/** An eight-sided stovetop pot that tips in to refill the cup. The spout points along +x. */
export function mokaPot(){
  const facet=(points:[number,number][])=>{
    const smooth=new THREE.LatheGeometry(points.map(([r,y])=>new THREE.Vector2(r,y)),8),flat=smooth.toNonIndexed();
    smooth.dispose();flat.computeVertexNormals();return flat;
  };
  const flat=(geometry:THREE.BufferGeometry)=>{const out=geometry.index?geometry.toNonIndexed():geometry;if(out!==geometry)geometry.dispose();return out;};
  const spout=flat(new THREE.CylinderGeometry(.012,.055,.13,5,1)).rotateZ(-.95).translate(.165,.5,0);
  const metal=merged([
    facet([[0,0],[.158,0],[.165,.012],[.128,.235],[.118,.245]]),
    facet([[.118,.245],[.132,.25],[.132,.272],[.115,.28]]),
    facet([[.115,.28],[.108,.3],[.166,.54],[.172,.546],[.16,.553],[.05,.6],[0,.602]]),spout,
  ]);
  const grip=new THREE.CatmullRomCurve3(([[-.135,.52],[-.22,.55],[-.285,.52],[-.27,.42],[-.235,.31]] as const).map(([x,y])=>new THREE.Vector3(x,y,0)));
  const dark=merged([
    flat(new THREE.TubeGeometry(grip,20,.022,8,false)),
    flat(new THREE.SphereGeometry(.03,12,8)).translate(0,.63,0),
    flat(new THREE.SphereGeometry(.023,8,6)).translate(-.235,.31,0),
  ]);
  return {metal,dark};
}
/** Where the coffee leaves the pot. */
export const SPOUT:[number,number]=[.215,.535];

/** Sides of the drink, for a cup you can see through. Rows follow the surface as it tips. */
export const COLUMN={rows:12,sides:72};
export function columnGeometry(){
  const {rows,sides}=COLUMN,geometry=new THREE.BufferGeometry(),count=(rows+1)*(sides+1),index:number[]=[];
  for(const name of ["position","normal","color"])geometry.setAttribute(name,new THREE.BufferAttribute(new Float32Array(count*3),3));
  geometry.setAttribute("uv",new THREE.BufferAttribute(new Float32Array(count*2),2));
  for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){
    const k=i*(sides+1)+j;index.push(k,k+sides+1,k+1,k+1,k+sides+1,k+sides+2);
  }
  geometry.setIndex(index);
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,RIM/2,0),.4);
  return geometry;
}
