/**
 * Bends the live desktop onto curved glass.
 *
 * DOM cannot be bent, but it can be tiled: the wallpaper and bars are cut into narrow strips, and
 * every icon, menu, window and dock item is one flat piece. Each piece gets its own projective
 * matrix3d that lays it on the cylinder at its own place. Nothing around the pieces is
 * transformed, so there is no shared 3D space: z-index decides what covers what, as on a flat
 * desktop, and the browser rasterises and hit-tests every piece at its real size.
 */
export type Vec3 = [number, number, number];
/** The panel in world units. `center` is the middle of the plane through its two side edges. */
export type Panel = { center: Vec3; arc: number; height: number; curvature: number; cssWidth: number; cssHeight: number };
/** `matrix` is projection x view, column-major; `inverse` undoes it. Sizes in CSS pixels. */
export type View = { matrix: ArrayLike<number>; inverse: ArrayLike<number>; eye: Vec3; width: number; height: number };
type Box = { x: number; y: number; w: number; h: number };

/** Strips per band. 16 strips of 1000R glass are each within a third of a CSS pixel of the curve. */
export const STRIPS = 16;
const PIECES = ".bend-strip,.menu,.menubar-right,.desktop>:not(.bend-strips,.desktop-dock,.dock-hotzone,.dock-handle,.launcher-backdrop),.app-launcher,.desktop-dock>button,.dock-divider,.hardware-screen-cursor,.era-ghost,.era-rehearsal,.model-screen-fx";
/** What is as wide as the glass, and so is drawn as strips behind its own contents. */
const BANDS = ".menubar,.desktop,.desktop-dock";
const LIVE = ":scope .storm-desktop:not([data-ghost])";

/** A point of the glass and its tangent directions, `along` world units of arc from the middle. */
function glassAt({ center, arc, curvature: k }: Panel, along: number) {
  const angle = along * k, half = arc / 2 * k, sin = Math.sin(angle), cos = Math.cos(angle);
  const x = k ? sin / k : along, z = k ? (Math.cos(half) - cos) / k : 0;
  return { x: center[0] + x, z: center[2] + z, sin, cos };
}

/** Local pixels of a flat piece at `box` to viewport pixels, or null when it faces away. */
export function pieceMatrix(box: Box, panel: Panel, view: View) {
  const unit = panel.arc / panel.cssWidth, vertical = panel.height / panel.cssHeight;
  const at = glassAt(panel, (box.x + box.w / 2 - panel.cssWidth / 2) * unit), half = box.w / 2 * unit;
  // Halfway between the tangent and the chord: a wide window is then never far from the glass.
  const lift = panel.curvature ? (1 - Math.cos(half * panel.curvature)) / panel.curvature / 2 : 0;
  const nx = -at.sin, nz = at.cos;
  const ox = at.x + nx * lift - at.cos * half, oz = at.z + nz * lift - at.sin * half, oy = panel.center[1] + panel.height / 2 - box.y * vertical;
  if ((view.eye[0] - at.x) * nx + (view.eye[2] - at.z) * nz <= 0) return null;
  const m = view.matrix, W = view.width / 2, H = view.height / 2;
  const column = (x: number, y: number, z: number, one: number) => {
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12] * one, cy = m[1] * x + m[5] * y + m[9] * z + m[13] * one, cw = m[3] * x + m[7] * y + m[11] * z + m[15] * one;
    return [(cx + cw) * W - box.x * cw, (cw - cy) * H - box.y * cw, cw];
  };
  const right = column(at.cos * unit, 0, at.sin * unit, 0), down = column(0, -vertical, 0, 0), origin = column(ox, oy, oz, 1), w = origin[2];
  if (w <= 0 || w + right[2] * box.w <= 0 || w + down[2] * box.h <= 0) return null;
  return [right, down, origin].map(values => values.map(value => value / w));
}
const css = ([a, b, c]: number[][]) => `matrix3d(${[a[0], a[1], 0, a[2], b[0], b[1], 0, b[2], 0, 0, 1, 0, c[0], c[1], 0, 1].join(",")})`;

/** Viewport pixels of a desktop point that lies on the glass itself. */
export function deskToView(x: number, y: number, panel: Panel, view: View): [number, number] {
  const at = glassAt(panel, (x - panel.cssWidth / 2) * panel.arc / panel.cssWidth), wy = panel.center[1] + panel.height * (.5 - y / panel.cssHeight), m = view.matrix;
  const w = m[3] * at.x + m[7] * wy + m[11] * at.z + m[15];
  return [((m[0] * at.x + m[4] * wy + m[8] * at.z + m[12]) / w + 1) * view.width / 2, (1 - (m[1] * at.x + m[5] * wy + m[9] * at.z + m[13]) / w) * view.height / 2];
}

