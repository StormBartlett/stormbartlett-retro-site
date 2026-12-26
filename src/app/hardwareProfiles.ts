import manifest from "../../public/models/hardware-manifest.json";
import { rotatedFootprint, type DeskBody } from "./deskPhysics";
import { modelUrl } from "./modelUrl";

export type Vec3 = [number, number, number];
export type HardwareId = "classic" | "laptop" | "rgb" | "spatial";
export type HardwareProfile = {
  id: HardwareId;
  label: string;
  asset: string;
  screen: { position: Vec3; rotation: Vec3; width: number; height: number; cssWidth: number; cssHeight: number; radius: number;
    /** A curved panel: `width` is then the straight line between its side edges, and `cssWidth` follows the arc. */
    curve?: { radius: number } };
  framing: { target: Vec3; width: number; height: number; distance: number };
  keyboard: boolean;
  mouse: Vec3;
  bounds: [number, number, number, number];
};

// Generated alongside the glTF files by assets/blender/build_hardware.py. Asset URLs carry
// the model's content hash, so they match the HTML preload and can be cached as immutable.
export const HARDWARE_PROFILES = (manifest as HardwareProfile[]).map(profile => ({ ...profile, asset: modelUrl(profile.asset) }));
/** The optional soft-case Mac (not in the manifest; the build script cannot rebuild it). */
export const ROUNDED_MAC_ASSET = modelUrl("/models/studio-mac-rounded.glb");
/** What a first visit opens on. */
export const DEFAULT_HARDWARE: HardwareId = "rgb";
// v2: the default became the workstation, so computers remembered before that are forgotten once.
export const HARDWARE_STORAGE_KEY = "storm-hardware-profile-v2";
export function hardwareProfile(value: unknown): HardwareProfile {
  return HARDWARE_PROFILES.find(profile => profile.id === value) ?? HARDWARE_PROFILES.find(profile => profile.id === DEFAULT_HARDWARE)!;
}
/**
 * One separately draggable piece of a computer. Part 0 carries the live screen and every GLB root
 * that no other part claims. `match` tests a root node's name (glTF loading turns spaces into
 * underscores). `place` moves that root on the desk, in rig units, standing on its feet.
 */
export type RigPart = {
  match?: RegExp;
  body: DeskBody;
  place?: { x: number; z: number; yaw: number; scale: number; footOffset: number };
};
/**
 * The workstation's devices are modelled in decimetres, standing on y = 0, so one scale puts them
 * all on the desk at their real sizes next to each other (1 world unit is 25 cm).
 */
const DECIMETRE = 1 / 2.1;
const device = (match: RegExp, x: number, z: number, yaw: number, width: number, depth: number): RigPart & { place: NonNullable<RigPart["place"]> } => ({
  match,
  body: { x, z, ...rotatedFootprint(width * DECIMETRE, depth * DECIMETRE, yaw) },
  place: { x, z, yaw, scale: DECIMETRE, footOffset: 0 },
});
/** 26 x 53 cm on the desk, 52 cm tall, turned to show the loop through both sheets of glass. */
export const TOWER = { ...device(/Custom[ _]RTX[ _]workstation/i, 4.05, -1.13, -1.12, 2.6, 5.3), width: 2.6, depth: 5.3, height: 5.2 };
const RIG_PARTS: Record<HardwareId, RigPart[]> = {
  classic: [{ body: { x: 0, z: -.65, halfX: 1.16, halfZ: .85 } }],
  laptop: [{ body: { x: 0, z: .35, halfX: 1.97, halfZ: 1.30 } }],
  rgb: [
    // The curved ultrawide: 94.6 cm across, as deep as its stand and its own curve.
    { body: { x: 0, z: -.155, halfX: 2.253, halfZ: .535 } },
    TOWER,
    device(/MacBook[ _]Pro/i, -3.95, -.95, .16, 3.56, 2.48),
    device(/Mini[ _]PC/i, 3.0, .86, -.2, 1.3, 1.3),
    device(/Mac[ _]Studio/i, -4.0, 1.2, .22, 1.97, 1.97),
  ],
  spatial: [{ body: { x: 0, z: .30, halfX: .33, halfZ: .27 } }],
};
export const rigParts = (id: HardwareId) => RIG_PARTS[id];
/** Which part of a rig a GLB root belongs to. */
export function rigPartIndex(id: HardwareId, rootName: string) {
  return Math.max(0, RIG_PARTS[id].findIndex(part => part.match?.test(rootName)));
}
/** Initial collision footprints for each computer, in desk X/Z space. */
export function deskObstacles(id: HardwareId): DeskBody[] {
  return RIG_PARTS[id].map(part => part.body);
}
export function keyboardStart(id: HardwareId): Vec3 {
  return id === "rgb" ? [0, -1.54, 1.9] : [-.1, -1.54, 1.4];
}
/** The desk peripherals were drawn oversized beside the Mac; real-size laptops need them near life size. */
export const peripheralSize = (id: HardwareId) => id === "rgb" ? .74 : 1;
export function framingDistance(profile: HardwareProfile, aspect: number, fov: number) {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const tan = Math.tan(fov * Math.PI / 360);
  return Math.max(profile.framing.distance, profile.framing.width / (2 * tan * ratio), profile.framing.height / (2 * tan)) * 1.04;
}
