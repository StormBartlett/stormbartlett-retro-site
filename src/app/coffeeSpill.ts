import * as THREE from "three";
import type { DeskRect } from "./deskPhysics";
import type { Drop } from "./coffee";

// Anchor the marbling to the desk so it stays still when the puddle bounds change.
function hash(x:number,z:number){
  let n=Math.imul(x,374761393)+Math.imul(z,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/2147483648-1;
}
function noise(x:number,z:number){
  const i=Math.floor(x),j=Math.floor(z);
  const u=x-i,v=z-j,a=u*u*(3-2*u),b=v*v*(3-2*v);
  return (1-b)*((1-a)*hash(i,j)+a*hash(i+1,j))+b*((1-a)*hash(i,j+1)+a*hash(i+1,j+1));
}

/** Deposit volume into a smooth thickness field. A shared contour makes
 * nearby splashes join, with a thin caramel edge and an espresso core. */
export function makeSpill(){
  const N=256,field=new Float32Array(N*N),rgba=new Uint8Array(N*N*4);
  const blur=new Float32Array(N*N),height=new Float32Array(N*N);
  const map=new THREE.DataTexture(rgba,N,N);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  function paint(drops:Drop[],bounds:DeskRect,scale:number,plane:THREE.Mesh){
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(const d of drops){
      if(d.y>0)continue;
      x0=Math.min(x0,d.x-.32);x1=Math.max(x1,d.x+.32);
      z0=Math.min(z0,d.z-.32);z1=Math.max(z1,d.z+.32);
    }
    x0=Math.max(x0,bounds.minX*scale);x1=Math.min(x1,bounds.maxX*scale);
    z0=Math.max(z0,bounds.minZ*scale);z1=Math.min(z1,bounds.maxZ*scale);
    plane.visible=x1>x0&&z1>z0;
    if(!plane.visible)return;
    const w=x1-x0,h=z1-z0,dx=w/N,dz=h/N;
    plane.position.set((x0+x1)/2,.006,(z0+z1)/2);
    plane.scale.set(w,h,1);
    field.fill(0);rgba.fill(0);
    for(const d of drops){
      if(d.y>0)continue;
      // Let a splash overshoot, retract and leave a thin tail in the direction
      // it arrived from. Spread the same volume over a larger contact patch.
      const spread=1-Math.exp(-7*d.age)*Math.cos(10*d.age);
      const r=Math.max(1.6*Math.max(dx,dz),d.r*(1.5+3.15*spread)*Math.min(1,d.r/.015));
      const tx=d.trailX??0,tz=d.trailZ??0,speed=Math.hypot(tx,tz);
      const cos=speed?tx/speed:1,sin=speed?tz/speed:0;
      const stretch=1+Math.min(1.35,speed/r)*(.24+.76*Math.exp(-5*d.age));
      const length=r*stretch,width=r/Math.sqrt(stretch);
      const volume=720*d.r**3/(length*width);
      const a=(d.x-x0)/dx,b=(z1-d.z)/dz;
      const rx=length*1.2/dx,rz=length*1.2/dz;
      for(let j=Math.max(0,Math.floor(b-rz));j<Math.min(N,b+rz);j++){
        for(let i=Math.max(0,Math.floor(a-rx));i<Math.min(N,a+rx);i++){
          const x=(i+.5-a)*dx,z=(b-j-.5)*dz;
          const u=(x*cos+z*sin)/length,v=(z*cos-x*sin)/width;
          const q=1-u*u-v*v*(1-.48*u);
          if(q>0)field[j*N+i]+=volume*q*q;
        }
      }
    }
    // Filter thickness before shading. A bounded height keeps overlapping
    // drops flat in the middle, with a rounded meniscus at the contact line.
    for(let k=0;k<field.length;k++){
      const i=k%N;
      blur[k]=(field[k]*2+(i?field[k-1]:0)+(i===N-1?0:field[k+1]))*.25;
    }
    for(let k=0;k<field.length;k++){
      const depth=(blur[k]*2+(blur[k-N]??0)+(blur[k+N]??0))*.25;
      if(depth<.018){height[k]=0;field[k]=0;continue;}
      const x=x0+(k%N)*dx,z=z1-Math.floor(k/N)*dz;
      // The contact line pins unevenly in the grain, especially in shallow areas.
      const wet=depth*(1+.55*noise(x*12,z*12)+.19*noise(x*35,z*35));
      field[k]=wet;
      height[k]=.0065*(1-Math.exp(-Math.max(0,wet-.024)*4));
    }
    for(let k=0;k<field.length;k++){
      const wet=field[k];if(wet<=.024)continue;
      const x=x0+(k%N)*dx,z=z1-Math.floor(k/N)*dz;
      const swirl=noise(6*x,6*z)+.46*noise(21*x,21*z)+.16*noise(85*x,85*z);
      const edge=Math.exp(-wet*2.5),cream=Math.max(0,swirl-.5)*Math.exp(-wet*.28);
      // Estimate the normal from neighbouring heights. Reflect a long, soft
      // studio strip on one side, breaking the highlight along the wet rim.
      const nx=((k%N?height[k-1]:0)-(k%N===N-1?0:height[k+1]))/(2*dx);
      const nz=((height[k+N]??0)-(height[k-N]??0))/(2*dz);
      const strip=(nx+.095)**2*32+(nz+.17+.04*swirl)**2*145;
      const light=Math.exp(-strip)*(.82+.18*swirl);
      const shade=Math.max(0,nx+nz)*48;
      const at=k*4;
      rgba[at]=THREE.MathUtils.clamp(59+43*edge+13*swirl+45*cream+148*light-shade,0,255);
      rgba[at+1]=THREE.MathUtils.clamp(29+24*edge+9*swirl+43*cream+153*light-shade,0,255);
      rgba[at+2]=THREE.MathUtils.clamp(17+11*edge+6*swirl+30*cream+157*light-shade,0,255);
      rgba[at+3]=Math.min(248,(1-Math.exp(-wet*6))*205+44*light+36*(1-edge));
    }
    map.needsUpdate=true;
  }
  return {map,paint};
}
