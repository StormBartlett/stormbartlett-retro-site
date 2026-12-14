import * as THREE from "three";
import {makeSpill} from "./coffeeSpill";
import {describe,it,expect} from "vitest";
import {freshCoffee,advanceCoffee,disturbCoffee,stirCoffee,CUP_BOTTOM} from "./coffee";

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
});
