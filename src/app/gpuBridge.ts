import * as THREE from "three";
import { rendererUrl } from "./modelUrl";

/** The WASM boundary is a scene upload on change and one packed draw per frame. */
interface DeskRenderer {
  resize(width: number, height: number): void;
  /** Empty indices keep the triangles from the last upload. `moved` is false for a change of colour or UV alone. */
  mesh(id: number, vertices: Float32Array, indices: Uint32Array, moved: boolean): void;
  texture(id: number, width: number, height: number, pixels: Uint8Array): void;
  canvas(id: number, source: HTMLCanvasElement, flip: boolean): void;
  bitmap(id: number, source: ImageBitmap, flip: boolean): void;
  remove_mesh(id: number): void;
  remove_texture(id: number): void;
  draw(camera: Float32Array, instances: Float32Array): void;
  free(): void;
}

interface DeskModule {
  default(options: { module_or_path: string }): Promise<unknown>;
  create_renderer(canvas: HTMLCanvasElement): Promise<DeskRenderer>;
}

let desk: Promise<DeskModule> | undefined;
/** Fetches and compiles the renderer, once. Called early, so that it is there when the canvas is. */
export const loadDesk = () => desk ??= (async () => {
  // Keep the Rust build out of the regular desk's module graph. The page head preloads
  // both files by these exact URLs (bootView.ts).
  const url = new URL(rendererUrl("desk.js"), location.origin).href;
  const wasm: DeskModule = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  // The first request for an adapter starts the GPU process's own set-up, which can go on meanwhile.
  void (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null);
  await wasm.default({ module_or_path: rendererUrl("desk_bg.wasm") });
  return wasm;
})();

export async function createGpuBridge(canvas: HTMLCanvasElement) {
  return new GpuBridge(canvas, await (await loadDesk()).create_renderer(canvas));
}

// Must match the Rust vertex layout, instance storage buffer and WGSL flags.
const VERTEX = 11, INSTANCE = 32;
const BLEND = 1, SCREEN = 2, UNLIT = 4, ADDITIVE = 8, NO_SHADOW = 16, BEAM = 32, RING = 64;
type Attribute = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type DeskMaterial = THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | THREE.ShaderMaterial;

function version(attr?: Attribute | null) {
  if (!attr) return -1;
  return "data" in attr ? attr.data.version : attr.version;
}

/** Writes one attribute into its place in every vertex, or the fallback values where there is none. */
function pack(out: Float32Array, count: number, place: number, size: number, attr?: Attribute | null, x = 0, y = 0, z = 0) {
  const end = count * VERTEX, plain = attr && !("data" in attr) && !attr.normalized && attr.itemSize === size ? attr.array : null;
  if (plain) for (let at = place, i = 0; at < end; at += VERTEX) for (let k = 0; k < size; k++) out[at + k] = plain[i++];
  else for (let at = place, i = 0; at < end; at += VERTEX, i++) {
    out[at] = attr?.getX(i) ?? x; out[at + 1] = attr?.getY(i) ?? y;
    if (size > 2) out[at + 2] = attr?.getZ(i) ?? z;
  }
}

const SAME_TRIANGLES = new Uint32Array(0);

class MeshBuffer {
  private position?: Attribute;
  private normal?: Attribute;
  private uv?: Attribute;
  private color?: Attribute;
  private index?: Attribute | null;
  private posVersion = -1;
  private normalVersion = -1;
  private uvVersion = -1;
  private colorVersion = -1;
  private indexVersion = -1;
  private first = -1;
  private vertices = new Float32Array(0);
  private indices = new Uint32Array(0);

  constructor(readonly id: number) {}

