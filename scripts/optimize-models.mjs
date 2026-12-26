#!/usr/bin/env node
/**
 * Compresses every GLB that Blender wrote: `npm run models:optimize`, after any rebuild.
 *
 * Safe to run again and again. A file that is already compressed is left byte for byte alone, and the
 * same input always gives the same output, so an unchanged model keeps its `?v=` URL.
 *
 *   node scripts/optimize-models.mjs            compress what needs it in public/models
 *   node scripts/optimize-models.mjs --check    only report; exits 1 if a model is not compressed
 *   node scripts/optimize-models.mjs file.glb   just these files
 *
 * Geometry goes through EXT_meshopt_compression, whose decoder already ships inside drei's useGLTF
 * (no CDN, no extra download). Attributes come back out as ordinary float32, never as quantised
 * integers: the rigs bake world transforms into them with applyMatrix4 at load, and normalised
 * integers cannot hold a value past 1. Node names, extras, hierarchy and materials are untouched.
 * The baked pictures, more than half of a workstation, become WebP (EXT_texture_webp).
 */
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const EXTENSION = "EXT_meshopt_compression";
/** Bits kept across each attribute's range. For positions that is a step of about 0.0001 on a part one unit wide. */
const BITS = { POSITION: 15, NORMAL: 11, TEXCOORD_0: 13 };
/** Sharp enough that a fan blade or a printed label shows no difference at twice the size it has on the desk. */
const WEBP = { quality: 88, effort: 6, smartSubsample: true };
const WEBP_EXTENSION = "EXT_texture_webp";
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPED = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

export function readGlb(bytes) {
  if (bytes.toString("latin1", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2) throw new Error("Not a glTF 2 binary");
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + length));
  const at = 20 + length;
  return { json, bin: at < bytes.length ? bytes.subarray(at + 8, at + 8 + bytes.readUInt32LE(at)) : Buffer.alloc(0) };
}

function writeGlb(json, bin) {
  const pad = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - buffer.length % 4) % 4, fill)]);
  const head = pad(Buffer.from(JSON.stringify(json)), 0x20), body = pad(bin, 0), out = Buffer.alloc(28);
  out.write("glTF", 0, "latin1"); out.writeUInt32LE(2, 4); out.writeUInt32LE(28 + head.length + body.length, 8);
  out.writeUInt32LE(head.length, 12); out.write("JSON", 16, "latin1");
  const chunk = out.subarray(20);
  chunk.writeUInt32LE(body.length, 0); chunk.write("BIN\0", 4, "latin1");
  return Buffer.concat([out.subarray(0, 20), head, chunk, body]);
}

/** Tightly packed copy of an accessor, whatever its stride in the file. */
function read(json, bin, index) {
  const accessor = json.accessors[index], view = json.bufferViews[accessor.bufferView], Type = TYPED[accessor.componentType];
  if (accessor.sparse || view.buffer) throw new Error("Sparse or external accessors are not supported");
  const size = SIZE[accessor.type], item = size * Type.BYTES_PER_ELEMENT, stride = view.byteStride ?? item;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0), out = new Uint8Array(accessor.count * item);
  for (let i = 0; i < accessor.count; i++) out.set(bin.subarray(start + i * stride, start + i * stride + item), i * item);
  return { array: new Type(out.buffer), size, count: accessor.count };
}

