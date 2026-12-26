import type { DeskBody, DeskWorld } from "./deskPhysics";

/** Coordinates on the desk, in world units relative to the rig's origin. */
export type Drop = {x:number;y:number;z:number;vx:number;vy:number;vz:number;r:number;age:number;trailX?:number;trailZ?:number;
  /** 1 while wet, falling to 0 as it dries into the wood. */
  wet?:number};
export const CUP_BOTTOM=.068, RIM=.43, RADIUS=.236, FULL=.374;
/** A cup takes this long to stop steaming. After that nothing about it asks for frames. */
export const COOLING=80;
/** Seconds for a puddle to dry to a stain, and for a pot to fill the cup. */
export const DRYING=26, REFILL=2.6;
/** Turns of the spoon that brew a storm, and how long it blows. */
export const STORM_TURNS=10, STORM=6.5;
const DROPS=420;

/** Proportions of the vessel. The simulation runs in the ceramic mug's units; each cup stretches them. */
export type CupShape={width:number;height:number;
  /** Radius that catches drips, the height the cup stands on it, and how far it is lifted clear to pour. */
  saucer:number;rest:number;lift:number};
const MUG:CupShape={width:1,height:1,saucer:0,rest:0,lift:0};
export function freshCoffee(shape:CupShape=MUG){
  return {x:0,z:0,vx:0,vz:0,level:FULL,time:0,tilt:0,pour:0,direction:1,drops:[] as Drop[],seed:17,
    foam:{x:0,z:0,vx:0,vz:0,angle:0,spin:0,mixed:0},tracked:new Map<DeskBody,{x:number;z:number}>(),dirty:false,
    shape,heat:1,filling:0,fills:0,turns:0,hx:0,hz:0,storm:0,pooled:0,
    /** How far the cup has been picked up off its saucer: 0 standing, 1 clear of it. */
    lifted:0};
}
export type Coffee=ReturnType<typeof freshCoffee>;

export const isEmpty=(c:Coffee)=>c.level<=CUP_BOTTOM+.012;

/** Cools on the wall clock, so a cup left alone in a hidden tab is cold on return. */
export function coolCoffee(c:Coffee,seconds:number){
  c.heat=Math.max(0,c.heat-Math.max(0,seconds)/COOLING);
  return c.heat;
}

/** Starts the pot. Returns false while there is still coffee to drink, or it is being poured. */
export function refillCoffee(c:Coffee){
  if(!isEmpty(c)||c.pour||c.filling)return false;
  c.filling=REFILL;c.fills++;c.pooled=0;c.storm=0;
  return true;
}

/** Counts the spoon's turns by how far its heading comes round, so a circle anywhere in the cup counts
 * and scrubbing back and forth does not. Returns true on the turn that brews a storm. */
export function turnSpoon(c:Coffee,dx:number,dz:number){
  const length=Math.hypot(dx,dz);
  if(length<.004)return false;
  const x=dx/length,z=dz/length,{hx,hz}=c;
  c.hx=x;c.hz=z;
  if(!hx&&!hz)return false;
  const bend=Math.abs(Math.atan2(hx*z-hz*x,hx*x+hz*z));
  return bend<1.3&&countTurn(c,bend/(Math.PI*2));
}
export function countTurn(c:Coffee,turns:number){
  if(c.storm||c.filling||isEmpty(c))return false;
  c.turns+=turns;
  if(c.turns<STORM_TURNS)return false;
  c.turns=0;c.storm=STORM;
  return true;
}

/** The cup leans off its saucer the way it pours. */
export const pourOffset=(c:Coffee)=>Math.sign(c.tilt)*c.lifted*c.shape.lift*.9;

/** Wet coffee fades into the grain. Returns true while there is anything left to dry. */
export function dryCoffee(c:Coffee,seconds:number){
  let drying=false;
  for(const d of c.drops){
    if(d.y>0||d.age<1.3||d.wet===0)continue;
    d.wet=Math.max(0,(d.wet??1)-seconds/DRYING);drying=c.dirty=true;
  }
  return drying;
}

