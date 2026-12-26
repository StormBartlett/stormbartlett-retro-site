import * as THREE from "three";
import {makeSpill} from "./coffeeSpill";
import {describe,it,expect} from "vitest";
import {freshCoffee,advanceCoffee,coolCoffee,countTurn,disturbCoffee,dryCoffee,isEmpty,refillCoffee,stirCoffee,turnSpoon,COOLING,CUP_BOTTOM,DRYING,FULL,STORM_TURNS} from "./coffee";
import {artFor,LATTE_ARTS,makeFoam,pourArt} from "./coffeeFoam";
import {CUPS,cupWalls,restSpoon,saucerTop,spoonGeometry,type CupKind} from "./coffeeCups";
import {makeSteam} from "./coffeeSteam";

describe("coffee",()=>{
  it("leaves a stationary cup full and damps a gentle movement",()=>{
    const c=freshCoffee();c.vx=.25;
    for(let i=0;i<300;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops).toHaveLength(0);expect(c.x).toBeCloseTo(0,4);
  });
  it("carries the stencil with the milk, then settles without pouring",()=>{
    const c=freshCoffee();
    stirCoffee(c,.21,-.09);
    expect(c.foam.x).toBeGreaterThan(0);
    expect(c.foam.z).toBeLessThan(0);
    expect(advanceCoffee(c,1/60,0,0,0,0)).toBe(true);
    expect(c.foam.angle).toBeGreaterThan(0);
    for(let i=0;i<300;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops).toHaveLength(0);
    expect(advanceCoffee(c,1/60,0,0,0,0)).toBe(false);
    expect(c.foam.x).toBeCloseTo(0,3);
    expect(c.foam.mixed).toBeGreaterThan(0);
    expect(freshCoffee().foam.mixed).toBe(0);
  });
  it("gives drops a trailing edge along their impact velocity",()=>{
    const c=freshCoffee();c.pour=1.1;c.direction=-1;
    for(let i=0;i<90;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops.some(d=>d.y===0&&(d.trailX??0)<0)).toBe(true);
  });
  it("pours from the rim, falls under gravity and settles on the desk",()=>{
    const c=freshCoffee();c.pour=1.1;
    for(let i=0;i<25;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops.some(d=>d.y>0)).toBe(true);
    for(let i=0;i<180;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.level).toBeLessThan(.39);expect(c.drops.every(d=>d.y===0 && d.x>0)).toBe(true);
    expect(advanceCoffee(c,.016,0,0,0,0)).toBe(false);
  });
  it("lowers the level on successive pours without draining past the base",()=>{
    const c=freshCoffee();c.direction=-1;
    for(let i=0;i<3;i++){
      const before=c.level;c.pour=1.1;
      for(let j=0;j<180;j++)advanceCoffee(c,1/60,0,0,0,0);
      expect(c.level).toBeLessThan(before);
      expect(c.level).toBeGreaterThanOrEqual(CUP_BOTTOM);
    }
    expect(c.drops.every(d=>d.x<0)).toBe(true);
  });
  it("catches a fast sweep across a puddle and leaves airborne drops alone",()=>{
    const c=freshCoffee(),mouse={x:-1,z:0,halfX:.14,halfZ:.22};
    const world=new Map([["mouse",mouse]]);
    const drop={x:0,z:0,y:0,vx:0,vz:0,vy:0,r:.02,age:2};
    c.drops.push(drop,{...drop,y:.2},{...drop,z:.6});
    expect(disturbCoffee(c,world,1)).toBe(false);
    mouse.x=1;
    expect(disturbCoffee(c,world,1)).toBe(true);
    expect(drop.vx).toBeGreaterThan(0);
    expect(c.drops.slice(1).every(d=>d.x===0)).toBe(true);
    expect(disturbCoffee(c,world,1)).toBe(false);
  });
  it("gives the spill depth and moves the reflection only when the view changes",()=>{
    const spill=makeSpill(),camera=new THREE.PerspectiveCamera();
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1,32,32),new THREE.MeshStandardMaterial());
    spill.paint([{x:0,y:0,z:0,vx:0,vy:0,vz:0,r:.03,age:2}],{minX:-1,maxX:1,minZ:-1,maxZ:1},1,mesh);
    const p=mesh.geometry.getAttribute("position");
    expect(p.getZ(16*33+16)).toBeGreaterThan(.005);
    expect(p.getZ(0)).toBe(0);
    camera.position.set(0,4,5);
    spill.reflect(mesh,camera);
    const pixels=spill.map.image.data!;
    const version=spill.map.version,original=pixels.slice();
    spill.reflect(mesh,camera);
    expect(spill.map.version).toBe(version);
    camera.position.set(3,1,4);
    spill.reflect(mesh,camera);
    expect(original.some((v,i)=>v!==pixels[i])).toBe(true);
    mesh.geometry.dispose();mesh.material.dispose();spill.map.dispose();
  });
  it("bounds the particle count during repeated knocks",()=>{
    const c=freshCoffee();
    for(let i=0;i<300;i++){c.vx=6;advanceCoffee(c,.04,0,0,0,0);}
    expect(c.drops.length).toBeGreaterThan(0);expect(c.drops.length).toBeLessThanOrEqual(420);expect(c.level).toBeGreaterThanOrEqual(.068);
  });
  it("cools on the wall clock and is heated again only by a refill",()=>{
    const c=freshCoffee();
    expect(coolCoffee(c,COOLING/2)).toBeCloseTo(.5);
    expect(refillCoffee(c)).toBe(false);
    expect(coolCoffee(c,COOLING)).toBe(0);
    c.level=CUP_BOTTOM;
    expect(refillCoffee(c)).toBe(true);
    expect(refillCoffee(c)).toBe(false);
    for(let i=0;i<300;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.level).toBeCloseTo(FULL);expect(c.heat).toBe(1);expect(c.fills).toBe(1);expect(c.drops).toHaveLength(0);
    expect(advanceCoffee(c,1/60,0,0,0,0)).toBe(false);
  });
  it("can always be emptied, however stained the desk already is",()=>{
    const c=freshCoffee();
    for(let fill=0;fill<3;fill++){
      for(let i=0;i<8&&!isEmpty(c);i++){c.pour=1.1;for(let j=0;j<120;j++)advanceCoffee(c,1/60,0,0,0,0);}
      expect(isEmpty(c)).toBe(true);expect(c.drops.length).toBeLessThanOrEqual(420);
      refillCoffee(c);for(let j=0;j<200;j++)advanceCoffee(c,1/60,0,0,0,0);
    }
  });
  it("catches slops in the saucer, but lifts clear of it to pour",()=>{
    const c=freshCoffee(CUPS.mug.shape);
    c.vx=4.8;for(let i=0;i<240;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.pooled).toBeGreaterThan(0);
    expect(c.drops.every(d=>d.y===0&&Math.hypot(d.x,d.z)>=CUPS.mug.shape.saucer-.01)).toBe(true);
    c.drops=[];c.pour=1.1;let highest=0;
    for(let i=0;i<180;i++){advanceCoffee(c,1/60,0,0,0,0);highest=Math.max(highest,c.lifted);}
    expect(highest).toBe(1);expect(c.lifted).toBe(0);expect(c.drops.length).toBeGreaterThan(20);
  });
  it("brews a storm after ten turns anywhere in the cup, and not from scrubbing",()=>{
    const c=freshCoffee();let brewed=0;
    for(let i=0;i<4000;i++)if(turnSpoon(c,(i%20<10?1:-1)*.05,0))brewed++;
    expect(brewed).toBe(0);
    for(let i=0;i<=(STORM_TURNS+1)*40;i++){const a=i/40*Math.PI*2;if(turnSpoon(c,.05*Math.cos(a),.05*Math.sin(a)))brewed++;}
    expect(brewed).toBe(1);expect(c.storm).toBeGreaterThan(0);
    // One storm at a time, and it blows itself out.
    expect(countTurn(c,99)).toBe(false);
    for(let i=0;i<600;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.storm).toBe(0);
  });
  it("dries wet coffee to a stain that nothing can push",()=>{
    const c=freshCoffee(),mouse={x:-1,z:0,halfX:.14,halfZ:.22},world=new Map([["mouse",mouse]]);
    c.drops.push({x:0,z:0,y:0,vx:0,vz:0,vy:0,r:.03,age:2});
    expect(dryCoffee(c,DRYING/2)).toBe(true);expect(c.drops[0].wet).toBeCloseTo(.5);
    dryCoffee(c,DRYING);expect(dryCoffee(c,1)).toBe(false);
    disturbCoffee(c,world,1);mouse.x=1;
    expect(disturbCoffee(c,world,1)).toBe(false);
    const spill=makeSpill(),mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1,32,32),new THREE.MeshStandardMaterial());
    spill.paint(c.drops,{minX:-1,maxX:1,minZ:-1,maxZ:1},1,mesh);spill.reflect(mesh,new THREE.PerspectiveCamera());
    const pixels=spill.map.image.data!,alpha=(x:number)=>pixels[(128*256+x)*4+3];
    // Flat on the wood, with the rim darker than the middle.
    expect(mesh.geometry.getAttribute("position").getZ(16*33+16)).toBe(0);
    expect(alpha(128)).toBeGreaterThan(20);
    expect(Math.max(...Array.from({length:256},(_,x)=>alpha(x)))).toBeGreaterThan(alpha(128)*1.3);
    mesh.geometry.dispose();mesh.material.dispose();spill.map.dispose();
  });
  it("moves the milk where the spoon went, keeps nearly all of it, then goes to sleep",()=>{
    const foam=makeFoam("rosetta"),total=()=>{let sum=0;for(let z=-.95;z<.96;z+=.05)for(let x=-.95;x<.96;x+=.05)sum+=foam.thickness(x,z);return sum;};
    foam.shade({storm:0,flash:0,body:1});
    const before=total(),image=(foam.map.image.data as Uint8Array).slice();
    const change=(x:number,z:number)=>{const at=(Math.floor((z+1)*160)*320+Math.floor((x+1)*160))*4,now=foam.map.image.data!;return Math.abs(now[at]-image[at])+Math.abs(now[at+1]-image[at+1]);};
    expect(foam.step(1/60)).toBe(false);
    foam.stir(.5,0,0,5);for(let i=0;i<20;i++)foam.step(1/60);
    foam.shade({storm:0,flash:0,body:1});
    let near=0,far=0;for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){near+=change(.7+i*.03,j*.05);far+=change(-.7+i*.03,j*.05);}
    expect(near).toBeGreaterThan(far*2);
    expect(Math.abs(total()-before)/before).toBeLessThan(.08);
    let steps=0;while(foam.step(1/60)&&steps<2000)steps++;
    expect(steps).toBeLessThan(600);
    foam.map.dispose();
  });
  it("ends a long stir the colour of the coffee it started with, not white",()=>{
    const foam=makeFoam("heart"),mean=()=>{let sum=0,n=0;for(let z=-.9;z<.91;z+=.05)for(let x=-.9;x<.91;x+=.05)if(Math.hypot(x,z)<.9){sum+=foam.thickness(x,z);n++;}return sum/n;};
    const before=mean();
    for(let i=0;i<500;i++){const a=i/9;foam.stir(.5*Math.cos(a),.5*Math.sin(a),-3*Math.sin(a),3*Math.cos(a));foam.step(1/60);}
    expect(Math.abs(mean()-before)).toBeLessThan(.08);
    foam.map.dispose();
  });
  it("pours a different picture on each refill: white milk on brown crema, clear of the wall",()=>{
    expect(artFor(0)).toBe("rosetta");expect(new Set(LATTE_ARTS.map((_,i)=>artFor(i))).size).toBe(LATTE_ARTS.length);expect(artFor(LATTE_ARTS.length)).toBe("rosetta");
    for(const art of LATTE_ARTS){
      const foam=new Float32Array(320*320);pourArt(art,foam);
      let milk=0,all=0;
      for(let k=0;k<foam.length;k++){
        const r=Math.hypot(k%320-159.5,Math.floor(k/320)-159.5)/160;
        if(r<.95){all++;if(foam[k]>.85)milk++;}
        if(r>.93&&r<.98)expect(foam[k]).toBeLessThan(.5);
      }
      expect(milk/all).toBeGreaterThan(.12);expect(milk/all).toBeLessThan(.5);
    }
  });
  it("keeps every cup about 9 cm across by its own computer's measure",()=>{
    // Centimetres to a world unit: the Mac's keyboard and the laptop are drawn oversized, the rest are 25.
    const cm:Record<CupKind,number>={diner:14.5,paper:15,mug:25,glass:25};
    for(const kind of Object.keys(CUPS) as CupKind[]){
      const {shape,size,outer}=CUPS[kind],across=2*Math.max(...outer.map(([r])=>r))*shape.width*size*cm[kind];
      expect(across,kind).toBeGreaterThan(8);expect(across,kind).toBeLessThan(10.6);
      if(shape.saucer)expect(2*shape.saucer*size*cm[kind]).toBeCloseTo(kind==="mug"?16:14,0);
    }
  });
  it("lays the spoon on the saucer: touching it, and never through it",()=>{
    const spoon=spoonGeometry(),ground=(x:number,z:number)=>saucerTop(Math.hypot(x,z)),rest=restSpoon(spoon,-.3,.195,.42,ground);
    const p=spoon.getAttribute("position"),v=new THREE.Vector3();let least=Infinity;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyQuaternion(rest.quaternion).add(rest.position);
      const under=ground(v.x,v.z);if(under>-Infinity)least=Math.min(least,v.y-under);
    }
    expect(least).toBeGreaterThan(-.002);expect(least).toBeLessThan(.004);spoon.dispose();
  });
  it("paints steam with plain alpha that is gone before any edge of its sheet",()=>{
    const steam=makeSteam(),right=new THREE.Vector3(1,0,0),{width,height}=steam.map.image,pixels=steam.map.image.data as Uint8Array;
    const alpha=(x:number,y:number)=>pixels[(y*width+x)*4+3];
    let most=0;
    for(let t=0;t<12;t+=.4){
      steam.update(t,0,0,0,.2,1,right);
      for(let x=0;x<width;x++){expect(alpha(x,height-1)).toBeLessThan(2);most=Math.max(most,alpha(x,Math.floor(height*.3)));}
      for(let y=0;y<height;y++){expect(alpha(0,y)).toBeLessThan(12);expect(alpha(width-1,y)).toBeLessThan(12);}
    }
    expect(most).toBeGreaterThan(20);
    // One colour throughout: only the alpha may change, or it shows where the page is behind it.
    for(let k=0;k<pixels.length;k+=4)expect(pixels[k]).toBe(pixels[0]);
    steam.dispose();
  });
  it.each(Object.keys(CUPS) as CupKind[])("holds the coffee inside the wall of the %s cup",kind=>{
    const {inside,outside}=cupWalls(kind);
    for(let y=CUP_BOTTOM+.03;y<.41;y+=.02){expect(inside(y)).toBeGreaterThan(.1);expect(outside(y)-inside(y)).toBeGreaterThan(.002);}
  });
});
