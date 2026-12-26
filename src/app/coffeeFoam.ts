import * as THREE from "three";

/**
 * The milk on top, as a small fluid: a velocity grid that stirring pushes around, carrying the foam at a
 * finer resolution. Stirring drags the drawing where the pointer went and nowhere else, thins it into
 * streaks and finally mixes it in, which no texture warp does.
 * Everything is on the unit disc: x to the right, z towards the viewer.
 */
const N=320, V=48, SPLAT=.2;

export type LatteArt="rosetta"|"heart"|"tulip";
/** Every refill is poured differently. */
export const LATTE_ARTS:LatteArt[]=["rosetta","heart","tulip"];
export const artFor=(fills:number)=>LATTE_ARTS[fills%LATTE_ARTS.length];

function randomiser(seed:number){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);}
const {smoothstep,clamp}=THREE.MathUtils;
/** 1 inside, 0 outside, over a soft edge. */
const inside=(d:number,soft=.022)=>1-smoothstep(d,-soft,soft);
/** A heart one unit across its lobes, point towards +y: under 1 inside. */
const heart=(x:number,y:number)=>{const h=-y-.62*Math.sqrt(Math.abs(x))+.18;return Math.sqrt(x*x+h*h);};

/**
 * How white the milk is at a point, poured the way a barista does it: laid down in layers, then the
 * jug drawn once through the middle, which pulls every layer towards the near side.
 */
const POUR:Record<LatteArt,(x:number,y:number)=>number>={
  rosetta(x,y){
    const u=Math.abs(x),side=x<0?.97:1.05,t=clamp((y+.72)/1.5,0,1);
    // Leaves sweep up from the stem inside the outline of a fern, full below the middle.
    const wide=(.15+.45*Math.sin(Math.PI*Math.min(1,t*1.02)**1.3)**.7)*side,out=u/wide;
    if(out>1.1&&y>-.2)return 0;
    const phase=(y+.42*u**.75+.95*u*u+.012*Math.sin(x*8+y*5))/(.126+.03*t);
    // Each one swells along its length, is pinched by the stem and comes to a rounded tip.
    const edge=.33-.2*Math.exp(-u*14)+.34*smoothstep(out,.6,1);
    let milk=smoothstep(.5+.5*Math.cos(phase*Math.PI*2),edge-.2,edge+.2)*inside(out-1,.07)*inside(y-.76+.3*u,.05)*inside(-.6-y+u*.5,.04);
    milk=Math.max(milk,inside(u-.008-.012*(1-t),.013)*inside(y-.78,.03)*inside(-.6-y,.03));
    return Math.max(milk*(1-inside(heart(x/.235,(y+.6)/.225)-1,.14)),inside(heart(x/.2,(y+.6)/.19)-1,.12));
  },
  heart(x,y){
    const pull=.1*Math.exp(-((x/.07)**2))*smoothstep(y,-.5,.3),q=heart(x/.66,(y-.02-pull)/.64)-1;
    // Two threads of crema caught between the layers, open at the top.
    const caught=smoothstep(y,-.28,.12),thread=(at:number,w:number)=>Math.exp(-(((q-at)/w)**2))*caught;
    return inside(q,.05)*(1-.62*thread(-.17,.03)-.4*thread(-.34,.03));
  },
  tulip(x,y){
    const drag=y-.09*Math.exp(-((x/.055)**2))-.02*Math.sin(x*5);
    let milk=0;
    // Three layers, each pushed into the one before it, then a heart on top.
    for(const [at,wide,tall] of [[.32,.64,.36],[.06,.57,.32],[-.19,.46,.27]]){
      const shape=(grow:number)=>Math.sqrt((x/(wide+grow))**2+((drag-at)/(tall+grow))**2)-1;
      const hollow=Math.sqrt((x/(wide*.92))**2+((drag-at+tall*.86)/(tall*.98))**2)-1;
      milk=Math.max(milk*(1-inside(shape(.035),.08)),inside(shape(0),.07)*(1-inside(hollow,.08)));
    }
    const top=(grow:number)=>heart(x/(.29+grow),(drag+.47)/(.27+grow))-1;
    return Math.max(milk*(1-inside(top(.045),.12)),inside(top(0),.09));
  },
};