/** The edge of the glass in viewport pixels: only the part whose face can be seen from here, and is in front of the lens. Empty when there is none. */
export function glassOutline(panel: Panel, view: View, steps = 32) {
  const seen = Array.from({ length: steps + 1 }, (_, i) => i / steps).filter(u => {
    const at = glassAt(panel, (u - .5) * panel.arc), m = view.matrix, w = m[3] * at.x + m[11] * at.z + m[15];
    return (at.x - view.eye[0]) * at.sin - (at.z - view.eye[2]) * at.cos > 0 && [-.5, .5].every(v => w + m[7] * (panel.center[1] + v * panel.height) > .05);
  });
  // A single column has no width.
  if (seen.length < 2) return [];
  return [...seen.map(u => deskToView(u * panel.cssWidth, 0, panel, view)), ...seen.reverse().map(u => deskToView(u * panel.cssWidth, panel.cssHeight, panel, view))];
}

/** The desktop point under a viewport point: where the line of sight meets the far wall of the cylinder. */
export function viewToDesk(px: number, py: number, panel: Panel, view: View): { x: number; y: number } {
  const { eye, inverse: n } = view, cx = px / view.width * 2 - 1, cy = 1 - py / view.height * 2;
  const w = n[3] * cx + n[7] * cy + n[11] * .5 + n[15];
  const dx = (n[0] * cx + n[4] * cy + n[8] * .5 + n[12]) / w - eye[0], dy = (n[1] * cx + n[5] * cy + n[9] * .5 + n[13]) / w - eye[1], dz = (n[2] * cx + n[6] * cy + n[10] * .5 + n[14]) / w - eye[2];
  const k = panel.curvature, x0 = eye[0] - panel.center[0], z0 = eye[2] - panel.center[2];
  let t: number, along: number;
  if (k) {
    const radius = 1 / k, middle = Math.cos(panel.arc / 2 * k) * radius, z1 = z0 - middle;
    const a = dx * dx + dz * dz, b = x0 * dx + z1 * dz, c = x0 * x0 + z1 * z1 - radius * radius;
    // A line of sight past the side of the cylinder has no answer; its nearest point keeps a drag going.
    t = (-b + Math.sqrt(Math.max(0, b * b - a * c))) / a;
    along = Math.atan2(x0 + dx * t, -(z1 + dz * t)) * radius;
  } else { t = -z0 / dz; along = x0 + dx * t; }
  return { x: along / panel.arc * panel.cssWidth + panel.cssWidth / 2, y: (panel.center[1] + panel.height / 2 - eye[1] - dy * t) / panel.height * panel.cssHeight };
}

let current: { frame: HTMLElement; panel: Panel; view: View; canvas: Element } | null = null;
/** Pointer position to pixels inside `element`, when it is an untransformed part of a bent desktop. */
export function bentCoordinates(element: HTMLElement): ((clientX: number, clientY: number) => { x: number; y: number }) | null {
  const bent = current;
  if (!bent?.frame.contains(element) || element.closest("[data-bend]")) return null;
  const origin = offsetIn(element, bent.frame), { left, top } = bent.canvas.getBoundingClientRect();
  return (clientX, clientY) => { const point = viewToDesk(clientX - left, clientY - top, bent.panel, bent.view); return { x: point.x - origin.x, y: point.y - origin.y }; };
}

type Offsets = Map<Element, { x: number; y: number }>;
/** Layout position inside `frame`. Pieces share their parents, so one pass keeps those in `known`. */
function offsetIn(element: HTMLElement, frame: HTMLElement, known: Offsets = new Map()): { x: number; y: number } {
  const parent = element.offsetParent as HTMLElement | null;
  let origin = !parent || parent === frame ? { x: 0, y: 0 } : known.get(parent);
  if (!origin) known.set(parent!, origin = offsetIn(parent!, frame, known));
  return { x: origin.x + element.offsetLeft, y: origin.y + element.offsetTop };
}

