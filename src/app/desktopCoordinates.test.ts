import {afterEach,describe,expect,it} from "vitest";
import {noteLoose,settleIcons,windowReach} from "./desktopCoordinates";

describe("settleIcons",()=>{
  const area={width:800,height:572};
  it("leaves a tidy layout untouched",()=>{
    const icons=[{id:"a",x:40,y:60},{id:"b",x:160,y:60}];
    expect(settleIcons(icons,area)).toBe(icons);
  });
  it("pulls clipped icons inside and separates overlapping ones",()=>{
    const icons=[{id:"calc",x:230,y:130},{id:"paint",x:240,y:140},{id:"games",x:1180,y:120},{id:"projects",x:1190,y:125}];
    const out=settleIcons(icons,area,[{x:250,y:230}]);
    expect(out[0]).toBe(icons[0]);
    for(const icon of out){expect(icon.x).toBeGreaterThanOrEqual(8);expect(icon.x).toBeLessThanOrEqual(800-96-8);expect(icon.y).toBeLessThanOrEqual(572-96-8);}
    const points=[...out,{x:250,y:230}];
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)expect(Math.abs(points[i].x-points[j].x)>=76.8||Math.abs(points[i].y-points[j].y)>=76.8).toBe(true);
  });
});

describe("windows round the 2029 panel",()=>{
  afterEach(()=>{delete document.documentElement.dataset.era;document.body.innerHTML="";});
  const size=(node:Element,box:Record<string,number>)=>{for(const [key,value] of Object.entries(box))Object.defineProperty(node,key,{value,configurable:true});};
  it("may go anywhere on the page there, and stay on the desktop everywhere else",()=>{
    document.body.innerHTML='<div class="model-screen-content"><main class="desktop"></main></div>';
    const plane=document.querySelector<HTMLElement>(".desktop")!;size(plane,{clientWidth:900,clientHeight:400});
    // The panel hangs 300 px from the left and 190 px from the top of the page.
    const metrics={clientToLocal:(x:number,y:number)=>({x:x-300,y:y-190})};
    document.documentElement.dataset.era="rgb";expect(windowReach(plane,metrics)).toEqual({left:0,top:0,right:900,bottom:400,free:false});
    document.documentElement.dataset.era="spatial";expect(windowReach(plane,metrics)).toEqual({left:-300,top:-190,right:Math.max(900,innerWidth-300),bottom:Math.max(400,innerHeight-190),free:true});
  });
  it("tell the desktop only while one of them hangs over its edge",()=>{
    document.body.innerHTML='<main class="desktop"><section class="window"></section></main>';
    const plane=document.querySelector<HTMLElement>(".desktop")!,win=plane.firstElementChild!;size(plane,{clientWidth:900,clientHeight:400});
    size(win,{offsetLeft:10,offsetTop:10,offsetWidth:300,offsetHeight:200});noteLoose(plane);expect(plane.hasAttribute("data-loose")).toBe(false);
    size(win,{offsetLeft:700});noteLoose(plane);expect(plane.hasAttribute("data-loose")).toBe(true);
    win.setAttribute("data-min","");noteLoose(plane);expect(plane.hasAttribute("data-loose")).toBe(false);
  });
});
