import * as THREE from "three";
import { CUP_BOTTOM, FULL, RIM } from "./coffee";
import { cupWalls, type CupKind } from "./coffeeCups";

/**
 * What the coffee leaves behind on the china: a crema line where it stood, a film draining down the
 * inside after it has been tipped, and drips on the outside of the lip it was poured over. Two thin
 * shells share one small texture: the inside in its lower half, the outside in its upper half.
 */
const W=256,H=64,PROUD=.0016;
const TURN=Math.PI*2;
type Drip={u:number;y:number;speed:number;width:number;stop:number};

export function filmGeometry(kind:CupKind){
  const walls=cupWalls(kind),sides=72,rows=20,position:number[]=[],uv:number[]=[],index:number[]=[];
  for(const outside of [false,true])for(let i=0;i<=rows;i++){
    const t=i/rows,y=CUP_BOTTOM+(RIM-.007-CUP_BOTTOM)*t;
    const r=outside?walls.outside(y)+PROUD:walls.inside(y)-PROUD;
    for(let j=0;j<=sides;j++){
      const a=j/sides*TURN;
      position.push(r*Math.cos(a),y,r*Math.sin(a));uv.push(j/sides,(outside?.5:0)+(t*(H-1)+.5)/(H*2));
      if(i<rows&&j<sides){
        const k=((outside?rows+1:0)+i)*(sides+1)+j,up=k+sides+1;
        if(outside)index.push(k,up,k+1,k+1,up,up+1);else index.push(k,k+1,up,k+1,up+1,up);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);geometry.computeVertexNormals();
  return geometry;
}

const heightOf=(row:number)=>CUP_BOTTOM+(RIM-.007-CUP_BOTTOM)*row/(H-1);
const rowOf=(y:number)=>(y-CUP_BOTTOM)/(RIM-.007-CUP_BOTTOM)*(H-1);

export function makeFilm(){
  const wet=new Float32Array(W*H),crema=new Float32Array(W*H),run=new Float32Array(W*H),under=new Uint8Array(W*H),grain=new Float32Array(W*H);
  const rgba=new Uint8Array(W*H*2*4),drips:Drip[]=[];
  let seed=733;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  // Vertical streaks: a draining film breaks into legs, not spots.
  for(let i=0;i<W;i++){const leg=.35+.4*random()+.25*Math.sin(i*.5);for(let j=0;j<H;j++)grain[j*W+i]=THREE.MathUtils.clamp(leg+(random()-.5)*.45,0,1);}
  const map=new THREE.DataTexture(rgba,W,H*2);
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;
  map.magFilter=map.minFilter=THREE.LinearFilter;

  function draw(){
    for(let k=0;k<W*H;k++){
      const dry=1-under[k],ring=crema[k]*dry,film=wet[k]*.62*(1-ring)*dry,alpha=Math.min(1,ring*.6+film),at=k*4;
      rgba[at]=94+104*ring;rgba[at+1]=50+88*ring;rgba[at+2]=24+68*ring;rgba[at+3]=alpha*235;
      const drop=Math.min(1,run[k]),out=(k+W*H)*4;
      rgba[out]=70+22*(1-drop);rgba[out+1]=34+14*(1-drop);rgba[out+2]=15+8*(1-drop);rgba[out+3]=drop*232;
    }
    map.needsUpdate=true;
  }
  /** Wiped, with the fine line a fresh coffee leaves as it settles. */
  function reset(level=FULL){
    wet.fill(0);crema.fill(0);run.fill(0);drips.length=0;
    const row=rowOf(level+.004);
    for(let j=0;j<H;j++)for(let i=0;i<W;i++){
      const d=(j-row-1.1*Math.sin(i/W*TURN*5)*grain[j*W+i])/1.25;
      crema[j*W+i]=.2*Math.exp(-d*d)*(.35+.65*grain[j*W+i]);
    }
    draw();
  }
  /** `slope` is the surface's gradient in the cup's own frame, over its inner radius. */
  function update(level:number,slopeX:number,slopeZ:number,seconds:number){
    const drain=Math.exp(-.7*seconds),mark=Math.min(1,seconds*2.2);
    for(let i=0;i<W;i++){
      const a=(i+.5)/W*TURN,surface=level+(slopeX*Math.cos(a)+slopeZ*Math.sin(a)),top=rowOf(surface);
      for(let j=0;j<H;j++){
        const k=j*W+i;
        under[k]=j<=top?1:0;
        if(j<=top){wet[k]=1;crema[k]*=1-Math.min(1,seconds*3);continue;}
        // Thick film runs off quickly; a stain a third as strong stays until the cup is refilled.
        const floor=.2+.3*grain[k];
        if(wet[k]>floor)wet[k]=floor+(wet[k]-floor)*drain;
        const d=(j-top-1.4)/1.5;
        if(d<2)crema[k]=Math.min(.9,crema[k]+Math.exp(-d*d)*grain[k]*mark*.8);
      }
    }
    for(const drip of drips){
      if(drip.y<=drip.stop)continue;
      const from=drip.y;
      // Each one slows as it spends itself on the glaze behind it.
      drip.speed*=Math.exp(-1.15*seconds);drip.y=Math.max(drip.stop,drip.y-drip.speed*seconds);
      if(drip.speed<.006)drip.stop=drip.y;
      const centre=(((drip.u%1)+1)%1)*W,head=rowOf(drip.y),tail=rowOf(from);
      for(let j=Math.max(0,Math.floor(head-2));j<Math.min(H,tail+2);j++)for(let i=-6;i<=6;i++){
        const k=j*W+((Math.round(centre+Math.sin(j*.33+drip.width*9)*.7)+i+W)%W);
        const bead=Math.exp(-((i/(drip.width*1.25))**2)-((j-head)/1.6)**2),trail=j>=head?.72*Math.exp(-((i/(drip.width*.62))**2)):0;
        run[k]=Math.max(run[k],bead,trail);
      }
    }
    draw();
  }
  return {map,reset,update,
    /** The cup spilled over its lip at an angle: some of it clings and runs down the outside. */
    spill(angle:number){
      if(drips.length>=9)return;
      drips.push({u:(angle+(random()-.5)*.75)/TURN,y:RIM-.008,speed:.16+random()*.24,width:1.5+random()*1.4,stop:CUP_BOTTOM+.02+random()*.1});
    },
    get running(){return drips.some(drip=>drip.y>drip.stop);},
    heightOf};
}
