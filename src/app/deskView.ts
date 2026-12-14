import type { HardwareId } from "./hardwareProfiles";
import { hardwareProfile } from "./hardwareProfiles";

/**
 * The desk and the front camera, as plain numbers with no Three.js import. The 3D scene uses
 * them, and so does the 2D placeholder that draws the desk forming before Three.js has loaded.
 */

/** One level desk for every computer. */
export const DESK_Y = -1.54;
/** The slab itself: its top face is at DESK_Y. */
export const DESK_SLAB = { center: [.45, DESK_Y - .05, .35] as [number, number, number], size: [9.6, .1, 5.6] as [number, number, number] };
/** Desk finish per computer; the shared desk blends between them. */
export const DESK_COLORS: Record<HardwareId, string> = { classic: "#ffffff", laptop: "#e7edfb", rgb: "#efe8e2" };

export const CAMERA_FOV = 28;
export const RIG_SCALE: Record<HardwareId, number> = { classic: 1, laptop: .7, rgb: .84 };
export const SCREEN_Z = hardwareProfile("classic").screen.position[2];
export const localDeskY = (id: HardwareId) => id === "laptop" ? -1.94 : DESK_Y;

// The glass is the pivot. Vary the camera distance to accommodate peripherals
// instead of shifting the pivot to the middle of the desk.
const FRAMING = {
  classic: { yaw: .15, rise: .17, distance: 12.35, width: 5.35 },
  laptop:  { yaw: .14, rise: .29, distance: 9.2, width: 5.2 },
  rgb:     { yaw: .15, rise: .21, distance: 10.55, width: 10.65 },
};

export function framingAspect(aspect: number) {
  return Math.max(.01, Math.floor(aspect*100+1e-6)/100);
}

export function frontCamera(aspect: number, id: HardwareId = "classic", coffee = false) {
  const {yaw,rise,distance,width} = FRAMING[id];
  const target: Vec = [0, DESK_Y + (hardwareProfile(id).screen.position[1]-localDeskY(id))*RIG_SCALE[id], SCREEN_Z];
  const tan = Math.tan(CAMERA_FOV*Math.PI/360);
  const span = 2*tan*framingAspect(aspect);
  // The mug is closer to the viewer than the screen, so allow for its depth.
  const radius = Math.max(distance, width/span, coffee ? 8.3/span+1.9 : 0);
  const position: Vec = [Math.sin(yaw)*radius,target[1]+rise*radius,target[2]+Math.cos(yaw)*radius];
  return {target,position};
}

type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const length = Math.hypot(...a) || 1; return [a[0] / length, a[1] / length, a[2] / length]; };

/** The desk top's four corners in viewport pixels, as the front camera sees them (back-left, back-right, front-right, front-left). */
export function deskOutline(width: number, height: number, id: HardwareId = "classic", coffee = false): [number, number][] {
  const aspect = width / Math.max(1, height), { position, target } = frontCamera(aspect,id,coffee);
  const forward = unit(sub(target, position)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward);
  const tan = Math.tan(CAMERA_FOV * Math.PI / 360), [cx, , cz] = DESK_SLAB.center, hx = DESK_SLAB.size[0] / 2, hz = DESK_SLAB.size[2] / 2;
  return ([[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]] as const).map(([x, z]) => {
    const point = sub([x, DESK_Y, z], position), depth = Math.max(1e-6, dot(point, forward));
    return [(dot(point, right) / (depth * tan * aspect) + 1) / 2 * width, (1 - dot(point, up) / (depth * tan)) / 2 * height];
  });
}