  update(renderer: DeskRenderer, g: THREE.BufferGeometry, group: number, useColor: boolean) {
    const { position, normal, uv } = g.attributes;
    const color = useColor ? g.attributes.color : undefined;
    const index = g.index;
    const range = group < 0 ? g.drawRange : g.groups[group];
    const start = Math.max(g.drawRange.start, range.start);
    const end = Math.min(index?.count ?? position.count, range.start + range.count, g.drawRange.start + g.drawRange.count);
    if (end <= start) return false;

    // The cable and key legends update in place. A transform, a material
    // change or a fan rotation never needs to re-upload vertex data.
    const reindex = this.first !== start || this.indices.length !== end - start ||
      this.index !== index || this.indexVersion !== version(index);
    if (!reindex && this.position === position && this.posVersion === version(position) &&
        this.normal === normal && this.normalVersion === version(normal) &&
        this.uv === uv && this.uvVersion === version(uv) &&
        this.color === color && this.colorVersion === version(color)) return true;

    if (reindex) {
      if (this.indices.length !== end - start) this.indices = new Uint32Array(end - start);
      for (let i = start; i < end; i++) this.indices[i - start] = index ? index.getX(i) : i;
      this.first = start;
      this.index = index;
      this.indexVersion = version(index);
    }
    const resized = this.vertices.length !== position.count * VERTEX;
    if (resized) this.vertices = new Float32Array(position.count * VERTEX);
    // Glowing coolant recolours its vertices on every frame: write only what changed.
    const v = this.vertices;
    if (resized || this.position !== position || this.posVersion !== version(position)) pack(v, position.count, 0, 3, position);
    if (resized || this.normal !== normal || this.normalVersion !== version(normal)) pack(v, position.count, 3, 3, normal, 0, 1, 0);
    if (resized || this.uv !== uv || this.uvVersion !== version(uv)) pack(v, position.count, 6, 2, uv);
    if (resized || this.color !== color || this.colorVersion !== version(color)) pack(v, position.count, 8, 3, color, 1, 1, 1);
    const moved = reindex || this.position !== position || this.posVersion !== version(position);
    this.position = position; this.posVersion = version(position);
    this.normal = normal; this.normalVersion = version(normal);
    this.uv = uv; this.uvVersion = version(uv);
    this.color = color; this.colorVersion = version(color);
    renderer.mesh(this.id, v, reindex || resized ? this.indices : SAME_TRIANGLES, moved);
    return true;
  }
}

type Raw = { width: number; height: number; data: Uint8Array };

/** Match Three's texture.flipY on upload, retaining raw UVs in the mesh cache. */
function pixels({ width, height, data }: Raw, flip: boolean) {
  if (data.length !== width * height * 4) return null;
  if (!flip) return data;
  const stride = width * 4, bytes = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) bytes.set(data.subarray(y * stride, (y + 1) * stride), (height - 1 - y) * stride);
  return bytes;
}

/** WebGPU has no programmable point size. Reuse one camera-facing quad
 * for all the warp sprites, driven by SwordPedestal's original seeds. */
class WarpSprites {
  readonly object: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly alpha: Float32Array;
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();

  constructor(count: number) {
    const texels = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 256; i++) {
      const core = 1 - THREE.MathUtils.smoothstep(Math.hypot(i % 16 - 7.5, Math.floor(i / 16) - 7.5), 0, 8);
      texels.set([89 + 166 * core ** 2, 184 + 71 * core ** 2, 255, core * 255], i * 4);
    }
    const map = new THREE.DataTexture(texels, 16, 16);
    const material = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending });
    this.object = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, count);
    this.alpha = new Float32Array(count);
  }

  update(seeds: Attribute, material: THREE.ShaderMaterial, camera: THREE.Camera, height: number) {
    const { origin, glow, pixel, time } = material.uniforms;
    const t = time.value, base = origin.value;
    const factor = 12 * pixel.value * glow.value / (height * camera.projectionMatrix.elements[5]);
    for (let i = 0; i < seeds.count; i++) {
      const speed = seeds.getW(i), phase = seeds.getZ(i);
      const h = (phase + t * .32 * speed) % 1;
      this.matrix.copy(camera.matrixWorld).scale(this.scale.setScalar((7 + 9 * speed) * factor));
      this.matrix.setPosition(base.x + seeds.getX(i) * (1 + h * .25), base.y + h * 3.6 - .2, base.z + seeds.getY(i) * (1 + h * .25));
      this.object.setMatrixAt(i, this.matrix);
      this.alpha[i] = glow.value * THREE.MathUtils.smoothstep(h, 0, .15) * (1 - THREE.MathUtils.smoothstep(h, .6, 1))
        * (.55 + .45 * Math.sin(t * 9 * speed + phase * 40));
    }
  }
}

type Batch = {
  object: THREE.Mesh; material: DeskMaterial; mesh: number; texture: number;
  flags: number; depth: number; reveal: number;
};

function order(a: Batch, b: Batch) {
  return (a.flags & BLEND) - (b.flags & BLEND) ||
    a.object.renderOrder - b.object.renderOrder ||
    ((a.flags & BLEND) ? b.depth - a.depth : 0) ||
    a.mesh - b.mesh || a.texture - b.texture;
}

