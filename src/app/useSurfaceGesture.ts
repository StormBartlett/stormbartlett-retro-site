import * as React from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { reportInteraction } from "./RetroHardware";

/** A swipe or tap on a small surface, independent of moving the object below it. */
export function useSurfaceGesture(interaction:(active:boolean)=>void) {
  const cancel=React.useRef<(()=>void)|null>(null);
  React.useEffect(()=>()=>cancel.current?.(),[]);
  return (down:ThreeEvent<PointerEvent>,move:(dx:number,dy:number,precise:boolean)=>void,tap:()=>void)=>{
    down.stopPropagation();
    if(cancel.current || down.button!==0)return;
    const id=down.pointerId;
    const target=down.target as unknown as Element;
    const threshold=down.pointerType==="touch"?6:3;
    let x=down.clientX,y=down.clientY,dragged=false;
    const travel=(event:PointerEvent)=>{
      if(event.pointerId!==id)return;
      const dx=event.clientX-x,dy=event.clientY-y;
      if(!dragged&&Math.hypot(dx,dy)<threshold)return;
      dragged=true;x=event.clientX;y=event.clientY;
      if(dx||dy)move(dx,dy,event.shiftKey);
    };
    const listeners=new AbortController();
    const stop=()=>{
      listeners.abort();cancel.current=null;
      try{target.releasePointerCapture(id);}catch{/* Already released by the browser. */}
      reportInteraction(interaction,false);
    };
    const end=(event:PointerEvent)=>{
      if(event.pointerId!==id)return;
      if(event.type==="pointerup")travel(event);
      stop();
      if(!dragged&&event.type==="pointerup")tap();
    };
    cancel.current=stop;
    reportInteraction(interaction,true);
    try{target.setPointerCapture(id);}catch{/* Window events also cover uncaptured drags. */}
    const options={signal:listeners.signal};
    window.addEventListener("pointermove",travel,options);
    window.addEventListener("pointerup",end,options);
    window.addEventListener("pointercancel",end,options);
    window.addEventListener("lostpointercapture",end,options);
    window.addEventListener("blur",stop,options);
    window.addEventListener("storm-hardware-cancel",stop,options);
  };
}
