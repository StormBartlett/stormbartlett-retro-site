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
  const map=new THREE.DataTexture(rgba,N,N);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  function paint(drops:Drop[],bounds:DeskRect,scale:number,plane:THREE.Mesh){
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
    for(const d of drops){
      if(d.y>0)continue;
      x0=Math.min(x0,d.x-.24);x1=Math.max(x1,d.x+.24);
      z0=Math.min(z0,d.z-.24);z1=Math.max(z1,d.z+.24);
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
      const r=d.r*(1.45+3.25*(1-Math.exp(-6*d.age)));
      // Smaller beads trail off into fine flecks. Distort each footprint in
      // desk coordinates, keeping the contours stable as the plane expands.
      const radius=r*Math.min(1,d.r/.019);
      const a=(d.x-x0)/dx,b=(z1-d.z)/dz,rx=Math.max(1.5,radius/dx),rz=Math.max(1.5,radius/dz);
      for(let j=Math.max(0,Math.floor(b-rz));j<Math.min(N,b+rz);j++){
        for(let i=Math.max(0,Math.floor(a-rx));i<Math.min(N,a+rx);i++){
          const u=(i+.5-a)/rx,v=(j+.5-b)/rz;
          const q=1-u*u-v*v+.23*noise(37*(x0+i*dx),37*(z1-j*dz));
          if(q>0)field[j*N+i]+=q*q;
        }
      }
    }
    for(let k=0;k<field.length;k++){
      const depth=field[k];if(depth<.055)continue;
      const x=x0+(k%N)*dx,z=z1-Math.floor(k/N)*dz;
      const swirl=noise(8*x,8*z)*.8+noise(23*x,23*z)*.57+noise(74*x,74*z)*.39;
      const wet=depth*(1+.32*swirl+.23*noise(137*x,137*z));
      const edge=Math.exp(-wet*1.6),cream=Math.max(0,swirl-.59)*Math.exp(-wet*.42);
      const slopeX=(field[k+1]??0)-(field[k-1]??0);
      const slopeZ=(field[k+N]??0)-(field[k-N]??0);
      const shine=Math.min(1,Math.max(0,2.4*slopeZ+2*slopeX))*edge;
      const at=k*4;
      rgba[at]=Math.min(255,61+90*edge+7*swirl+65*cream+122*shine);
      rgba[at+1]=Math.min(255,28+58*edge+6*swirl+60*cream+116*shine);
      rgba[at+2]=Math.min(255,15+28*edge+3*swirl+47*cream+105*shine);
      rgba[at+3]=Math.min(239,Math.max(0,(wet-.075)*1250));
    }
    map.needsUpdate=true;
  }
  return {map,paint};
}
