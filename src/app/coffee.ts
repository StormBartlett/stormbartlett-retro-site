/** Local coordinates in cup units. The two surface slopes respond to acceleration,
 * then decay as a damped gravity wave. Integrate in short steps even on a slow GPU. */
export type Drop = {x:number;y:number;z:number;vx:number;vy:number;vz:number;r:number;age:number};
export function freshCoffee(){
  return {x:0,z:0,vx:0,vz:0,level:.391,time:0,tilt:0,pour:0,drops:[] as Drop[],seed:17};
}
export type Coffee=ReturnType<typeof freshCoffee>;
export function advanceCoffee(c:Coffee, seconds:number, x:number,z:number,vx:number,vz:number) {
  function noise(){c.seed=(Math.imul(1664525,c.seed)+1013904223)>>>0;return c.seed/4294967296;}
  const dt=Math.min(.06,seconds);
  const count=Math.max(1,Math.ceil(dt*120)),h=dt/count;
  for(let i=0;i<count;i++){
    c.time+=h;
    c.vx+=(-125*c.x-5.2*c.vx)*h;
    c.vz+=(-125*c.z-5.2*c.vz)*h;
    c.x+=c.vx*h;c.z+=c.vz*h;
    c.pour=Math.max(0,c.pour-h);
    c.tilt=.93*Math.sin(Math.PI*c.pour/1.1)**2;
    const sx=c.x+Math.sin(c.tilt),sz=c.z, slope=Math.hypot(sx,sz);
    const overflow=slope*.247+c.level-.423;
    if(overflow>0 && c.level>.20 && c.drops.length<160){
      const bead=noise()<.18;
      const a=Math.atan2(sz,sx)+(noise()-.5)*(bead?1.52:.43), dx=Math.cos(a),dz=Math.sin(a);
      const speed=.37+noise()*(bead?1.8:.48)+Math.min(1.3,slope),r=bead?.009+noise()*.009:.02+noise()*.021;
      const lip=.262*Math.cos(c.tilt)+.43*Math.sin(c.tilt);
      c.drops.push({x:x+dx*lip,y:.43*Math.cos(c.tilt)-.097*Math.sin(c.tilt),z:z+dz*.262,
        vx:dx*speed+vx*.52,vy:noise()*(bead?1.65:.54)+.08,vz:dz*speed+vz*.52,r,age:0});
      c.level-=Math.min(.003,overflow*.045);
    }
    for(const d of c.drops){
      if(d.y>0){
        d.vy-=12*h;d.x+=d.vx*h;d.z+=d.vz*h;d.y+=d.vy*h;
        if(d.y<=0){d.y=0;d.vx*=.19;d.vz*=.19;}
      }else if(d.age<1.5){
        d.age+=h;const friction=Math.exp(-15*h);
        d.vx*=friction;d.vz*=friction;d.x+=d.vx*h;d.z+=d.vz*h;
      }
    }
  }
  return c.pour>0 || Math.hypot(c.x,c.z,c.vx,c.vz)>.002 || c.drops.some(d=>d.age<1.5);
}