export async function optimize(bytes) {
  await MeshoptEncoder.ready;
  const { json, bin } = readGlb(bytes);
  if (json.extensionsUsed?.includes(EXTENSION)) return null;
  if (json.animations || json.skins) throw new Error("Animated models are not supported");

  // One stream per attribute for the whole file: hundreds of small parts share a header and a window.
  const streams = new Map(), accessors = [], seen = new Map();
  const add = (kind, array, size, extra) => {
    // Repeated parts (screws, keycaps, fan blades) are stored once.
    const key = `${kind}|${Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString("base64")}`;
    if (seen.has(key)) return seen.get(key);
    const stream = streams.get(kind) ?? { kind, size, Type: array.constructor, parts: [], count: 0 };
    streams.set(kind, stream);
    accessors.push({ stream: kind, offset: stream.count * size * array.BYTES_PER_ELEMENT, count: array.length / size, ...extra });
    stream.parts.push(array); stream.count += array.length / size;
    seen.set(key, accessors.length - 1);
    return accessors.length - 1;
  };

  for (const mesh of json.meshes) for (const primitive of mesh.primitives) {
    if ((primitive.mode ?? 4) !== 4 || primitive.targets) throw new Error("Only plain triangle meshes are supported");
    const attributes = Object.entries(primitive.attributes).map(([name, index]) => {
      const data = read(json, bin, index);
      if (!(data.array instanceof Float32Array) || !(name in BITS)) throw new Error(`Unexpected attribute ${name}`);
      return { name, ...data };
    });
    const count = attributes[0].count;
    const indices = primitive.indices === undefined ? Uint32Array.from({ length: count }, (_, i) => i) : Uint32Array.from(read(json, bin, primitive.indices).array);
    // Reorders triangles for size, then vertices in the order the triangles first use them. Unused ones go.
    const [remap, unique] = MeshoptEncoder.reorderMesh(indices, true, true);
    for (const { name, array, size } of attributes) {
      const sorted = new Float32Array(unique * size);
      for (let i = 0; i < count; i++) if (remap[i] !== 0xffffffff) for (let k = 0; k < size; k++) sorted[remap[i] * size + k] = array[i * size + k];
      const extra = { componentType: 5126, type: `VEC${size}` };
      if (name === "POSITION") {
        extra.min = Array(size).fill(Infinity); extra.max = Array(size).fill(-Infinity);
        sorted.forEach((value, i) => { extra.min[i % size] = Math.min(extra.min[i % size], value); extra.max[i % size] = Math.max(extra.max[i % size], value); });
      }
      primitive.attributes[name] = add(name, sorted, size, extra);
    }
    primitive.indices = unique > 65535 ? add("INDEX32", indices, 1, { componentType: 5125, type: "SCALAR" })
      : add("INDEX", Uint16Array.from(indices), 1, { componentType: 5123, type: "SCALAR" });
  }

  const blobs = [], views = [], order = [...streams.keys()];
  let offset = 0, unpacked = 0;
  const place = blob => {
    const at = offset, padded = Buffer.concat([blob, Buffer.alloc((4 - blob.length % 4) % 4)]);
    blobs.push(padded); offset += padded.length; return at;
  };
  for (const { kind, size, Type, parts, count } of streams.values()) {
    const all = new Type(count * size);
    let at = 0; for (const part of parts) { all.set(part, at); at += part.length; }
    const index = kind.startsWith("INDEX"), stride = size * Type.BYTES_PER_ELEMENT;
    const filtered = index ? new Uint8Array(all.buffer) : MeshoptEncoder.encodeFilterExp(all, count, stride, BITS[kind], "SharedComponent");
    const mode = index ? "TRIANGLES" : "ATTRIBUTES";
    // Version 0: the decoder bundled with drei predates the newer vertex codec.
    const packed = Buffer.from(MeshoptEncoder.encodeGltfBuffer(filtered, count, stride, mode, 0));
    const size4 = count * stride + (4 - count * stride % 4) % 4;
    views.push({ buffer: 1, byteOffset: unpacked, byteLength: count * stride, ...(index ? { target: 34963 } : { byteStride: stride, target: 34962 }),
      extensions: { [EXTENSION]: { buffer: 0, byteOffset: place(packed), byteLength: packed.length, byteStride: stride, count, mode, ...(index ? {} : { filter: "EXPONENTIAL" }) } } });
    unpacked += size4;
  }
  for (const image of json.images ?? []) {
    if (image.bufferView === undefined) continue;
    const view = json.bufferViews[image.bufferView], start = view.byteOffset ?? 0;
    views.push({ buffer: 0, byteOffset: place(bin.subarray(start, start + view.byteLength)), byteLength: view.byteLength });
    image.bufferView = views.length - 1;
  }
  json.accessors = accessors.map(({ stream, offset: byteOffset, ...rest }) => ({ bufferView: order.indexOf(stream), ...(byteOffset ? { byteOffset } : {}), ...rest }));
  json.bufferViews = views;
  json.buffers = [{ byteLength: offset }, { byteLength: unpacked, extensions: { [EXTENSION]: { fallback: true } } }];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), EXTENSION])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), EXTENSION])];
  return writeGlb(json, Buffer.concat(blobs));
}

/** Re-encodes the pictures of a model as WebP, or returns null when there is nothing to do. */
export async function shrinkPictures(bytes) {
  const { json, bin } = readGlb(bytes);
  if (!json.images?.some(image => image.bufferView !== undefined && image.mimeType !== "image/webp")) return null;
  const pictures = new Map();
  for (const image of json.images) if (image.bufferView !== undefined && image.mimeType !== "image/webp") {
    const { byteOffset = 0, byteLength } = json.bufferViews[image.bufferView];
    pictures.set(image.bufferView, await sharp(bin.subarray(byteOffset, byteOffset + byteLength)).webp(WEBP).toBuffer());
    image.mimeType = "image/webp";
  }
  // Every block of the file moves up by what the pictures lost.
  const blobs = [];
  let offset = 0;
  json.bufferViews.forEach((view, index) => {
    const range = view.extensions?.[EXTENSION] ?? view, start = range.byteOffset ?? 0;
    const blob = pictures.get(index) ?? bin.subarray(start, start + range.byteLength), padded = Buffer.concat([blob, Buffer.alloc((4 - blob.length % 4) % 4)]);
    range.byteOffset = offset; range.byteLength = blob.length; blobs.push(padded); offset += padded.length;
  });
  json.buffers[0].byteLength = offset;
  for (const texture of json.textures ?? []) if (texture.source !== undefined && json.images[texture.source].mimeType === "image/webp") {
    texture.extensions = { ...texture.extensions, [WEBP_EXTENSION]: { source: texture.source } }; delete texture.source;
  }
  for (const list of ["extensionsUsed", "extensionsRequired"]) json[list] = [...new Set([...(json[list] ?? []), WEBP_EXTENSION])];
  return writeGlb(json, Buffer.concat(blobs));
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../public/models"), args = process.argv.slice(2);
  const check = args.includes("--check"), named = args.filter(arg => !arg.startsWith("--")).map(arg => resolve(arg));
  const files = named.length ? named : readdirSync(root).filter(name => name.endsWith(".glb")).sort().map(name => join(root, name));
  const kb = bytes => `${(bytes / 1024).toFixed(0)} KB`;
  let pending = 0;
  for (const file of files) {
    const before = readFileSync(file), packed = await optimize(before), after = await shrinkPictures(packed ?? before) ?? packed;
    if (!after) { console.log(`${basename(file).padEnd(26)} already optimised (${kb(before.length)})`); continue; }
    pending++;
    console.log(`${basename(file).padEnd(26)} ${kb(before.length)} -> ${kb(after.length)}   gzip ${kb(gzipSync(before).length)} -> ${kb(gzipSync(after).length)}`);
    // Written beside and renamed, so an interrupted run never leaves half a model.
    if (!check) { writeFileSync(`${file}.tmp`, after); renameSync(`${file}.tmp`, file); }
  }
  if (check && pending) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
