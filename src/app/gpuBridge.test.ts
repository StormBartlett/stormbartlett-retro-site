import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { GLTFLoader, MeshoptDecoder } from "three-stdlib";
import { GpuBridge } from "./gpuBridge";
import { mergeStaticMeshes, prepareFanRotors } from "./hardwareScene";

function fixture() {
  const canvas = document.createElement("canvas");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  const api = {
    resize: vi.fn(), mesh: vi.fn(), texture: vi.fn(), canvas: vi.fn(), bitmap: vi.fn(), remove_mesh: vi.fn(), remove_texture: vi.fn(),
    draw: vi.fn<(camera: Float32Array, instances: Float32Array) => void>(), free: vi.fn(),
  };
  const bridge = new GpuBridge(canvas, api);
  const render = () => {
    bridge.render(scene, camera, 4.25);
    return api.draw.mock.lastCall![1];
  };
  return { canvas, scene, camera, api, bridge, render };
}

describe("Rust WebGPU desk packets", () => {
  it("uploads once, packs world-space keycaps, and updates just the moving vertices", () => {
    const { canvas, scene, camera, api, render } = fixture();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshStandardMaterial({ emissive: new THREE.Color(.25,.5,1), emissiveIntensity: 2 });
    material.userData.stormReveal = { value: .5 };
    const keys = new THREE.InstancedMesh(geometry, material, 2);
    keys.castShadow = true;
    keys.position.set(2, 3, 4);
    keys.setMatrixAt(1, new THREE.Matrix4().makeTranslation(3, 0, 0));
    keys.setColorAt(1, new THREE.Color(.5, 1, .25));
    scene.add(keys);
    const frame = render();
    expect(frame.length).toBe(64);
    expect([...frame.slice(12, 15)]).toEqual([2, 3, 4]);
    expect([...frame.slice(44, 48)]).toEqual([5, 3, 4, 1]);
    expect([...frame.slice(48, 55)]).toEqual([.5, 1, .25, 1, .5, 1, 2]);
    expect(frame[25]).toBe(frame[57]);
    expect(frame[28]).toBe(.5);
    const packedCamera = api.draw.mock.lastCall![0];
    expect([...packedCamera.slice(16)]).toEqual([0, 0, 10, 4.25]);
    expect(packedCamera.slice(0, 16)).toEqual(new Float32Array(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
    ));
    keys.setMatrixAt(1, new THREE.Matrix4().makeTranslation(3, -.5, 0));
    expect(render()[45]).toBe(2.5);
    expect(api.mesh).toHaveBeenCalledTimes(1);
    expect(api.resize).toHaveBeenCalledTimes(1);
    canvas.width = 920;
    geometry.attributes.position.setY(0, 5);
    geometry.attributes.position.needsUpdate = true;
    render();
    expect(api.resize).toHaveBeenLastCalledWith(920, canvas.height);
    expect(api.mesh).toHaveBeenCalledTimes(2);
    expect(api.mesh.mock.lastCall![1][1]).toBe(5);
    expect(api.mesh.mock.lastCall![1].length).toBe(11 * geometry.attributes.position.count);
    // The triangles are already there, and a moved vertex moves the shadow.
    expect(api.mesh.mock.lastCall![2]).toHaveLength(0);
    expect(api.mesh.mock.lastCall![3]).toBe(true);
    geometry.attributes.uv.needsUpdate = true;
    render();
    expect(api.mesh.mock.lastCall![3]).toBe(false);
    geometry.dispose();
    // Freed inside the next frame, where a failure is caught.
    expect(api.remove_mesh).not.toHaveBeenCalled();
    scene.remove(keys); render();
    expect(api.remove_mesh).toHaveBeenCalledWith(frame[25]);
  });

  it("draws the transparent desktop hole before solids, then transparent objects back-to-front", () => {
    const { scene, render } = fixture();
    const geometry = new THREE.PlaneGeometry();
    const solid = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const screen = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ blending: THREE.NoBlending, opacity: 0 }));
    screen.renderOrder = -1;
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: .4 });
    const a = new THREE.Mesh(geometry, glass), b = new THREE.Mesh(geometry, glass);
    a.position.z = 2; b.position.z = -1;
    scene.add(a, solid, screen, b);
    const frame = render();
    expect(frame.length).toBe(128);
    expect(frame[19]).toBe(0);
    expect(frame[27] & 2).toBe(2);
    expect(frame[59] & 1).toBe(0);
    expect([frame[78], frame[110]]).toEqual([-1, 2]);
    screen.visible = false;
    solid.layers.set(1);
    expect(render().length).toBe(64);
  });

  it("preserves vertex colors, splits material groups, flips texture rows once and disposes safely", () => {
    const { scene, bridge, api, render } = fixture();
    const image = new Uint8Array([255,0,0,255, 0,255,0,255]);
    const map = new THREE.DataTexture(image, 1, 2);
    map.flipY = true;
    const material = new THREE.MeshBasicMaterial({ map, vertexColors: true });
    const geometry = new THREE.PlaneGeometry();
    geometry.setAttribute("color", new THREE.Uint8BufferAttribute([0,255,0, 0,0,0, 255,255,255, 0,0,0], 3, true));
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    scene.add(new THREE.Mesh(geometry, [material, material]));
    render(); render();
    expect(api.mesh).toHaveBeenCalledTimes(2);
    expect(api.mesh.mock.calls[0][1].slice(8, 11)).toEqual(new Float32Array([0,1,0]));
    expect(api.mesh.mock.calls[0][2].length).toBe(3);
    expect(api.texture).toHaveBeenCalledTimes(1);
    expect([...api.texture.mock.lastCall![3]]).toEqual([0,255,0,255, 255,0,0,255]);
    expect(image[0]).toBe(255);
    map.needsUpdate = true;
    render();
    expect(api.texture).toHaveBeenCalledTimes(2);
    map.dispose();
    render();
    expect(api.remove_texture).toHaveBeenCalledTimes(1);
    bridge.dispose();
    bridge.dispose();
    geometry.dispose();
    expect(api.remove_mesh).not.toHaveBeenCalled();
    expect(api.free).toHaveBeenCalledTimes(1);
  });

  it("renders the warp motes in one reusable billboard batch that covers the page and the desk alike", () => {
    const { scene, render, api } = fixture();
    const group = new THREE.Group();
    group.name = "time-warp-fx";
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("seed", new THREE.Float32BufferAttribute([1,0,.3,1, 0,1,.4,.75],4));
    const uniforms = { time:{value:0}, glow:{value:.8}, pixel:{value:1}, origin:{value:new THREE.Vector3()} };
    group.add(new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms })));
    scene.add(group);
    const frame = render();
    // Blended (1), never added light (8).
    expect(frame[27] & 9).toBe(1);
    expect(frame.length).toBe(64);
    expect(frame[25]).toBe(frame[57]);
    const y = frame[13];
    uniforms.time.value = .5;
    expect(render()[13]).toBeGreaterThan(y);
    expect(api.mesh).toHaveBeenCalledTimes(1);
    expect(api.texture).toHaveBeenCalledTimes(1);
  });

  it.each(["studio-mac", "studio-laptop", "studio-pc", "studio-glasses"])("streams %s without reuploading on orbit", async name => {
    const { scene, camera, render, api, bridge } = fixture();
    const bytes = readFileSync(`public/models/${name}.glb`);
    // The loader asks once whether WebP works by loading a picture, which never answers without a browser.
    vi.stubGlobal("Image", class { height = 1; set onload(done: () => void) { queueMicrotask(done); } });
    // The loader and decoder drei uses, so this also proves compressed models need nothing else.
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder());
    const asset = await loader.parseAsync(Uint8Array.from(bytes).buffer, "");
    vi.unstubAllGlobals();
    const rotors = prepareFanRotors(asset.scene);
    mergeStaticMeshes(asset.scene);
    scene.add(asset.scene);
    const first = render().slice();
    expect(first.length).toBeGreaterThan(32);
    expect(first.every(Number.isFinite)).toBe(true);
    const meshes = api.mesh.mock.calls.length;
    expect(meshes).toBeGreaterThan(1);
    for (const [, vertices, indices] of api.mesh.mock.calls) {
      expect(vertices.every(Number.isFinite)).toBe(true);
      expect(indices.every((n: number) => n < vertices.length / 11)).toBe(true);
    }
    camera.position.x = 1;
    camera.updateMatrixWorld();
    rotors.forEach(rotor => rotor.rotation.z += .2);
    const second = render();
    expect(api.mesh.mock.calls.length).toBe(meshes);
    if (name === "studio-pc") {
      expect(rotors.length).toBeGreaterThan(3);
      expect(second).not.toEqual(first);
    }
    bridge.dispose();
  });

  it("uploads a hidden computer in steps, and copies canvases without reading them back", () => {
    const { scene, api, bridge, render } = fixture();
    const picture = document.createElement("canvas"); picture.width = picture.height = 4;
    const read = vi.spyOn(picture, "getContext");
    const rig = new THREE.Group(); rig.visible = false;
    rig.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(picture) })), new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()));
    scene.add(rig);
    const work = bridge.warm(rig);
    expect(work.next().done).toBe(false);
    expect(api.mesh).toHaveBeenCalledTimes(1);
    expect(api.canvas).toHaveBeenCalledExactlyOnceWith(expect.any(Number), picture, true);
    expect(read).not.toHaveBeenCalled();
    while (!work.next().done);
    expect(api.mesh).toHaveBeenCalledTimes(2);
    expect(render()).toHaveLength(0);
    rig.visible = true;
    expect(render()).toHaveLength(64);
    expect(api.mesh).toHaveBeenCalledTimes(2); expect(api.canvas).toHaveBeenCalledTimes(1);
  });

  it("lets go of the scene without throwing after a Rust call traps", () => {
    const { scene, api, bridge, render } = fixture();
    const geometry = new THREE.BoxGeometry();
    scene.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial()));
    render();
    api.free.mockImplementation(() => { throw new Error("recursive use of an object"); });
    expect(() => bridge.dispose()).not.toThrow();
    geometry.dispose();
    expect(api.remove_mesh).not.toHaveBeenCalled();
  });
});
