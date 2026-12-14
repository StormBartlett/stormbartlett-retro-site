import type { DeskBody, DeskWorld } from "./deskPhysics";

/** Coordinates on the desk, in world units relative to the rig's origin. */
export type Drop = {x:number;y:number;z:number;vx:number;vy:number;vz:number;r:number;age:number;trailX?:number;trailZ?:number};
export const CUP_BOTTOM=.068, RIM=.43, RADIUS=.236;
export function freshCoffee(){
  return {x:0,z:0,vx:0,vz:0,level:.399,time:0,tilt:0,pour:0,direction:1,drops:[] as Drop[],seed:17,
    foam:{x:0,z:0,vx:0,vz:0,angle:0,spin:0,mixed:0},tracked:new Map<DeskBody,{x:number;z:number}>(),dirty:false};
}
export type Coffee=ReturnType<typeof freshCoffee>;

/** Keep the cocoa inside the rim while the milk carries it around. */
export function stirCoffee(c:Coffee,dx:number,dz:number){
  const f=c.foam;
  // Stirring mixes cocoa permanently, even when the surface stops moving.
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
      if(d.y>0)continue;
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
    // A less full mug needs to tip further before the liquid reaches the lip.
    c.tilt=c.direction*(.77+(.399-c.level)*1.15)*Math.sin(Math.PI*c.pour/1.1)**2;
    const sx=c.x+Math.tan(c.tilt),sz=c.z,slope=Math.hypot(sx,sz);
    const overflow=slope*RADIUS+c.level-RIM;
    if(overflow>0 && c.level>CUP_BOTTOM && c.drops.length<420){
      const bead=noise()<.17;
      const a=Math.atan2(sz,sx)+.115*Math.sin(c.time*23)+(noise()-.5)*(bead?1.45:.29), dx=Math.cos(a),dz=Math.sin(a);
      const speed=.33+noise()*(bead?1.35:.44)+Math.min(1,slope),r=bead?.005+noise()*.009:.018+noise()*.017;
      const lip=.254*Math.cos(c.tilt)+RIM*Math.abs(Math.sin(c.tilt));
      c.drops.push({x:x+dx*lip,y:RIM*Math.cos(c.tilt)-.074*Math.abs(Math.sin(c.tilt)),z:z+dz*.255,
        vx:dx*speed+vx*.44,vy:noise()*(bead?1.25:.38),vz:dz*speed+vz*.44,r,age:0});
      c.level=Math.max(CUP_BOTTOM,c.level-Math.min(.00175,overflow*.033)*(bead?.3:1));
    }
    for(const d of c.drops){
      if(d.y>0){
        d.vy-=12*h;d.x+=d.vx*h;d.z+=d.vz*h;d.y+=d.vy*h;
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
  const f=c.foam;
  return c.pour>0 || Math.hypot(f.x,f.z,f.angle)>.005 || Math.hypot(f.vx,f.vz,f.spin)>.02 || Math.hypot(c.x,c.z,c.vx,c.vz)>.002 || c.drops.some(d=>d.age<1.3);
}