export function pourArt(art:LatteArt,foam:Float32Array){
  const random=randomiser(419),draw=POUR[art],turn=art==="rosetta"?-.2:.13,sin=Math.sin(turn),cos=Math.cos(turn);
  // Nobody pours dead centre, and the surface creeps a little before the foam sets.
  const creep=(a:number,b:number)=>Float32Array.from({length:N},(_,i)=>{const t=(i+.5)*2/N-1;return .012*Math.sin(t*a+1)+.007*Math.sin(t*b);}),alongX=creep(6,19),alongZ=creep(7,17);
  for(let j=0,k=0;j<N;j++)for(let i=0;i<N;i++,k++){
    const x=(i+.5)*2/N-1,z=(j+.5)*2/N-1,r=Math.sqrt(x*x+z*z);
    if(r>1.02){foam[k]=0;continue;}
    const wx=x+alongZ[j],wz=z+alongX[i];
    const milk=r>.9?0:draw((cos*wx-sin*wz-.02)/.93,(sin*wx+cos*wz-.015)/.93);
    const mottle=.03*Math.sin(x*5+z*3+alongZ[j]*70)+.022*Math.sin(x*13-z*11)+(random()-.5)*.026;
    // Crema: hazel in the middle, darker where it has gathered at the wall.
    const crema=.45+mottle-.09*smoothstep(r,.6,.9)-.13*smoothstep(r,.88,.99);
    foam[k]=Math.max(.06,crema+(.98-crema+(random()-.5)*.02)*milk);
  }
  // Microfoam: pinholes, and a few larger bubbles that have drifted to the wall.
  for(let b=0;b<260;b++){
    const a=random()*7,wall=b<46,r=wall?.86+random()*.11:.93*Math.sqrt(random()),size=wall?1.3+random()**3*2:1;
    const cx=(1+r*Math.cos(a))*N/2,cy=(1+r*Math.sin(a))*N/2,depth=wall?.7:.3;
    for(let j=Math.floor(cy-size-1);j<=cy+size+1;j++)for(let i=Math.floor(cx-size-1);i<=cx+size+1;i++){
      if(i<0||j<0||i>=N||j>=N)continue;
      const d=Math.hypot(i-cx,j-cy)/size,k=j*N+i;
      if(d<1.25&&foam[k]>.05)foam[k]=clamp(foam[k]+(d<.72?-.16:.09*(1.25-d))*depth,.06,1.04);
    }
  }
}

export type FoamLook={
  /** 0 milky, 1 a thunderhead in slate grey. */
  storm:number;
  /** Scales the foam's thickness: 0 black coffee, 1 the milk as poured. */
  body:number;
  /** Lightning, 0 to 1. */
  flash:number;
};
type Rgb=[number,number,number];
const mix=(a:Rgb,b:Rgb,t:number):Rgb=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
// Straight sRGB, thin film to thick foam. The first stop is what shows as the foam runs out.
const MILK:[number,Rgb][]=[[0,[52,24,11]],[.16,[86,46,25]],[.32,[121,74,44]],[.5,[149,99,62]],[.7,[205,163,122]],[.88,[240,217,182]],[1,[249,237,216]]];
const CLOUD:[number,Rgb][]=[[0,[15,17,24]],[.2,[30,33,42]],[.42,[57,61,72]],[.62,[104,108,119]],[.82,[163,167,176]],[1,[228,231,237]]];
function ramp(stops:[number,Rgb][],t:number):Rgb{
  for(let i=1;i<stops.length;i++)if(t<=stops[i][0]){
    const [a,from]=stops[i-1],[b,to]=stops[i];return mix(from,to,(t-a)/(b-a));
  }
  return stops[stops.length-1][1];
}

