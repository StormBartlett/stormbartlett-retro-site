import { CAMERA_FOV, CUP_PLACE, DESK_Y } from "./deskView";

/**
 * Where everything hangs in the air of 2029, as plain numbers: no DOM and no Three.js, so all of it
 * can be tested. Air space is measured in the wearer's own pixels from the middle of the view, x right,
 * y down, z towards the eye. At z = 0 one unit is exactly one pixel of the page.
 */
export type Point = [number, number, number];
export type Box = { x: number; y: number; w: number; h: number };
/** `s` is a size on top of what the distance does, `o` the opacity. */
export type Pose = { x: number; y: number; z: number; yaw: number; roll: number; s: number; o: number };
/** `matrix` takes air to clip space, column-major. `focal` is pixels per unit at depth 1. */
export type AirView = { matrix: ArrayLike<number>; eye: Point; focal: number; width: number; height: number };

const TAN = 2 * Math.tan(CAMERA_FOV * Math.PI / 360);
/** Distance from the eye to z = 0, in air units. */
export const reach = (height: number) => height / TAN;
/** The place at depth z that the wearer, looking straight ahead, sees at a point of the page. */
export function hang(px: number, py: number, z: number, w: number, h: number): Point {
  const k = 1 - z / reach(h);
  return [(px - w / 2) * k, (py - h / 2) * k, z];
}
export const POSE: Pose = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, s: 1, o: 1 };

/* ---------- Seeing ---------- */

/** Page position and size of a point, or null behind the eye. */
export function project([x, y, z]: Point, { matrix: m, width, height, focal }: AirView): [number, number, number] | null {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (w <= 1e-3) return null;
  return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) * width / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * height / 2, focal / w];
}
/** The point at depth z under a page position: where a dragged window goes. */
export function onPlane(px: number, py: number, z: number, { matrix: m, width, height }: AirView): [number, number] {
  const u = px / width * 2 - 1, v = 1 - py / height * 2;
  const a = m[0] - u * m[3], b = m[4] - u * m[7], c = u * (m[11] * z + m[15]) - m[8] * z - m[12];
  const d = m[1] - v * m[3], e = m[5] - v * m[7], f = v * (m[11] * z + m[15]) - m[9] * z - m[13];
  const det = a * e - b * d || 1e-9;
  return [(c * e - b * f) / det, (a * f - c * d) / det];
}
/**
 * The CSS transform that puts a flat box in the air. `ax, ay` is the point of the box its pose holds.
 * Seen square on it is a move by whole pixels, or a plain scale, which the browser draws sharp; every
 * other view needs the projective matrix. Null when the box shows its back.
 */
