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
 * nearby splashes join, with a thin caramel edge and a milky brown core.
 * As it dries the film sinks into the grain and leaves its rim behind. */
export function makeSpill(){
  const N=256,field=new Float32Array(N*N),damp=new Float32Array(N*N),rgba=new Uint8Array(N*N*4);
  const blur=new Float32Array(N*N),height=new Float32Array(N*N),waves=new Float32Array(N*N);
  const pigment=new Uint8Array(rgba.length);
  const eye=new THREE.Vector3(),lastEye=new THREE.Vector3();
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
    plane.position.set((x0+x1)/2,.0015,(z0+z1)/2);
    plane.scale.set(w,h,1);
    field.fill(0);damp.fill(0);pigment.fill(0);waves.fill(0);
    let rippleCount=0;
    for(let index=drops.length-1;index>=0;index--){
      const d=drops[index];
      if(d.y>0)continue;
      // Let a splash overshoot, retract and leave a thin tail in the direction
      // it arrived from. Spread the same volume over a larger contact patch.
      const spread=1-Math.exp(-7*d.age)*Math.cos(10*d.age);
      const r=Math.max(1.6*Math.max(dx,dz),d.r*(1.5+3.15*spread)*Math.min(1,d.r/.015));
      const tx=d.trailX??0,tz=d.trailZ??0,speed=Math.hypot(tx,tz);
      const cos=speed?tx/speed:1,sin=speed?tz/speed:0;
      const stretch=1+Math.min(1.35,speed/r)*(.24+.76*Math.exp(-5*d.age));
      const length=r*stretch,width=r/Math.sqrt(stretch);
      const volume=720*d.r**3/(length*width),wet=d.wet??1;
      const a=(d.x-x0)/dx,b=(z1-d.z)/dz;
      // Impact ripples travel across the neighbouring film and die away.
      if(d.age<.52&&d.r>.023&&rippleCount<6){
        rippleCount++;
        const radius=.58*d.age, extent=radius+.065;
        const amplitude=.0018*Math.exp(-6*d.age);
        for(let j=Math.max(0,Math.floor(b-extent/dz));j<Math.min(N,b+extent/dz);j++){
          for(let i=Math.max(0,Math.floor(a-extent/dx));i<Math.min(N,a+extent/dx);i++){
            const delta=Math.sqrt(((i-a)*dx)**2+((j-b)*dz)**2)-radius;
            if(Math.abs(delta)<.065)waves[j*N+i]+=amplitude*Math.cos(delta*85)*Math.exp(-delta*delta*880);
          }
        }
      }
      const rx=length*1.2/dx,rz=length*1.2/dz;
      for(let j=Math.max(0,Math.floor(b-rz));j<Math.min(N,b+rz);j++){
        for(let i=Math.max(0,Math.floor(a-rx));i<Math.min(N,a+rx);i++){
          const x=(i+.5-a)*dx,z=(b-j-.5)*dz;
          const u=(x*cos+z*sin)/length,v=(z*cos-x*sin)/width;
          const q=1-u*u-v*v*(1-.48*u);
          if(q>0){const at=j*N+i,poured=volume*q*q;field[at]+=poured;damp[at]+=poured*wet;}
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
      // How much of what landed here has yet to dry.
      damp[k]=field[k]>.0001?damp[k]/field[k]:damp[k-1]>0&&damp[k-1]<=1?damp[k-1]:damp[k-N]??0;
      const x=x0+(k%N)*dx,z=z1-Math.floor(k/N)*dz;
      // The contact line pins unevenly in the grain, especially in shallow areas.
      const wet=depth*(1+.55*noise(x*12,z*12)+.19*noise(x*35,z*35));
      field[k]=wet;
      height[k]=(.009+Math.max(-.004,Math.min(.004,waves[k])))*(1-Math.exp(-Math.max(0,wet-.024)*7))*Math.min(1,damp[k]*1.6);
    }
    for(let k=0;k<field.length;k++){
      const wet=field[k];if(wet<=.024)continue;
      const x=x0+(k%N)*dx,z=z1-Math.floor(k/N)*dz;
      const swirl=noise(6*x,6*z)+.46*noise(21*x,21*z)+.16*noise(85*x,85*z);
      const edge=Math.exp(-wet*2.5),cream=Math.max(0,swirl-.5)*Math.exp(-wet*.28);
      const w=Math.min(1,damp[k]),dry=1-w;
      // Coffee carries its solids outwards as it evaporates: a hard dark line just inside the
      // contact line, a second faint tidemark, and little in between.
      const rim=Math.exp(-(((wet-.062)/.04)**2)),tide=.3*Math.exp(-(((wet-.34)/.11)**2)),stain=Math.min(1,rim*1.15+tide+.36+.12*swirl);
      // Absorption increases with depth. Leave the grain visible through thin coffee.
      const at=k*4,fresh=(1-Math.exp(-(wet-.024)*21))*(150+92*(1-edge));
      pigment[at]=w*(88+48*edge+9*swirl+40*cream)+dry*(58-26*rim);
      pigment[at+1]=w*(56+35*edge+7*swirl+34*cream)+dry*(29-15*rim);
      pigment[at+2]=w*(35+23*edge+5*swirl+26*cream)+dry*(13-7*rim);
      pigment[at+3]=Math.min(248,fresh*w+dry*Math.max(0,stain)*214*Math.min(1,(wet-.024)*40));
    }
    // Displace the wet surface itself. Normals face the same studio lights as
    // the mug so reflections follow the camera even after the simulation sleeps.
    const geometry=plane.geometry,position=geometry.getAttribute("position"),uv=geometry.getAttribute("uv");
    for(let i=0;i<position.count;i++){
      const x=Math.round(uv.getX(i)*(N-1)),y=Math.round(uv.getY(i)*(N-1));
      position.setZ(i,height[y*N+x]);
    }
    position.needsUpdate=true;
    geometry.computeVertexNormals();
    lastEye.setScalar(Infinity);
  }

  // Reflect a long window and its mullions on the meniscus. Cache the
  // pigment separately so an orbit never needs to re-simulate the liquid.
  function reflect(plane:THREE.Mesh,camera:THREE.Camera){
    if(!plane.visible)return;
    plane.getWorldPosition(eye).sub(camera.position).normalize();
    if(eye.distanceToSquared(lastEye)<.00001)return;
    lastEye.copy(eye);
    const dx=plane.scale.x/N,dz=plane.scale.y/N;
    rgba.set(pigment);
    for(let k=0;k<field.length;k++){
      const at=k*4;
      if(!pigment[at+3])continue;
      const nx=((k%N?height[k-1]:0)-(k%N===N-1?0:height[k+1]))/(2*dx);
      const nz=((height[k+N]??0)-(height[k-N]??0))/(2*dz);
      const dot=2*(nx*eye.x+eye.y+nz*eye.z)/(1+nx*nx+nz*nz);
      const rx=eye.x-dot*nx,ry=eye.y-dot;
      const band=Math.exp(-((ry-.61)**2)*160);
      const window=band*(1-THREE.MathUtils.smoothstep(Math.abs(rx+.12),.36,.52));
      // The flat of the puddle only takes a sheen. The bent rim is what catches the window.
      const light=Math.min(1,damp[k]*1.4)*(.1+.9*THREE.MathUtils.smoothstep(nx*nx+nz*nz,.002,.05))*window*(.23+.77*THREE.MathUtils.smoothstep(Math.abs(rx+.16),.014,.052));
      rgba[at]=Math.min(255,pigment[at]+light*168);
      rgba[at+1]=Math.min(255,pigment[at+1]+light*183);
      rgba[at+2]=Math.min(255,pigment[at+2]+light*201);
      rgba[at+3]=Math.min(255,pigment[at+3]+light*95);
    }
    map.needsUpdate=true;
  }
  return {map,paint,reflect};
}