export function makeFoam(first:LatteArt="rosetta"){
  let foam=new Float32Array(N*N),foam2=new Float32Array(N*N);
  let u=new Float32Array(V*V),w=new Float32Array(V*V),u2=new Float32Array(V*V),w2=new Float32Array(V*V);
  const p=new Float32Array(V*V),div=new Float32Array(V*V),cup=new Uint8Array(V*V),swirl=new Float32Array(V*V);
  const rgba=new Uint8Array(N*N*4),lut=new Uint8Array(256*4),bolts:[number,number][][]=[];
  // Only the cells on the disc are ever touched, a fifth fewer than the square. A thread of coffee
  // shows at the wall, where the foam curls up to meet it.
  const cells=new Uint32Array(N*N),thin=new Float32Array(N*N);
  let count=0;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=i+.5-N/2,y=j+.5-N/2,r=Math.sqrt(x*x+y*y);
    if(r<N/2+1){thin[count]=1-smoothstep(r*2/N,.965,.997);cells[count++]=j*N+i;}
  }
  const disc=cells.subarray(0,count),taper=thin.subarray(0,count);
  for(let i=0;i<rgba.length;i+=4)rgba.set([86,46,25,0],i);
  for(let j=0;j<V;j++)for(let i=0;i<V;i++){
    const r=Math.hypot(i+.5-V/2,j+.5-V/2)/(V/2);
    cup[j*V+i]=r<.985?1:0;swirl[j*V+i]=r;
  }
  const map=new THREE.DataTexture(rgba,N,N);
  map.colorSpace=THREE.SRGBColorSpace;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=8;
  let speed=0,milk=0,short=0,wake=0,side=1;
  const curl=new Float32Array(V*V);
  const amount=()=>{let sum=0;for(let q=0;q<disc.length;q++)sum+=foam[disc[q]];return sum/disc.length;};
  const reset=(art:LatteArt)=>{pourArt(art,foam);milk=amount();short=0;u.fill(0);w.fill(0);speed=0;};
  reset(first);

  /** Pushes the milk at a point; the velocity is in disc radii per second. */
  function stir(x:number,z:number,vx:number,vz:number,size=SPLAT){
    for(let j=0,k=0;j<V;j++)for(let i=0;i<V;i++,k++){
      if(!cup[k])continue;
      const dx=(i+.5)*2/V-1-x,dz=(j+.5)*2/V-1-z,a=Math.exp(-(dx*dx+dz*dz)/(size*size));
      if(a<.01)continue;
      u[k]+=(vx-u[k])*a;w[k]+=(vz-w[k])*a;
    }
    const pace=Math.hypot(vx,vz);
    speed=Math.max(speed,pace);
    // What stirs it sheds eddies, one side and then the other. They are what tears a drawing apart.
    wake+=pace;
    if(wake>9&&pace>1){wake=0;side=-side;eddy(x-vz/pace*size*side,z+vx/pace*size*side,side*Math.min(4.2,pace*.8),size*1.15);}
  }
  function eddy(x:number,z:number,turn:number,size:number){
    for(let j=0,k=0;j<V;j++)for(let i=0;i<V;i++,k++){
      if(!cup[k])continue;
      const dx=((i+.5)*2/V-1-x)/size,dz=((j+.5)*2/V-1-z)/size,a=turn*Math.exp(-dx*dx-dz*dz);
      u[k]-=a*dz;w[k]+=a*dx;
    }
  }
  /** Bands of thick and thin milk, for the storm to wind up: ten turns have mixed the drawing away. */
  function churn(){
    for(let q=0;q<disc.length;q++){
      const k=disc[q],x=(k%N+.5)*2/N-1,z=(((k/N)|0)+.5)*2/N-1,r=Math.sqrt(x*x+z*z);
      foam[k]=clamp(foam[k]+.2*Math.sin(2*Math.atan2(z,x)+r*7+Math.sin(x*6+z*4))*(1-r*r)*smoothstep(r,0,.25),.06,1);
    }
    milk=amount();speed=Math.max(speed,.02);
  }
  /** Spins the whole cup, faster in the middle. */
  function twist(rate:number){
    for(let j=0,k=0;j<V;j++)for(let i=0;i<V;i++,k++)if(cup[k]){
      const r=swirl[k],a=rate*Math.exp(-r*r*2.6)*(1-r*r);
      u[k]-=a*((j+.5)*2/V-1);w[k]+=a*((i+.5)*2/V-1);
    }
    speed=Math.max(speed,Math.abs(rate)*.3);
  }

  function flow(dt:number){
    // Carry the current along itself, then let the milk's own thickness slow it.
    // Slow milk sets sooner, so a stir coasts for a while and still comes to rest.
    const fade=Math.exp(-(.7+.3/(speed+.15))*dt),grip=4.5*dt*Math.min(1,speed*1.5),step=dt*V/2;
    speed=0;
    for(let j=0,k=0;j<V;j++)for(let i=0;i<V;i++,k++){
      if(!cup[k]){u2[k]=w2[k]=0;continue;}
      const x=Math.max(0,Math.min(V-1.001,i-u[k]*step)),y=Math.max(0,Math.min(V-1.001,j-w[k]*step));
      const a=x|0,b=y|0,s=x-a,t=y-b,n=b*V+a;
      u2[k]=((u[n]*(1-s)+u[n+1]*s)*(1-t)+(u[n+V]*(1-s)+u[n+V+1]*s)*t)*fade;
      w2[k]=((w[n]*(1-s)+w[n+1]*s)*(1-t)+(w[n+V]*(1-s)+w[n+V+1]*s)*t)*fade;
    }
    [u,u2]=[u2,u];[w,w2]=[w2,w];
    // The coarse grid wipes small eddies out. Push back along their edges, so they keep curling.
    for(let j=1;j<V-1;j++)for(let i=1;i<V-1;i++){const k=j*V+i;curl[k]=cup[k]?.5*(w[k+1]-w[k-1]-u[k+V]+u[k-V]):0;}
    for(let j=2;j<V-2;j++)for(let i=2;i<V-2;i++){
      const k=j*V+i;if(!cup[k])continue;
      const gx=Math.abs(curl[k+1])-Math.abs(curl[k-1]),gz=Math.abs(curl[k+V])-Math.abs(curl[k-V]),push=grip*curl[k]/(Math.hypot(gx,gz)+.02);
      u[k]+=gz*push;w[k]-=gx*push;
    }
    // Milk cannot pile up: push the current back to one that only swirls.
    p.fill(0);
    for(let j=1;j<V-1;j++)for(let i=1;i<V-1;i++){const k=j*V+i;div[k]=cup[k]?-.5*(u[k+1]-u[k-1]+w[k+V]-w[k-V]):0;}
    for(let pass=0;pass<14;pass++)for(let j=1;j<V-1;j++)for(let i=1;i<V-1;i++){
      const k=j*V+i;if(!cup[k])continue;
      const at=p[k];
      p[k]=(div[k]+(cup[k-1]?p[k-1]:at)+(cup[k+1]?p[k+1]:at)+(cup[k-V]?p[k-V]:at)+(cup[k+V]?p[k+V]:at))/4;
    }
    for(let j=1;j<V-1;j++)for(let i=1;i<V-1;i++){
      const k=j*V+i;if(!cup[k])continue;
      const at=p[k];
      u[k]-=.5*((cup[k+1]?p[k+1]:at)-(cup[k-1]?p[k-1]:at));
      w[k]-=.5*((cup[k+V]?p[k+V]:at)-(cup[k-V]?p[k-V]:at));
      speed=Math.max(speed,Math.abs(u[k]),Math.abs(w[k]));
    }
  }

  function carry(dt:number){
    const step=dt*N/2,ratio=V/N;
    let sum=0;
    for(let q=0;q<disc.length;q++){
      const k=disc[q],i=k%N,j=(k/N)|0;
      const gx=Math.max(0,Math.min(V-1.001,(i+.5)*ratio-.5)),gy=Math.max(0,Math.min(V-1.001,(j+.5)*ratio-.5));
      const a=gx|0,b=gy|0,s=gx-a,t=gy-b,n=b*V+a;
      const c00=(1-s)*(1-t),c10=s*(1-t),c01=(1-s)*t,c11=s*t;
      const vx=u[n]*c00+u[n+1]*c10+u[n+V]*c01+u[n+V+1]*c11,vy=w[n]*c00+w[n+1]*c10+w[n+V]*c01+w[n+V+1]*c11;
      // Still milk is copied, not resampled, so a drawing nobody has touched stays sharp.
      if(vx*vx+vy*vy<.0001){sum+=foam2[k]=foam[k];continue;}
      let x=i-vx*step,y=j-vy*step;
      const ox=x+.5-N/2,oy=y+.5-N/2,o=Math.hypot(ox,oy),edge=N/2-1.5;
      if(o>edge){x=N/2-.5+ox*edge/o;y=N/2-.5+oy*edge/o;}
      const ia=x|0,ib=y|0,fs=x-ia,ft=y-ib,m=ib*N+ia;
      const d00=(1-fs)*(1-ft),d10=fs*(1-ft),d01=(1-fs)*ft,d11=fs*ft;
      sum+=foam2[k]=foam[m]*d00+foam[m+1]*d10+foam[m+N]*d01+foam[m+N+1]*d11+short;
    }
    [foam,foam2]=[foam2,foam];
    // Sampling backwards makes a little milk every step. Take it out again, or a long stir ends white.
    short=clamp(milk-sum/disc.length,-.02,.02);
  }

  /** Advances the milk. Returns false once it is still, and costs nothing until it is stirred again. */
  function step(seconds:number){
    if(speed<.012){if(speed){speed=0;u.fill(0);w.fill(0);}return false;}
    const dt=Math.min(.034,seconds);
    flow(dt);carry(dt);
    return true;
  }

  /** Jagged forks across the cloud, in disc units. */
  function strike(random:()=>number){
    bolts.length=0;
    const a=random()*Math.PI*2;
    let x=Math.cos(a)*.78,z=Math.sin(a)*.78,heading=a+Math.PI+(random()-.5)*.7;
    const trunk:[number,number][]=[[x,z]];
    for(let i=0;i<11;i++){
      const turn=heading+(random()-.5)*1.7;
      x+=Math.cos(turn)*.13;z+=Math.sin(turn)*.13;heading+=(random()-.5)*.3;
      if(Math.hypot(x,z)>.86)break;
      trunk.push([x,z]);
      if(i>1&&random()<.34){
        const fork:[number,number][]=[[x,z]];let fx=x,fz=z;const fa=turn+(random()<.5?-1:1)*(.6+random()*.5);
        for(let f=0;f<3;f++){fx+=Math.cos(fa+(random()-.5))*.085;fz+=Math.sin(fa+(random()-.5))*.085;fork.push([fx,fz]);}
        bolts.push(fork);
      }
    }
    bolts.push(trunk);
  }

  function shade({storm,body,flash}:FoamLook){
    for(let i=0;i<256;i++){
      const t=i/255,colour=mix(ramp(MILK,t),ramp(CLOUD,t),storm);
      lut[i*4]=colour[0];lut[i*4+1]=colour[1];lut[i*4+2]=colour[2];
      // Foam thins to nothing before the wall. The coffee's own surface is the mesh below.
      lut[i*4+3]=255*smoothstep(t,.05,.3);
    }
        for(let q=0;q<disc.length;q++){
      const k=disc[q],at=k*4,f=foam[k]*body,n=((f>1?255:f*255)|0)*4;
      rgba[at]=lut[n];rgba[at+1]=lut[n+1];rgba[at+2]=lut[n+2];
      rgba[at+3]=lut[n+3]*taper[q];
    }
    if(flash>0)for(const [b,path] of bolts.entries())for(let s=1;s<path.length;s++){
      const [x0,z0]=path[s-1],[x1,z1]=path[s],count=Math.ceil(Math.hypot(x1-x0,z1-z0)*N*.6),width=b===bolts.length-1?3.4:2;
      for(let i=0;i<=count;i++){
        const cx=(1+x0+(x1-x0)*i/count)*N/2,cz=(1+z0+(z1-z0)*i/count)*N/2;
        for(let dj=-4;dj<=4;dj++)for(let di=-4;di<=4;di++){
          const x=Math.round(cx)+di,y=Math.round(cz)+dj;
          if(x<0||y<0||x>=N||y>=N)continue;
          const light=flash*Math.exp(-((x-cx)**2+(y-cz)**2)/width),at=(y*N+x)*4;
          if(light<.04)continue;
          rgba[at]+=(236-rgba[at])*light;rgba[at+1]+=(246-rgba[at+1])*light;rgba[at+2]+=(255-rgba[at+2])*light;
          rgba[at+3]=Math.max(rgba[at+3],255*light);
        }
      }
    }
    map.needsUpdate=true;
  }

  return {map,reset,stir,churn,twist,step,strike,shade,
    /** Foam thickness at a point of the disc, for the surface's relief. */
    thickness(x:number,z:number){
      const i=Math.max(0,Math.min(N-1,((x+1)*N/2)|0)),j=Math.max(0,Math.min(N-1,((z+1)*N/2)|0));
      return foam[j*N+i];
    },
    get moving(){return speed>=.012;}};
}
export type Foam=ReturnType<typeof makeFoam>;