/** Keeps every piece of the desktop inside `frame` on the glass, while the camera moves and while the desktop changes. */
export function bendDesktop(frame: HTMLElement) {
  const boxes = new Map<HTMLElement, Box>();
  let last = "", width = 0, panel: Panel, view: View;
  const lay = (element: HTMLElement, box: Box) => {
    const matrix = pieceMatrix(box, panel, view);
    // Zero size rather than hidden: windows use visibility for their own state.
    element.style.transform = matrix ? css(matrix) : "scale(0)";
  };
  /** Reads every box before anything is written, so that the browser lays the page out once. */
  const measure = (elements: Iterable<HTMLElement>) => {
    const known: Offsets = new Map();
    return Array.from(elements, element => [element, { ...offsetIn(element, frame, known), w: element.offsetWidth, h: element.offsetHeight }] as const);
  };
  const strips: HTMLElement[] = [];
  const cut = (width: number) => {
    const live = frame.querySelector(LIVE);
    strips.splice(0).forEach(strip => strip.remove());
    for (const band of live?.querySelectorAll<HTMLElement>(BANDS) ?? []) {
      const holder = document.createElement("div");
      holder.className = "bend-strips"; holder.setAttribute("aria-hidden", "true");
      for (let i = 0; i < STRIPS; i++) {
        // Whole pixels, and one pixel under each neighbour so that no seam shows.
        const strip = document.createElement("div"), left = Math.round(i * width / STRIPS), right = Math.round((i + 1) * width / STRIPS);
        strip.className = "bend-strip"; strip.style.left = `${left - 1}px`; strip.style.width = `${right - left + 2}px`;
        const picture = document.createElement("i"); picture.style.left = `${1 - left}px`; picture.style.width = `${width}px`;
        strip.append(picture); holder.append(strip);
      }
      band.prepend(holder); strips.push(holder);
    }
  };
  const collect = () => {
    resize.disconnect(); mutation.disconnect();
    const pieces = Array.from(frame.querySelectorAll<HTMLElement>(PIECES)).filter(element => !element.closest("[data-ghost]") && !element.parentElement!.closest(PIECES));
    const kept = new Set(pieces);
    for (const element of boxes.keys()) if (!kept.has(element)) flatten(element);
    boxes.clear();
    for (const element of pieces) if (!("bend" in element.dataset)) element.dataset.bend = "";
    for (const [element, box] of measure(pieces)) {
      boxes.set(element, box); resize.observe(element); mutation.observe(element, { attributes: true, attributeFilter: ["style", "class"] });
    }
    const live = frame.querySelector<HTMLElement>(LIVE);
    for (const holder of [frame, live?.parentElement, live, ...live?.querySelectorAll<HTMLElement>(`${BANDS},.menubar-left`) ?? []]) if (holder) mutation.observe(holder, { childList: true });
    resize.observe(frame);
  };
  const flush = () => { for (const [element, box] of boxes) lay(element, box); mutation.takeRecords(); };
  /** Lays the pieces whose box changed. Transforms do not change a box, so this never feeds itself. */
  const moved = (elements: Iterable<HTMLElement>) => {
    for (const [element, next] of measure(elements)) {
      const box = boxes.get(element);
      if (!box || (next.x === box.x && next.y === box.y && next.w === box.w && next.h === box.h && element.style.transform)) continue;
      boxes.set(element, next); lay(element, next);
    }
    mutation.takeRecords();
  };
  const mutation = new MutationObserver(records => {
    if (records.some(record => record.type === "childList")) { collect(); flush(); }
    else moved(new Set(records.map(record => record.target as HTMLElement)));
  });
  // One label growing moves its neighbours too.
  const resize = new ResizeObserver(() => moved(boxes.keys()));
  return {
    draw(nextPanel: Panel, nextView: View, canvas: Element) {
      const key = `${nextPanel.center}|${nextPanel.arc}|${nextPanel.height}|${nextPanel.curvature}|${nextView.width}|${nextView.height}|${Array.from(nextView.matrix, v => v.toPrecision(9))}`;
      current = { frame, panel: panel = nextPanel, view: view = nextView, canvas };
      if (key === last) return;
      if (width !== nextPanel.cssWidth) { width = nextPanel.cssWidth; mutation.disconnect(); cut(width); collect(); }
      last = key; flush();
    },
    release() {
      resize.disconnect(); mutation.disconnect();
      for (const element of boxes.keys()) flatten(element);
      boxes.clear(); strips.forEach(strip => strip.remove());
      if (current?.frame === frame) current = null;
    },
  };
}

/** Takes the bend out of a piece, or out of every piece in a copy of the desktop. */
export function flatten(root: HTMLElement) {
  for (const element of [root, ...root.querySelectorAll<HTMLElement>("[data-bend]")]) if ("bend" in element.dataset) { delete element.dataset.bend; element.style.transform = ""; }
}

/** Where a bent desktop really is on the page; the box of its untransformed root means nothing. */
export function bentRect(element: HTMLElement): DOMRect | null {
  const strips = Array.from(element.querySelectorAll<HTMLElement>(".bend-strip[data-bend]")).filter(strip => !strip.closest("[data-ghost]")).map(strip => strip.getBoundingClientRect()).filter(rect => rect.width);
  if (!strips.length) return null;
  const left = Math.min(...strips.map(r => r.left)), top = Math.min(...strips.map(r => r.top));
  return new DOMRect(left, top, Math.max(...strips.map(r => r.right)) - left, Math.max(...strips.map(r => r.bottom)) - top);
}
