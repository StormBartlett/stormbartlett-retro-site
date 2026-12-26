import type * as THREE from "three";
// @ts-expect-error The real renderer, not the "three" of the page (threeCore.ts).
import * as webgl from "../../node_modules/three/build/three.module.js";
import { lightOverPage } from "./rustRenderer";

const { WebGLRenderer, PMREMGenerator } = webgl as unknown as typeof import("three");
export type WebGLDeskRenderer = THREE.WebGLRenderer & { reflections: () => THREE.PMREMGenerator };

/** The fallback for browsers without WebGPU. */
export function webglRenderer(options: THREE.WebGLRendererParameters): WebGLDeskRenderer {
  const gl = new WebGLRenderer(options);
  // Asking whether a program linked makes the page wait for the GPU, on the first frame that uses it.
  gl.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  lightOverPage(gl.getContext());
  // Three's own version trips over a material that is disposed while its program links (a cup that is
  // poured anew, a rig that is left at once), and then never answers.
  gl.compileAsync = (scene, camera, target) => {
    const waiting = gl.compile(scene, camera, target ?? null), { properties } = gl as unknown as { properties: { get(material: THREE.Material): { currentProgram?: { program?: WebGLProgram; isReady(): boolean } } } };
    return new Promise(resolve => {
      const check = () => {
        for (const material of waiting) {
          const { currentProgram } = properties.get(material);
          if (!currentProgram?.program || currentProgram.isReady()) waiting.delete(material);
        }
        if (waiting.size) setTimeout(check, 10); else resolve(scene);
      };
      check();
    });
  };
  return Object.assign(gl, { reflections: () => new PMREMGenerator(gl) });
}