export class GpuBridge {
  private nextId = 1;
  private width = 0;
  private height = 0;
  private disposed = false;
  private readonly geometries = new Map<THREE.BufferGeometry, Map<number, MeshBuffer>>();
  private readonly textures = new Map<THREE.Texture, { id: number; version: number }>();
  private readonly projection = new THREE.Matrix4();
  private readonly local = new THREE.Matrix4();
  private readonly world = new THREE.Matrix4();
  private readonly tint = new THREE.Color();
  private readonly cameraData = new Float32Array(20);
  private readonly pool: Batch[] = [];
  private readonly batches: Batch[] = [];
  private sprites?: WarpSprites;
  private instances = new Float32Array(INSTANCE * 256);
  /** Freed at the next frame: React disposes at any moment, and swallows what goes wrong there. */
  private readonly gone: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly renderer: DeskRenderer) {}

  private removeGeometry = ({ target }: { target: THREE.BufferGeometry }) => {
    target.removeEventListener("dispose", this.removeGeometry);
    this.geometries.get(target)?.forEach(({ id }) => this.gone.push(() => this.renderer.remove_mesh(id)));
    this.geometries.delete(target);
  };

  private removeTexture = ({ target }: { target: THREE.Texture }) => {
    target.removeEventListener("dispose", this.removeTexture);
    const item = this.textures.get(target);
    if (item) this.gone.push(() => this.renderer.remove_texture(item.id));
    this.textures.delete(target);
  };

  private texture(map: THREE.Texture) {
    let item = this.textures.get(map);
    if (item?.version === map.version) return item.id;
    const image = map.image as HTMLCanvasElement | ImageBitmap | Raw;
    if (!image?.width || !image.height) return 0;
    const raw = "data" in image ? pixels(image, map.flipY) : null;
    if ("data" in image && !raw) return 0;
    if (!item) {
      item = { id: this.nextId++, version: -1 };
      this.textures.set(map, item);
      map.addEventListener("dispose", this.removeTexture);
    }
    // A canvas is copied on the GPU. Reading it back would stop the page until the GPU is idle.
    if (raw) this.renderer.texture(item.id, image.width, image.height, raw);
    else if ("getContext" in image) this.renderer.canvas(item.id, image, map.flipY);
    else this.renderer.bitmap(item.id, image as ImageBitmap, map.flipY);
    item.version = map.version;
    return item.id;
  }

  private queue(object: THREE.Mesh, material: DeskMaterial, group: number) {
    if (!material?.visible) return;
    const reveal = material.userData.stormReveal?.value ?? 1;
    if (reveal <= 0) return;
    let flags = object.castShadow ? 0 : NO_SHADOW;
    if ("isShaderMaterial" in material) {
      if (object.parent?.name !== "time-warp-fx") return;
      flags |= UNLIT | ("phase" in material.uniforms ? RING : BEAM);
    } else if ("isMeshBasicMaterial" in material) {
      flags |= UNLIT;
      if (material.blending === THREE.NoBlending) flags |= SCREEN;
    }
    if (material.opacity <= 0 && !(flags & SCREEN)) return;
    if (material.transparent && !(flags & SCREEN)) flags |= BLEND;
    if (material.blending === THREE.AdditiveBlending) flags |= ADDITIVE | BLEND;

    const resident = this.resident(object, material, group);
    if (!resident) return;
    const { mesh, texture } = resident;
    const p = object.matrixWorld.elements, m = this.projection.elements;
    const depth = m[3] * p[12] + m[7] * p[13] + m[11] * p[14] + m[15];
    const i = this.batches.length;
    const batch = this.pool[i] ??= { object, material, mesh, texture, flags, depth, reveal };
    batch.object = object; batch.material = material; batch.mesh = mesh; batch.texture = texture;
    batch.flags = flags; batch.depth = depth; batch.reveal = reveal;
    this.batches.push(batch);
  }

  /** Puts a mesh and its map on the GPU, or finds them there. */
  private resident(object: THREE.Mesh, material: DeskMaterial, group: number) {
    const geometry = object.geometry;
    let parts = this.geometries.get(geometry);
    if (!parts) {
      parts = new Map();
      this.geometries.set(geometry, parts);
      geometry.addEventListener("dispose", this.removeGeometry);
    }
    const colored = !!(material.vertexColors && geometry.attributes.color);
    const key = group * 2 + Number(colored);
    let mesh = parts.get(key);
    if (!mesh) {
      mesh = new MeshBuffer(this.nextId++);
      parts.set(key, mesh);
    }
    if (!mesh.update(this.renderer, geometry, group, colored)) return null;
    return { mesh: mesh.id, texture: "map" in material && material.map ? this.texture(material.map) : 0 };
  }

  /** Uploads everything under `root`, hidden or not, one mesh per step, so no frame has to. */
  *warm(root: THREE.Object3D) {
    const meshes: THREE.Mesh[] = [];
    root.traverse(object => { if (object instanceof THREE.Mesh) meshes.push(object); });
    for (const object of meshes) {
      if (this.disposed) return;
      if (Array.isArray(object.material)) object.geometry.groups.forEach((group, index) =>
        this.resident(object, (object.material as DeskMaterial[])[group.materialIndex ?? 0], index));
      else if (!("isShaderMaterial" in object.material)) this.resident(object, object.material as DeskMaterial, -1);
      yield;
    }
  }

  private append(batch: Batch, offset: number) {
    const { object, material, flags } = batch;
    const instanced = object instanceof THREE.InstancedMesh ? object : null;
    const count = instanced ? instanced.count : 1;
    const end = offset + count * INSTANCE;
    if (end > this.instances.length) {
      const larger = new Float32Array(Math.max(this.instances.length * 2, end));
      larger.set(this.instances);
      this.instances = larger;
    }
    const out = this.instances;
    const standard = "isMeshStandardMaterial" in material ? material : null;
    const effects = "isShaderMaterial" in material ? material.uniforms : null;
    const tint = "color" in material ? material.color : null;
    const emission = standard?.emissiveIntensity ?? 0;
    for (let i = 0; i < count; i++, offset += INSTANCE) {
      if (instanced) {
        instanced.getMatrixAt(i, this.local);
        this.world.multiplyMatrices(instanced.matrixWorld, this.local).toArray(out, offset);
      } else object.matrixWorld.toArray(out, offset);
      if (instanced?.instanceColor) instanced.getColorAt(i, this.tint);
      else this.tint.setRGB(1, 1, 1);
      out[offset + 16] = this.tint.r * (tint?.r ?? .4);
      out[offset + 17] = this.tint.g * (tint?.g ?? .78);
      out[offset + 18] = this.tint.b * (tint?.b ?? 1);
      out[offset + 19] = this.sprites?.object === object ? this.sprites.alpha[i] : effects?.glow?.value ?? material.opacity;
      out[offset + 20] = (standard?.emissive.r ?? 0) * emission;
      out[offset + 21] = (standard?.emissive.g ?? 0) * emission;
      out[offset + 22] = (standard?.emissive.b ?? 0) * emission;
      out[offset + 23] = standard?.roughness ?? 1;
      out[offset + 24] = standard?.metalness ?? 0;
      out[offset + 25] = batch.mesh;
      out[offset + 26] = batch.texture;
      out[offset + 27] = flags;
      out[offset + 28] = batch.reveal;
      out[offset + 29] = effects?.phase?.value ?? 0;
    }
    return end;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, timeSeconds: number) {
    const { width, height } = this.canvas;
    if (this.disposed || width === 0 || height === 0) return;
    for (const free of this.gone.splice(0)) free();
    if (this.width !== width || this.height !== height) {
      this.renderer.resize(width, height);
      this.width = width;
      this.height = height;
    }
    scene.updateMatrixWorld();
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(this.cameraData);
    this.cameraData[16] = camera.matrixWorld.elements[12];
    this.cameraData[17] = camera.matrixWorld.elements[13];
    this.cameraData[18] = camera.matrixWorld.elements[14];
    this.cameraData[19] = timeSeconds;
    this.batches.length = 0;
    scene.traverseVisible(object => {
      if (!camera.layers.test(object.layers)) return;
      if (object instanceof THREE.Points && object.parent?.name === "time-warp-fx") {
        const seeds = object.geometry.attributes.seed;
        const sprites = this.sprites ??= new WarpSprites(seeds.count);
        sprites.update(seeds, object.material, camera, height);
        sprites.object.renderOrder = object.renderOrder;
        this.queue(sprites.object, sprites.object.material, -1);
        return;
      }
      if (!(object instanceof THREE.Mesh)) return;
      if (Array.isArray(object.material)) {
        object.geometry.groups.forEach((group: THREE.BufferGeometry["groups"][number], index: number) =>
          this.queue(object, object.material[group.materialIndex ?? 0], index));
      } else this.queue(object, object.material, -1);
    });
    this.pool.length = this.batches.length;
    this.batches.sort(order);
    let offset = 0;
    for (const batch of this.batches) offset = this.append(batch, offset);
    this.renderer.draw(this.cameraData, this.instances.subarray(0, offset));
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.geometries.forEach((_, g) => g.removeEventListener("dispose", this.removeGeometry));
    this.textures.forEach((_, t) => t.removeEventListener("dispose", this.removeTexture));
    this.geometries.clear();
    this.textures.clear();
    this.batches.length = this.pool.length = this.gone.length = 0;
    this.sprites = undefined;
    // After a Rust call traps, its renderer stays borrowed and every later call throws, this one too.
    try { this.renderer.free(); } catch {}
  }
}
