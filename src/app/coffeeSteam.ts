import * as THREE from "three";

/**
 * Steam as one soft sheet that always faces the viewer. The picture on it does not depend on where the
 * viewer stands: cut from the volume along the sheet, it changed shape with every step of the camera and
 * seemed to boil. Every row left the cup a moment earlier than the one below it: move the cup and the
 * plume bends after it.
 *
 * It scatters light and does not emit it, so it is painted with plain "over" alpha. Additive light
 * looked right on the oak and burnt to neon where the page shows through behind the desk.
 */
const W=84,H=150,ROWS=26,LIFE=3.4,RISE=1.12,CELLS=32,MASK=CELLS-1;
/** Half width of the sheet, in cup radii: the same all the way up. Rows of different widths make trapezoids, and a
 * picture stretched over those two triangles at a time gets a kink at every row. */
const WIDE=2.5;
/** The picture drifts slowly, so it needs fewer repaints than the sheet needs placements. */
const PAINT=1/24;
const smoothstep=THREE.MathUtils.smoothstep;

/** Tiling random lattice, read with a soft interpolation. */
function lattice(){
  const cells=new Float32Array(CELLS**3);
  let seed=90210;
  for(let i=0;i<cells.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;cells[i]=seed/4294967296;}
  return (u:number,v:number,w:number)=>{
    // Turned off the lattice's own axes, or the vapour climbs in straight columns.
    const x=.72*u+.36*v-.59*w,y=-.52*u+.85*v-.11*w,z=.46*u+.39*v+.8*w;
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    let a=x-i,b=y-j,c=z-k;a*=a*(3-2*a);b*=b*(3-2*b);c*=c*(3-2*c);
    const x0=i&MASK,x1=(i+1)&MASK,y0=(j&MASK)*CELLS,y1=((j+1)&MASK)*CELLS,z0=(k&MASK)*CELLS*CELLS,z1=((k+1)&MASK)*CELLS*CELLS;
    const p=cells[x0+y0+z0],q=cells[x0+y1+z0],r=cells[x0+y0+z1],s=cells[x0+y1+z1];
    const pq=p+(cells[x1+y0+z0]-p)*a,qq=q+(cells[x1+y1+z0]-q)*a,rq=r+(cells[x1+y0+z1]-r)*a,sq=s+(cells[x1+y1+z1]-s)*a;
    const near=pq+(qq-pq)*b,far=rq+(sq-rq)*b;
    return near+(far-near)*c;
  };
}

export function makeSteam(){
  const geometry=new THREE.BufferGeometry(),index:number[]=[];
  const position=new THREE.BufferAttribute(new Float32Array(ROWS*2*3),3),uv=new Float32Array(ROWS*2*2);
  for(let i=0;i<ROWS;i++){
    uv.set([0,i/(ROWS-1),1,i/(ROWS-1)],i*4);
    if(i<ROWS-1){const k=i*2;index.push(k,k+1,k+2,k+2,k+1,k+3);}
  }
  geometry.setAttribute("position",position);geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  geometry.setAttribute("normal",new THREE.BufferAttribute(new Float32Array(ROWS*2*3).fill(1),3));
  geometry.setIndex(index);

  const rgba=new Uint8Array(W*H*4),map=new THREE.DataTexture(rgba,W,H),noise=lattice();
  for(let i=0;i<rgba.length;i+=4)rgba.set([236,239,243,0],i);
  map.colorSpace=THREE.SRGBColorSpace;map.magFilter=map.minFilter=THREE.LinearFilter;map.needsUpdate=true;

  const trail:{t:number;x:number;z:number}[]=[],spot={x:0,z:0};
  let painted=-1;
  /** Where the cup stood `age` seconds ago. */
  function past(now:number,age:number){
    const at=now-age;
    let i=trail.length-1;
    while(i>0&&trail[i].t>at)i--;
    const a=trail[i],b=trail[Math.min(trail.length-1,i+1)],s=b.t>a.t?THREE.MathUtils.clamp((at-a.t)/(b.t-a.t),0,1):0;
    spot.x=a.x+(b.x-a.x)*s;spot.z=a.z+(b.z-a.z)*s;
  }

  function paint(now:number,strength:number){
    const slow=now*.06;
    for(let j=0,k=3;j<H;j++){
      const h=(j+.5)/H,climb=h*2.5-now*.36;
      // It lifts off the surface with no line, and thins until nothing is left to end. Some breaths are thinner.
      const fade=strength*smoothstep(h,0,.1)*(1-smoothstep(h,.12,1))**1.5*(.68+.5*noise(4.5,climb*.7,slow));
      // The whole plume leans one way and then the other, more the further it is from the cup.
      const centre=h*(1.7*(noise(20.5,climb*.7,slow)-.5)+1.1*(noise(9.5,climb*1.7,slow+5)-.5)),body=.58+.8*h;
      for(let i=0;i<W;i++,k+=4){
        const u=(i+.5)*2/W-1,x=u*WIDE,off=(x-centre)/body;
        // Most of the sheet is clear air.
        if(fade<.002||off*off>2){rgba[k]=0;continue;}
        // Slow air folds the vapour into sheets. Seen edge on they are the bright threads, never thinner than a texel or two.
        const bx=noise(x*1.3+7,climb*1.2,slow)-.5,bz=noise(x*1.3+19,climb*1.2+4,-slow)-.5,bend=.5+1.7*h;
        const ax=x+bx*bend,az=bz*bend,ay=climb+bz*bend*.5;
        const sheet=.76*noise(ax*2.1,ay*.95,az*2.1)+.24*noise(ax*4.2+5,ay*1.8,az*4.2)-.5,thread=Math.exp(-sheet*sheet*62);
        const haze=smoothstep(noise(ax*1.6+3,ay*.8,az*1.6+slow),.25,.85);
        const edge=1-u*u;
        // Thick vapour hides itself, so a dense knot never glares.
        rgba[k]=150*fade*(1-Math.exp(-.85*haze-2.1*thread*(.2+.8*haze)))*Math.max(0,Math.exp(-off*off*2.4)-.0082)*Math.min(1,edge*3);
      }
    }
    map.needsUpdate=true;
  }

  /** `strength` is how hard it steams, 0 to 1; `right` faces the sheet to the camera. */
  function update(now:number,x:number,z:number,base:number,radius:number,strength:number,right:THREE.Vector3){
    if(trail.length&&now-trail[trail.length-1].t>.5)trail.length=0;
    trail.push({t:now,x,z});
    while(trail.length>2&&trail[1].t<now-LIFE)trail.shift();
    for(let i=0;i<ROWS;i++){
      const h=i/(ROWS-1);past(now,h*LIFE);
      const loose=h*h*(3-2*h),left=now-h*LIFE,half=radius*WIDE;
      const cx=spot.x+loose*(.07*Math.sin(left*.7)+.03*Math.sin(left*1.7+2)),cz=spot.z+loose*.05*Math.sin(left*.6+1);
      const y=base+RISE*h;
      position.setXYZ(i*2,cx-right.x*half,y,cz-right.z*half);
      position.setXYZ(i*2+1,cx+right.x*half,y,cz+right.z*half);
    }
    position.needsUpdate=true;
    if(now-painted>=PAINT||now<painted){painted=now;paint(now,strength);}
  }
  return {geometry,map,update,dispose(){geometry.dispose();map.dispose();}};
}
