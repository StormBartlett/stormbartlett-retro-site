import type * as THREE from "three";

/** Work done at once while preparing: short enough to leave every frame on time. */
const SLICE_MS = 5;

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
    // Let go of the scene first: three.js disposes it during the switch to WebGL.
    bridge?.dispose();
    bridge = undefined;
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
    // Textures upload in the bridge, with prepare() or when the first mesh referencing them is submitted.
    initTexture() {},
    /** Uploads a hidden computer a few milliseconds at a time, so that showing it later costs nothing. */
    async prepare(root: THREE.Object3D) {
      await ready;
      const work = bridge?.warm(root);
      try {
        while (work && !stopped) {
          const until = performance.now() + SLICE_MS;
          let done: boolean | undefined;
          do done = work.next().done; while (!done && performance.now() < until);
          if (done) return;
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      } catch (error) { fail(error); }
    },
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

/**
 * The same rule for the WebGL fallback: additive light must not raise the canvas's alpha, or steam and
 * glows darken the page behind the desk. Three.js has no setting for it short of a custom blend on
 * every material, so this changes the one call it makes for AdditiveBlending.
 */
export function lightOverPage(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const separate = gl.blendFuncSeparate.bind(gl);
  gl.blendFuncSeparate = (srcRGB, dstRGB, srcAlpha, dstAlpha) =>
    separate(srcRGB, dstRGB, srcRGB === gl.SRC_ALPHA && dstRGB === gl.ONE && dstAlpha === gl.ONE ? gl.ZERO : srcAlpha, dstAlpha);
}