export function airTransform(w: number, h: number, pose: Pose, view: AirView, ax = .5, ay = .5) {
  const { matrix: m, width, height, eye } = view, cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), cr = Math.cos(pose.roll), sr = Math.sin(pose.roll);
  if ((eye[0] - pose.x) * sy + (eye[2] - pose.z) * cy <= 0) return null;
  const right: Point = [cr * cy * pose.s, sr * pose.s, -cr * sy * pose.s], down: Point = [-sr * cy * pose.s, cr * pose.s, sr * sy * pose.s];
  const at = (i: 0 | 1 | 2) => [pose.x, pose.y, pose.z][i] - right[i] * w * ax - down[i] * h * ay;
  const column = (x: number, y: number, z: number, one: number) => {
    const a = m[0] * x + m[4] * y + m[8] * z + m[12] * one, b = m[1] * x + m[5] * y + m[9] * z + m[13] * one, c = m[3] * x + m[7] * y + m[11] * z + m[15] * one;
    return [(a + c) * width / 2, (c - b) * height / 2, c];
  };
  const r = column(...right, 0), d = column(...down, 0), o = column(at(0), at(1), at(2), 1), depth = o[2];
  if (depth <= 0 || depth + r[2] * w <= 0 || depth + d[2] * h <= 0) return null;
  const [a, b, p, c, e, q, x, y] = [r[0], r[1], r[2], d[0], d[1], d[2], o[0], o[1]].map(value => value / depth);
  if (Math.abs(p * w) + Math.abs(q * h) < 1e-4) {
    if (Math.abs(a - 1) * w < .5 && Math.abs(e - 1) * h < .5 && Math.abs(b) * w < .5 && Math.abs(c) * h < .5) return `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    return `matrix(${[a, b, c, e].map(value => +value.toFixed(5)).join(",")},${Math.round(x * 2) / 2},${Math.round(y * 2) / 2})`;
  }
  return `matrix3d(${[a, b, 0, p, c, e, 0, q, 0, 0, 1, 0, x, y, 0, 1].map(value => +value.toPrecision(9)).join(",")})`;
}

/**
 * How far something at (x, z) turns after an eye that has left its place in front. Most of the way: it can
 * still be read from the side, and yet you see that you went round it. Nothing at all while the eye is home.
 */
export function follow(x: number, z: number, eye: Point, height: number) {
  const turn = Math.atan2(eye[0] - x, eye[2] - z) - Math.atan2(-x, reach(height) - z);
  return .8 * Math.atan2(Math.sin(turn), Math.cos(turn));
}

/* ---------- The room ---------- */

export type Room = {
  w: number; h: number; upright: boolean;
  /** The agent's own column: its figure, its answer and the field, whose underline is the cord. */
  agent: Box; figure: { x: number; y: number; r: number }; field: { x: number; y: number; w: number };
  /** Kept free for windows. */
  stage: Box;
  /** The stretches of cord that carry the apps. */
  rails: { x0: number; x1: number; y: number; sag: number }[]; tag: { w: number; h: number };
};
const clamp = (low: number, value: number, high: number) => Math.max(low, Math.min(high, value));
/** Two rails before the tags get narrower than their names. */
const RAIL_PITCH = 64;

/** `pommel` is where the top of the sword is on the page: the agent's column ends above it. */
export function roomFor(w: number, h: number, tags: number, pommel = h * .57): Room {
  if (w < 700 || w < h * .9) {
    // Upright: the agent on top, and the cord runs to and fro below it.
    const pad = 20, top = 204, wide = w - 2 * pad, per = Math.max(4, Math.floor(wide / 104)), rows = Math.ceil(tags / per), field = { x: pad, y: top + 108, w: wide };
    return {
      w, h, upright: true, agent: { x: pad, y: top, w: wide, h: 190 }, figure: { x: pad + 34, y: top + 30, r: 30 }, field,
      stage: { x: 12, y: field.y + 14, w: w - 24, h: Math.max(240, h - field.y - 142) },
      rails: Array.from({ length: rows }, (_, i) => ({ x0: i % 2 ? pad : w - pad, x1: i % 2 ? w - pad : pad, y: top + 210 + i * 92, sag: 7 })), tag: { w: Math.min(88, wide / per - 8), h: 61 },
    };
  }
  const low = h < 760, top = w > 900 ? 98 : 150, x = w < 1200 ? 34 : 54, column = clamp(236, w * .215, 340), r = clamp(30, (pommel - top) * .15, 70);
  const x0 = x + column + 30, x1 = w - (w < 1200 ? 44 : 70), rows = Math.min(3, Math.max(1, Math.ceil(tags * RAIL_PITCH / (x1 - x0)))), y = top + (low ? 18 : 28), tag = { w: Math.min(86, (x1 - x0) / Math.ceil(tags / rows) - 9), h: low ? 54 : 61 };
  const rails = Array.from({ length: rows }, (_, i) => ({ x0: i % 2 ? x1 : x0, x1: i % 2 ? x0 : x1, y: y + i * (tag.h + 38), sag: low ? 8 : 16 })), under = rails[rows - 1].y + tag.h + (low ? 34 : 54);
  return {
    w, h, upright: false, agent: { x, y: top, w: column, h: pommel - 33 - top }, figure: { x: x + r + 14, y: top + r + 4, r }, field: { x, y: pommel - 34, w: column },
    stage: { x: x0, y: under, w: x1 - x0, h: h - under - (low ? 104 : 132) }, rails, tag,
  };
}
/** Depth along a rail: it leaves the agent near by, bows away from the wearer and comes back past the shoulder. */
const bow = (u: number, upright: boolean) => upright ? -60 * Math.sin(Math.PI * u) : -30 - 230 * Math.sin(Math.PI * Math.min(1, u * 1.12)) + 120 * u * u;
/** A point of the cord on rail `i`, `u` from its start to its end. */
export function railPoint(room: Room, i: number, u: number): Point {
  const { x0, x1, y, sag } = room.rails[i], across = x0 < x1 ? u : 1 - u;
  return hang(x0 + (x1 - x0) * u, y + sag * Math.sin(Math.PI * u), bow(across, room.upright), room.w, room.h);
}
/** Length of the thread that tag `i` hangs from. No two neighbours are level, as nothing hung up by hand is. */
export const threadOf = (i: number) => [9, 21, 13, 25, 8, 18, 11, 24, 15][i % 9];
/** Tag `i` of `n`: its rail and its place along it. */
export function tagPlace(room: Room, i: number, n: number) {
  const rows = room.rails.length, per = Math.ceil(n / rows), rail = Math.min(rows - 1, Math.floor(i / per)), here = room.upright ? per : Math.min(per, n - rail * per);
  const u = (i - rail * per + .5) / here, { x0, x1 } = room.rails[rail];
  // Read from left to right, whichever way the cord runs.
  return { rail, u: x0 < x1 ? u : 1 - u };
}

/* ---------- Windows ---------- */

export type Sheet = { id: string; w: number; h: number; /** Put there by hand: the middle of the window. */ held?: [number, number] };
const around = (x: number, y: number, w: number, h: number): [number, number] => [Math.round(x - w / 2) + w / 2, Math.round(y - h / 2) + h / 2];

/**
 * Front window first. One in use at full size and square to the eye, so that its text is sharp; the
 * others wait behind it on the right, each further away and turned to face the wearer.
 */
export function inUse(sheets: readonly Sheet[], { stage, w, h, upright }: Room): Pose[] {
  const D = reach(h);
  return sheets.map((sheet, i) => {
    const z = i ? -230 - 190 * (i - 1) : 0, k = D / (D - z);
    if (sheet.held) { const [x, y] = sheet.held; return { ...POSE, x: x / k, y: y / k, z: i ? z : 0 }; }
    if (!i) {
      const left = stage.x + (upright ? (stage.w - sheet.w) / 2 : clamp(0, (stage.w - sheet.w) * (sheets.length > 1 ? .12 : .42), stage.w - sheet.w));
      const peek = upright ? 15 * Math.min(2, sheets.length - 1) : 0;
      const [x, y] = around(left + sheet.w / 2, stage.y + peek + sheet.h / 2 + Math.max(0, stage.h - sheet.h) * (upright ? .1 : .3), sheet.w, sheet.h);
      return { ...POSE, x: x - w / 2, y: y - h / 2 };
    }
    const px = upright ? w / 2 : stage.x + stage.w - sheet.w * k / 2 - Math.min(3, i - 1) * 54, py = stage.y + sheet.h * k / 2 + (upright ? 15 * Math.max(0, 2 - i) - (sheets.length < 3 ? 15 : 0) : Math.max(0, 44 - 34 * (i - 1)));
    const [x, y] = hang(px, py, z, w, h);
    return { ...POSE, x, y, z, yaw: upright ? 0 : -.3 };
  });
}
/** Tidied: every window in sight at once, on an arc round the wearer, as near as it can be. */
export function sideBySide(sheets: readonly Sheet[], room: Room): Pose[] {
  const { stage, w, h, upright } = room, n = sheets.length;
  if (n < 2) return inUse(sheets.map(sheet => ({ ...sheet, held: undefined })), room);
  const columns = upright ? Math.min(2, n) : n <= 3 ? n : Math.ceil(n / 2), rows = Math.ceil(n / columns), cw = stage.w / columns, ch = stage.h / rows, D = reach(h);
  return sheets.map((sheet, i) => {
    const row = Math.floor(i / columns), across = row === rows - 1 ? n - row * columns : columns;
    const k = Math.min(1, (cw - 22) / sheet.w, (ch - 16) / sheet.h), z = D * (1 - 1 / k);
    const px = stage.x + stage.w / 2 + (i - row * columns - (across - 1) / 2) * cw, py = stage.y + ch * (row + .5), [x, y] = hang(px, py, z, w, h);
    return { ...POSE, x, y, z, yaw: -Math.atan((px - w / 2) / D) };
  });
}

/* ---------- Things on the desk, in world units ---------- */

/** The middle of the sword's grip, and its pommel, above the stone. */
export const GRIP: Point = [-2.45, DESK_Y + 1.09, .75];
export const POMMEL: Point = [-2.45, DESK_Y + 1.37, .75];
/** Where the cup stands, or will. */
export const COASTER: Point = [CUP_PLACE.spatial.x, DESK_Y + .01, CUP_PLACE.spatial.z];
/** The top of the glasses' stand. On an upright page the sword is out of sight, so the cord is tied here. */
export const STAND_TOP: Point = [0, DESK_Y + .52, 1];
