/**
 * What "three" means in the browser (see turbopack.resolveAlias in next.config.ts): everything except the
 * WebGL renderer and its shaders, 95 KB compressed that a visitor with WebGPU never runs. The fallback
 * loads them in webglRenderer.ts. Both share this one core, so their classes are the same.
 */
// @ts-expect-error The package exports no types for its own parts; TypeScript reads "three" itself.
export * from "../../node_modules/three/build/three.core.js";

/** Fiber names this class, and only reaches it when no renderer was given. */
export class WebGLRenderer { constructor() { throw new Error("Load webglRenderer.ts for WebGL"); } }
