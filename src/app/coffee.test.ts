import {describe,it,expect} from "vitest";
import {freshCoffee,advanceCoffee} from "./coffee";

describe("coffee",()=>{
  it("leaves a stationary cup full and damps a gentle movement",()=>{
    const c=freshCoffee();c.vx=.25;
    for(let i=0;i<300;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops).toHaveLength(0);expect(c.x).toBeCloseTo(0,4);
  });
  it("pours from the rim, falls under gravity and settles on the desk",()=>{
    const c=freshCoffee();c.pour=1.1;
    for(let i=0;i<25;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.drops.some(d=>d.y>0)).toBe(true);
    for(let i=0;i<180;i++)advanceCoffee(c,1/60,0,0,0,0);
    expect(c.level).toBeLessThan(.39);expect(c.drops.every(d=>d.y===0 && d.x>0)).toBe(true);
    expect(advanceCoffee(c,.016,0,0,0,0)).toBe(false);
  });
  it("bounds the particle count during repeated knocks",()=>{
    const c=freshCoffee();
    for(let i=0;i<300;i++){c.vx=6;advanceCoffee(c,.04,0,0,0,0);}
    expect(c.drops.length).toBeGreaterThan(0);expect(c.drops.length).toBeLessThanOrEqual(160);expect(c.level).toBeGreaterThan(.19);
  });
});
