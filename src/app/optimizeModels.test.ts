import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { GLTFLoader, MeshoptDecoder } from "three-stdlib";
import { mergeStaticMeshes } from "./hardwareScene";
import { optimize, readGlb, shrinkPictures } from "../../scripts/optimize-models.mjs";

const bound = (array: ArrayLike<number>, pick: (...values: number[]) => number) => [0, 1, 2].map(axis => pick(...Array.from(array).filter((_, i) => i % 3 === axis)));
/** The shape of file Blender writes: one accessor per bufferView, floats, 16-bit indices. */
function glb(parts: { name: string; geometry: THREE.BufferGeometry; translation: number[] }[]) {
  const chunks: Buffer[] = [], accessors: object[] = [], bufferViews: object[] = [];
  let offset = 0;
  const add = (array: Float32Array | Uint16Array, type: string) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), padded = Buffer.concat([bytes, Buffer.alloc((4 - bytes.length % 4) % 4)]);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }); chunks.push(padded); offset += padded.length;
    return accessors.push({ bufferView: bufferViews.length - 1, componentType: type === "SCALAR" ? 5123 : 5126, type, count: array.length / (type === "SCALAR" ? 1 : +type[3]), ...(type === "VEC3" ? { min: bound(array, Math.min), max: bound(array, Math.max) } : {}) }) - 1;
  };
  const meshes = parts.map(({ geometry }) => ({ primitives: [{ material: 0, indices: add(Uint16Array.from(geometry.index!.array), "SCALAR"),
    attributes: { POSITION: add(geometry.attributes.position.array as Float32Array, "VEC3"), NORMAL: add(geometry.attributes.normal.array as Float32Array, "VEC3"), TEXCOORD_0: add(geometry.attributes.uv.array as Float32Array, "VEC2") } }] }));
  const json = { asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }], materials: [{ name: "ivory" }], meshes, accessors, bufferViews, buffers: [{ byteLength: offset }],
    nodes: parts.map(({ name, translation }, mesh) => ({ name, mesh, translation, extras: { part: name } })) };
  const text = Buffer.from(JSON.stringify(json)), head = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 32)]), body = Buffer.concat(chunks), size = Buffer.alloc(20), chunk = Buffer.alloc(8);
  size.write("glTF"); size.writeUInt32LE(2, 4); size.writeUInt32LE(28 + head.length + body.length, 8); size.writeUInt32LE(head.length, 12); size.write("JSON", 16);
  chunk.writeUInt32LE(body.length); chunk.write("BIN\0", 4);
  return Buffer.concat([size, head, chunk, body]);
}
const load = async (bytes: Buffer) => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder()).parseAsync(Uint8Array.from(bytes).buffer, "")).scene;
/** Every triangle corner, in an order that does not depend on how vertices or triangles were sorted. */
const corners = (geometry: THREE.BufferGeometry) => {
  const { position: p, normal: n, uv } = geometry.attributes, index = geometry.index!;
  return Array.from(index.array, i => [p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), uv.getX(i), uv.getY(i)])
    .sort((a, b) => { for (let k = 0; k < 8; k++) { const d = Math.round(a[k] * 50) - Math.round(b[k] * 50); if (d) return d; } return 0; });
};

describe("model optimiser", () => {
  const parts = [
    { name: "case", geometry: new THREE.TorusKnotGeometry(1.3, .31, 90, 14), translation: [3, 0, 0] },
    { name: "screw one", geometry: new THREE.CylinderGeometry(.05, .05, .1, 12), translation: [0, 1, 0] },
    { name: "screw two", geometry: new THREE.CylinderGeometry(.05, .05, .1, 12), translation: [0, 2, 0] },
  ];
  const source = glb(parts);

  it("gives back the same triangles through the loader the site uses", async () => {
    const packed = (await optimize(source))!, before = await load(source), after = await load(packed);
    expect(packed.length).toBeLessThan(source.length * .4);
    expect(after.children.map(child => [child.name, child.userData, child.position.toArray()])).toEqual(before.children.map(child => [child.name, child.userData, child.position.toArray()]));
    before.children.forEach((child, i) => {
      const a = corners((child as THREE.Mesh).geometry), b = corners((after.children[i] as THREE.Mesh).geometry);
      expect(b.length).toBe(a.length);
      const box = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object);
      expect(box(after.children[i]).min.distanceTo(box(child).min)).toBeLessThan(.0005);
      expect(box(after.children[i]).max.distanceTo(box(child).max)).toBeLessThan(.0005);
      const sum = (rows: number[][], k: number) => rows.reduce((total, row) => total + row[k], 0) / rows.length;
      for (let k = 0; k < 8; k++) expect(sum(b, k)).toBeCloseTo(sum(a, k), 3);
    });
  });

  it("leaves attributes that can hold a baked transform, and merges like the original", async () => {
    const scene = await load((await optimize(source))!);
    expect(mergeStaticMeshes(scene)).toBe(2);
    const merged = scene.children[0] as THREE.Mesh;
    expect(merged.geometry.attributes.position.array).toBeInstanceOf(Float32Array);
    expect(new THREE.Box3().setFromObject(merged).max.x).toBeGreaterThan(4);
  });

  it("stores repeated parts once, and never touches its own output", async () => {
    const packed = (await optimize(source))!, { json } = readGlb(packed);
    expect(json.meshes[1].primitives[0].attributes.POSITION).toBe(json.meshes[2].primitives[0].attributes.POSITION);
    expect(json.extensionsRequired).toContain("EXT_meshopt_compression");
    expect(await optimize(packed)).toBeNull();
    expect((await optimize(source))!.equals(packed)).toBe(true);
  });

  it("ships the workstation's pictures as WebP and has nothing left to do", async () => {
    const bytes = readFileSync("public/models/studio-pc.glb"), { json, bin } = readGlb(bytes);
    expect(await shrinkPictures(bytes)).toBeNull(); expect(await shrinkPictures(source)).toBeNull();
    for (const image of json.images) {
      const { byteOffset, byteLength } = json.bufferViews[image.bufferView];
      expect((await sharp(bin.subarray(byteOffset, byteOffset + byteLength)).metadata()).format).toBe("webp");
    }
    expect(json.textures.every((texture: { extensions: object }) => "EXT_texture_webp" in texture.extensions)).toBe(true);
  });
});
