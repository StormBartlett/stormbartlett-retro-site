import * as THREE from "three";

/** The WASM boundary is a scene upload on change and one packed draw per frame. */
interface DeskRenderer {
  resize(width: number, height: number): void;
  mesh(id: number, vertices: Float32Array, indices: Uint32Array): void;
  texture(id: number, width: number, height: number, pixels: Uint8Array): void;
  remove_mesh(id: number): void;
  remove_texture(id: number): void;
  draw(camera: Float32Array, instances: Float32Array): void;
  free(): void;
}

interface DeskModule {
  default(): Promise<unknown>;
  create_renderer(canvas: HTMLCanvasElement): Promise<DeskRenderer>;
}

export async function createGpuBridge(canvas: HTMLCanvasElement) {
  // Keep the Rust build out of the regular desk's module graph. wasm-bindgen
  // resolves the .wasm against import.meta.url in this same-origin ES module.
  const url = new URL("/rust-gpu/desk.js", location.origin).href;
  const wasm: DeskModule = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
  await wasm.default();
  return new GpuBridge(canvas, await wasm.create_renderer(canvas));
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
    if (this.vertices.length !== position.count * VERTEX) this.vertices = new Float32Array(position.count * VERTEX);
    const v = this.vertices;
    for (let i = 0, at = 0; i < position.count; i++, at += VERTEX) {
      v[at] = position.getX(i); v[at + 1] = position.getY(i); v[at + 2] = position.getZ(i);
      v[at + 3] = normal?.getX(i) ?? 0; v[at + 4] = normal?.getY(i) ?? 1; v[at + 5] = normal?.getZ(i) ?? 0;
      v[at + 6] = uv?.getX(i) ?? 0; v[at + 7] = uv?.getY(i) ?? 0;
      v[at + 8] = color?.getX(i) ?? 1; v[at + 9] = color?.getY(i) ?? 1; v[at + 10] = color?.getZ(i) ?? 1;
    }
    this.position = position; this.posVersion = version(position);
    this.normal = normal; this.normalVersion = version(normal);
    this.uv = uv; this.uvVersion = version(uv);
    this.color = color; this.colorVersion = version(color);
    renderer.mesh(this.id, v, this.indices);
    return true;
  }
}

/** All desk maps are local RGBA canvases or decoded glTF images. Match
 * Three's texture.flipY on upload, retaining raw UVs in the mesh cache. */
function pixels(texture: THREE.Texture) {
  const image = texture.image as HTMLCanvasElement | ImageBitmap | { width: number; height: number; data: Uint8Array };
  if (!image?.width || !image.height) return null;
  const { width, height } = image;
  let bytes: Uint8Array;
  if ("data" in image) {
    if (image.data.length !== width * height * 4) return null;
    bytes = texture.flipY ? new Uint8Array(image.data) : image.data;
  } else {
    let ctx = "getContext" in image ? image.getContext("2d") : null;
    if (!ctx) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Cannot read desk textures");
      ctx.drawImage(image, 0, 0);
    }
    const { data } = ctx.getImageData(0, 0, width, height);
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (texture.flipY) {
    const stride = width * 4, row = new Uint8Array(stride);
    for (let y = 0; y < Math.floor(height / 2); y++) {
      const a = y * stride, b = (height - 1 - y) * stride;
      row.set(bytes.subarray(a, a + stride));
      bytes.copyWithin(a, b, b + stride);
      bytes.set(row, b);
    }
  }
  return { bytes, width, height };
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

  constructor(private readonly canvas: HTMLCanvasElement, private readonly renderer: DeskRenderer) {}

  private removeGeometry = ({ target }: { target: THREE.BufferGeometry }) => {
    target.removeEventListener("dispose", this.removeGeometry);
    this.geometries.get(target)?.forEach(buffer => this.renderer.remove_mesh(buffer.id));
    this.geometries.delete(target);
  };

  private removeTexture = ({ target }: { target: THREE.Texture }) => {
    target.removeEventListener("dispose", this.removeTexture);
    const item = this.textures.get(target);
    if (item) this.renderer.remove_texture(item.id);
    this.textures.delete(target);
  };

  private texture(map: THREE.Texture) {
    let item = this.textures.get(map);
    if (item?.version === map.version) return item.id;
    const upload = pixels(map);
    if (!upload) return 0;
    if (!item) {
      item = { id: this.nextId++, version: -1 };
      this.textures.set(map, item);
      map.addEventListener("dispose", this.removeTexture);
    }
    this.renderer.texture(item.id, upload.width, upload.height, upload.bytes);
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
    if (!mesh.update(this.renderer, geometry, group, colored)) return;
    const texture = "map" in material && material.map ? this.texture(material.map) : 0;
    const p = object.matrixWorld.elements, m = this.projection.elements;
    const depth = m[3] * p[12] + m[7] * p[13] + m[11] * p[14] + m[15];
    const i = this.batches.length;
    const batch = this.pool[i] ??= { object, material, mesh: mesh.id, texture, flags, depth, reveal };
    batch.object = object; batch.material = material; batch.mesh = mesh.id; batch.texture = texture;
    batch.flags = flags; batch.depth = depth; batch.reveal = reveal;
    this.batches.push(batch);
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
    this.batches.length = this.pool.length = 0;
    this.sprites = undefined;
    this.renderer.free();
  }
}