/** Keep the drawing inside the rim while the milk carries it around. */
export function stirCoffee(c:Coffee,dx:number,dz:number){
  const f=c.foam;
  // Stirring mixes the milk in for good, even when the surface stops moving.
  f.mixed=Math.min(1,f.mixed+.36*Math.hypot(dx,dz));
  f.x+=dx;f.z+=dz;
  const limit=Math.max(1,Math.hypot(f.x,f.z)/.28);
  f.x/=limit;f.z/=limit;
  f.spin=Math.max(-4,Math.min(4,f.spin+dx*5+(f.x*dz-f.z*dx)*9));
  c.vx+=dx*.53;c.vz+=dz*.53;
}

/** A moving base pushes wet coffee ahead of it and leaves a thinner wake.
 * Sample along each sweep so even a fast mouse flick catches the spill. */
export function disturbCoffee(c:Coffee,world:DeskWorld,scale:number){
  let moved=false;
  for(const body of world.values()){
    const x=body.x*scale,z=body.z*scale,prev=c.tracked.get(body);
    if(!prev){c.tracked.set(body,{x,z});continue;}
    const dx=x-prev.x,dz=z-prev.z,len=Math.hypot(dx,dz);
    if(len<.0001)continue;
    for(const d of c.drops){
      if(d.y>0||(d.wet??1)<.25)continue;
      const t=Math.max(0,Math.min(1,((d.x-prev.x)*dx+(d.z-prev.z)*dz)/(len*len)));
      const u=(d.x-prev.x-t*dx)/(scale*body.halfX+d.r),v=(d.z-prev.z-t*dz)/(scale*body.halfZ+d.r);
      if(Math.abs(u)>1||Math.abs(v)>1)continue;
      const drag=.23+Math.min(.64,d.r*16),impulse=Math.min(1.3,len*10);
      d.x+=dx*drag*(1-.7*t);d.z+=dz*drag*(1-.7*t);
      d.vx=impulse*(dx/len+u*.7);d.vz=impulse*(dz/len+v*.7);
      d.trailX=d.vx*.08;d.trailZ=d.vz*.08;
      d.age=Math.min(d.age,.25);moved=c.dirty=true;
    }
    prev.x=x;prev.z=z;
  }
  return moved;
}

const smooth=(t:number)=>{const u=Math.max(0,Math.min(1,t));return u*u*(3-2*u);};
const saucerCaught=(c:Coffee)=>c.shape.saucer>0&&c.drops.some(d=>d.r<=0);

