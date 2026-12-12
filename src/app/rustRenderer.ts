import type * as THREE from "three";

/**
 * Fiber only needs the render, size and lifetime hooks. The Rust renderer owns
 * the one and only graphics context on this canvas, including its depth buffers.
 */
export function rustRenderer(domElement: HTMLCanvasElement, failed: (reason: unknown) => void) {
  let dpr = 1, stopped = false;
  type Bridge = Awaited<ReturnType<typeof import("./gpuBridge").createGpuBridge>>;
  let bridge: Bridge | undefined;
  function fail(error: unknown) {
    if (stopped) return;
    stopped = true;
    queueMicrotask(()=>failed(error));
  }
  const ready = import("./gpuBridge").then(({ createGpuBridge }) => {
    if (!("gpu" in navigator)) throw new Error("WebGPU is unavailable on this browser or origin");
    return createGpuBridge(domElement);
  }).then(result => {
    if (stopped) result.dispose();
    else bridge = result;
  }).catch(fail);
  const timeout = window.setTimeout(()=>fail(new Error("WebGPU startup timed out")),15000);
  void ready.then(()=>clearTimeout(timeout));

  return {
    domElement,
    isRustRenderer: true,
    shadowMap: { autoUpdate:false, needsUpdate:true },
    setPixelRatio(value: number) { dpr = value; },
    getPixelRatio: () => dpr,
    getDrawingBufferSize: (v:THREE.Vector2) => v.set(domElement.width,domElement.height),
    setSize(width:number,height:number,style:boolean) {
      const w = Math.max(1,Math.floor(width*dpr)), h = Math.max(1,Math.floor(height*dpr));
      if(domElement.width!==w) domElement.width=w;
      if(domElement.height!==h) domElement.height=h;
      if(style) {
        domElement.style.width=width+"px";
        domElement.style.height=height+"px";
      }
    },
    compileAsync: () => ready,
    // Textures upload in the bridge when the first mesh referencing them is submitted.
    initTexture() {},
    render(scene:THREE.Scene,camera:THREE.Camera) {
      if(stopped || !bridge)return;
      try {
        camera.updateMatrixWorld();
        bridge.render(scene,camera,performance.now() / 1000);
      } catch(error) { fail(error); }
    },
    forceContextLoss() {
      stopped=true;
      clearTimeout(timeout);
      bridge?.dispose();
      bridge=undefined;
    },
  };
}
