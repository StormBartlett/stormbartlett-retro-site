import type { HardwareId } from "./hardwareProfiles";
import { framingDistance, type HardwareProfile } from "./hardwareProfiles";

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
export const FIXED_FRAMING = { target: [.28, -.28, .35] as [number, number, number], width: 6.2, height: 4.1, distance: 10.25 };
/**
 * Leave room on portrait phones for both the tower and the sword pedestal.
 */
export const PORTRAIT_FRAMING = { ...FIXED_FRAMING, target: [.55, -.15, .35] as [number, number, number], width: 6.65 };
/** The front view sits slightly to the right of straight-on and above the target. */
const CAMERA_YAW = .285, CAMERA_RISE = .267;

// Quantise resize events so small browser toolbar shifts don't restart the
// camera flight. The wider workstation needs finer steps on narrow displays.
export function framingAspect(aspect: number, workstation: boolean) {
  return workstation ? Math.max(.01, Math.floor(aspect*100+1e-6)/100) : Math.round(aspect*10)/10;
}

/** Where the camera stands for the front view at a given viewport aspect. */
export function frontCamera(aspect: number, workstation = false) {
  const stepped = framingAspect(aspect,workstation), framing = stepped < 1 ? PORTRAIT_FRAMING : FIXED_FRAMING;
  // Fit the rear tower and pedestal across narrow screens. Round down here
  // so portrait phones near an aspect breakpoint keep the entire glass side.
  const view = workstation ? { ...FIXED_FRAMING, target: [1.38, -.18, .25] as Vec, width: 8.2 } : framing;
  const distance = framingDistance({ framing: view } as HardwareProfile, stepped, CAMERA_FOV);
  const [x, y, z] = view.target;
  return { target: view.target, position: [x + Math.sin(CAMERA_YAW) * distance, y + distance * CAMERA_RISE, z + Math.cos(CAMERA_YAW) * distance] as [number, number, number] };
}

type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const length = Math.hypot(...a) || 1; return [a[0] / length, a[1] / length, a[2] / length]; };

/** The desk top's four corners in viewport pixels, as the front camera sees them (back-left, back-right, front-right, front-left). */
export function deskOutline(width: number, height: number, workstation = false): [number, number][] {
  const aspect = width / Math.max(1, height), { position, target } = frontCamera(aspect,workstation);
  const forward = unit(sub(target, position)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward);
  const tan = Math.tan(CAMERA_FOV * Math.PI / 360), [cx, , cz] = DESK_SLAB.center, hx = DESK_SLAB.size[0] / 2, hz = DESK_SLAB.size[2] / 2;
  return ([[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]] as const).map(([x, z]) => {
    const point = sub([x, DESK_Y, z], position), depth = Math.max(1e-6, dot(point, forward));
    return [(dot(point, right) / (depth * tan * aspect) + 1) / 2 * width, (1 - dot(point, up) / (depth * tan)) / 2 * height];
  });
}