export function advanceCoffee(c:Coffee, seconds:number, x:number,z:number,vx:number,vz:number) {
  function noise(){c.seed=(Math.imul(1664525,c.seed)+1013904223)>>>0;return c.seed/4294967296;}
  const dt=Math.min(.06,seconds);
  const count=Math.max(1,Math.ceil(dt*120)),h=dt/count;
  for(let i=0;i<count;i++){
    c.time+=h;
    c.vx+=(-120*c.x-5.6*c.vx)*h;
    c.vz+=(-120*c.z-5.6*c.vz)*h;
    c.x+=c.vx*h;c.z+=c.vz*h;
    const f=c.foam;
    f.vx+=(-14*f.x-4*f.vx+4*c.x+2*Math.sin(c.tilt))*h;
    f.vz+=(-14*f.z-4*f.vz+4*c.z)*h;
    f.x+=f.vx*h;f.z+=f.vz*h;
    f.spin+=(-6*f.angle-3*f.spin+1.6*(c.vx*c.z-c.vz*c.x)+1.5*c.tilt)*h;
    f.angle+=f.spin*h;
    f.mixed=Math.min(1,f.mixed+h*(.82*Math.abs(c.tilt)+.6*Math.max(0,Math.hypot(c.x,c.z)-.12)));
    c.pour=Math.max(0,c.pour-h);
    if(c.storm)c.storm=Math.max(0,c.storm-h);
    if(c.filling){
      c.filling=Math.max(0,c.filling-h);
      // The pot arrives, pours for the middle of the animation, then leaves.
      const poured=smooth((REFILL-c.filling-.62)/1.3);
      c.level=Math.max(c.level,CUP_BOTTOM+(FULL-CUP_BOTTOM)*poured);
      if(poured>0){c.heat=1;c.vx+=.05*Math.sin(c.time*19)*h*60*(1-poured);}
      c.foam.mixed*=Math.exp(-6*h);
    }
    // A less full mug needs to tip further before the liquid reaches the lip.
    const lean=c.direction*(.77+(FULL-c.level)*1.15)*Math.sin(Math.PI*c.pour/1.1)**2,{width,height,saucer,rest,lift}=c.shape;
    // A tall cup has to go further over to bring the same slope to its lip.
    c.tilt=width===height?lean:Math.atan(Math.tan(lean)*height/width);
    // Off the saucer first, then over. It is set back down as the last of the tilt unwinds.
    c.lifted=lift?smooth(Math.min(1.1-c.pour,c.pour)/.2)*(c.pour?1:0):0;
    const sx=c.x+Math.tan(lean),sz=c.z,slope=Math.hypot(sx,sz);
    const overflow=slope*RADIUS+c.level-RIM;
    if(overflow>0 && c.level>CUP_BOTTOM && !c.filling){
      // Old stains make room, so a full desk never stops the cup from emptying.
      if(c.drops.length>=DROPS)c.drops.shift();
      const bead=noise()<.17;
      const a=Math.atan2(sz,sx)+.115*Math.sin(c.time*23)+(noise()-.5)*(bead?1.45:.29), dx=Math.cos(a),dz=Math.sin(a);
      const speed=.33+noise()*(bead?1.35:.44)+Math.min(1,slope),r=bead?.005+noise()*.009:.018+noise()*.017;
      const lip=.254*width*Math.cos(c.tilt)+RIM*height*Math.abs(Math.sin(c.tilt));
      c.drops.push({x:x+dx*lip+pourOffset(c),y:RIM*height*Math.cos(c.tilt)-.074*Math.abs(Math.sin(c.tilt))+rest+c.lifted*lift,z:z+dz*.255*width,
        vx:dx*speed+vx*.44,vy:noise()*(bead?1.25:.38),vz:dz*speed+vz*.44,r,age:0});
      c.level=Math.max(CUP_BOTTOM,c.level-Math.min(.00175,overflow*.033)*(bead?.3:1));
    }
    for(const d of c.drops){
      if(d.y>0){
        d.vy-=12*h;d.x+=d.vx*h;d.z+=d.vz*h;d.y+=d.vy*h;
        if(saucer&&d.y<.045&&Math.hypot(d.x-x,d.z-z)<saucer){
          // Slops and drips gather in the saucer instead of on the desk.
          c.pooled=Math.min(1,c.pooled+d.r*d.r*42);d.r=0;continue;
        }
        if(d.y<=0){
          d.y=0;
          // A glancing impact leaves a longer wake than a vertical drop.
          d.trailX=d.vx*.035;d.trailZ=d.vz*.035;
          d.vx*=.22;d.vz*=.22;c.dirty=true;
        }
      }else if(d.age<1.3){
        d.age+=h;const friction=Math.exp(-12*h);
        d.vx*=friction;d.vz*=friction;d.x+=d.vx*h;d.z+=d.vz*h;c.dirty=true;
      }
    }
  }
  if(saucerCaught(c))c.drops=c.drops.filter(d=>d.r>0);
  const f=c.foam;
  return c.pour>0 || c.filling>0 || c.storm>0 || Math.hypot(f.x,f.z,f.angle)>.005 || Math.hypot(f.vx,f.vz,f.spin)>.02 || Math.hypot(c.x,c.z,c.vx,c.vz)>.002 || c.drops.some(d=>d.age<1.3);
}
