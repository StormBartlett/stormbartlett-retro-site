import { airTransform, follow, inUse, onPlane, POSE, project, reach, roomFor, sideBySide, threadOf, type AirView, type Point, type Pose, type Room, type Sheet } from "./air";
import { figureLine, FIGURE_POINTS, layCord, type Cord, type Figure } from "./cord";
import { prefersReducedMotion } from "./eras/motion";
import { openDesktopApp } from "./openDesktopApp";

/**
 * Hangs the real desktop in the room. Every window and every app of DesktopOS is one flat sheet with its
 * own matrix, as on the curved monitor (curvedScreen.ts), and the cord between them is drawn on a canvas
 * under the windows. This is only a presentation: a window's own place on the desktop is never written,
 * so the other computers find everything where it was. Nothing runs while nothing moves.
 */
const LIVE = ".storm-desktop:not([data-ghost])";
/** Icons are named after the thing, windows after the app. */
const TAG_OF: Record<string, string> = { "about-portfolio": "about", "project-tasks": "activity" };
const MOVE_MS = 620, TIE_MS = 760, TUG_MS = 720, SWING_MS = 1100, SLIDE_MS = 900, BEAD_GAP = 5;
/** The ring where the cup stands, in world units. */
const RING = .3;
const ease = (t: number) => 1 - (1 - t) ** 4, soft = (t: number) => t * t * (3 - 2 * t), clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** Points of the cord in one brush stroke. */
const LENGTH = 6;
const mix = (a: Pose, b: Pose, t: number): Pose => { const p = { ...a }; for (const key of Object.keys(p) as (keyof Pose)[]) p[key] = a[key] + (b[key] - a[key]) * t; return p; };

type Piece = { id: string; tag: boolean; /** Place along the cord, for a tag. */ n: number; w: number; h: number; from: Pose; to: Pose; start: number; swing: number; css: string };
type Bead = { at: string; t: number; from: number; to: number; start: number; drop: Point | null; css: string };
export type Anchors = { tie: Point; cup: Point; standing: boolean; pommel: number; spread: number };

const pieces = new Map<HTMLElement, Piece>(), beads = new Map<string, Bead & { el: HTMLElement }>(), held = new Map<string, [number, number]>();
let desk: HTMLElement | null = null, canvas: HTMLCanvasElement | null = null, agent: HTMLElement | null = null, hush: HTMLElement | null = null;
let view: AirView | null = null, room: Room | null = null, cord: Cord | null = null, anchors: Anchors | null = null, reveal = 0;
let tidied = false, figure: Figure = "knot", line: Point[] = [], tie = { from: [] as Point[], start: -Infinity }, tug = { from: 0, to: 0, start: -Infinity };
let raf = 0;
const listeners = new Set<() => void>();

/* ---------- Finding the pieces ---------- */

const mutation = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => relay());
const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => relay());
/** The order along the cord, starting from the agent. The visitor's own files come next, and the Trash hangs last. */
const ORDER = ["about", "projects", "skills-md", "activity", "terminal", "playground", "games", "falling-sand", "pixel-studio", "skills", "calculator"];
const rank = (id = "") => id === "bin" ? 99 : (ORDER.indexOf(id) + 1 || 50);
/** Apps on the cord: the desktop's own icons, and any other window that is open, so that a hidden one can come back. */
function tagsOf(root: HTMLElement) {
  const icons = Array.from(root.querySelectorAll<HTMLElement>(".desktop>.desktop-icon")).sort((a, b) => rank(a.dataset.id) - rank(b.dataset.id)), ids = new Set(icons.map(icon => icon.dataset.id));
  const running = Array.from(root.querySelectorAll<HTMLElement>(".desktop-dock>button")).filter(button => {
    const win = root.querySelector<HTMLElement>(`.window[aria-label="${CSS.escape(button.title)}"]`), id = win?.dataset.app ?? "", own = !!win && !ids.has(TAG_OF[id] ?? id);
    button.toggleAttribute("data-tag", own);
    return own;
  });
  return [...icons, ...running];
}
const idOf = (element: HTMLElement) => element.dataset.id ?? element.title;

function collect() {
  if (!desk) return;
  mutation?.disconnect();
  const plane = desk.querySelector<HTMLElement>(".desktop"), dock = desk.querySelector(".desktop-dock"), tags = tagsOf(desk), windows = Array.from(desk.querySelectorAll<HTMLElement>(".desktop>.window[data-app]"));
  const kept = new Set([...tags, ...windows]);
  for (const element of pieces.keys()) if (!kept.has(element)) { element.style.transform = element.style.opacity = ""; pieces.delete(element); resize?.unobserve(element); }
  if (plane) mutation?.observe(plane, { childList: true });
  if (dock) mutation?.observe(dock, { childList: true });
  for (const win of windows) {
    mutation?.observe(win, { attributes: true, attributeFilter: ["data-front", "data-min", "data-zoomed"] });
    // A new watch always reports once, so a window is watched once.
    if (!pieces.has(win)) resize?.observe(win);
  }
  return { tags, windows };
}

/** Works out where everything belongs and lets it move there. */
function relay() {
  if (!desk || !view || !anchors) return;
  const found = collect();
  if (!found) return;
  const { tags, windows } = found, now = performance.now(), next = roomFor(view.width, view.height, tags.length, anchors.pommel), same = room && cord && room.w === next.w && room.h === next.h && cord.tags.length === tags.length;
  room = next;
  const style = document.documentElement.style;
  for (const [name, value] of [["--stage-w", room.stage.w], ["--stage-h", room.stage.h], ["--tag-w", room.tag.w], ["--tag-h", room.tag.h], ["--agent-w", room.agent.w], ["--agent-h", room.agent.h], ["--agent-figure", room.upright ? 0 : room.figure.r * 2 + 22], ["--agent-type", room.upright || room.h < 800 ? 16 : 19], ["--tag-type", room.tag.w < 74 ? 11 : 12.5]] as const) style.setProperty(name, `${Math.floor(value * 2) / 2}px`);
  if (!same) { line = figureLine(room, figure); tie.start = -Infinity; }
  relayCord(tags.length);
  tags.forEach((element, i) => {
    const [x, y, z] = cord!.points[cord!.tags[i]];
    put(element, idOf(element), true, { ...POSE, x, y: y + threadOf(i), z }, now, !same);
    const piece = pieces.get(element)!; piece.n = i; piece.w = element.offsetWidth; piece.h = element.offsetHeight;
  });
  const shown = windows.filter(win => !("min" in win.dataset)).sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex));
  for (const id of held.keys()) if (!shown.some(win => win.dataset.app === id)) held.delete(id);
  const sheets: Sheet[] = shown.map(win => ({ id: win.dataset.app!, w: win.offsetWidth, h: win.offsetHeight, held: held.get(win.dataset.app!) }));
  if (sheets.length < 2) tidied = false;
  const poses = tidied ? sideBySide(sheets, room) : inUse(sheets, room);
  windows.forEach(win => {
    const i = shown.indexOf(win), id = win.dataset.app!, home = tagPose(id), fresh = !pieces.has(win);
    if (i < 0) return void put(win, id, false, { ...home, s: .3, o: 0 }, now, fresh);
    if (fresh) { put(win, id, false, { ...home, s: .3, o: 0 }, now, true); pull(id); }
    put(win, id, false, poses[i], now, false);
    const piece = pieces.get(win)!; piece.w = sheets[i].w; piece.h = sheets[i].h;
  });
  for (const bead of beads.values()) settle(bead, now, !same);
  listeners.forEach(listener => listener());
  wake();
}
function relayCord(tags: number) {
  if (!room || !anchors) return;
  // A figure that is still being tied carries on.
  const loose = cord && tie.start > -Infinity ? cord.points.slice(cord.figure, cord.figure + FIGURE_POINTS) : null;
  cord = layCord(room, tags, anchors.tie, [anchors.cup[0] + anchors.spread * RING, anchors.cup[1], anchors.cup[2]], line);
  loose?.forEach((p, i) => { cord!.points[cord!.figure + i] = p; });
}
/** An app's tag, or the agent itself for something that has none. */
function tagOf(id: string) { for (const piece of pieces.values()) if (piece.tag && piece.id === (TAG_OF[id] ?? id)) return piece; return null; }
function tagPose(id: string): Pose {
  const tag = tagOf(id)?.to;
  return tag ? { ...tag, y: tag.y + 24 } : room ? { ...POSE, x: room.figure.x - room.w / 2, y: room.figure.y - room.h / 2 } : POSE;
}
function put(element: HTMLElement, id: string, tag: boolean, to: Pose, now: number, instant: boolean) {
  const piece = pieces.get(element);
  if (!piece) { pieces.set(element, { id, tag, n: 0, w: element.offsetWidth, h: element.offsetHeight, from: to, to, start: -Infinity, swing: -Infinity, css: "" }); return; }
  if ((Object.keys(to) as (keyof Pose)[]).every(key => Math.abs(piece.to[key] - to[key]) < 1e-3)) return;
  piece.from = instant || prefersReducedMotion() ? to : poseAt(piece, now); piece.to = to; piece.start = now;
}
const poseAt = (piece: Piece, now: number) => { const t = clamp01((now - piece.start) / MOVE_MS); return t >= 1 ? piece.to : mix(piece.from, piece.to, ease(t)); };

/* ---------- The four beads ---------- */

/** Where on the cord a worker sits, and the thing it reaches down to. */
function landing(id: string, at: string): { t: number; drop: Point | null } {
  if (!cord || !room) return { t: 0, drop: null };
  const last = cord.points.length - 1, order = [...beads.keys()].indexOf(id);
  // Upright, the sword and the cup are out of sight: those two wait on the stretch to the stand.
  if (at === "sword") return { t: room.upright ? last - 6 : 16, drop: null };
  if (at === "cup") return { t: last - (room.upright ? 19 : 5), drop: null };
  for (const [, piece] of pieces) if (!piece.tag && piece.id === at && piece.to.o > .5) {
    // Down to the window's upper edge, between two tags.
    const { x, y, z, yaw, s } = piece.to, across = piece.w * s * .3, drop: Point = [x + across * Math.cos(yaw), y - piece.h * s / 2, z - across * Math.sin(yaw)];
    if (room.upright) { let t = cord.figure + FIGURE_POINTS; for (let i = t; i < cord.tags[0]; i++) if (cord.points[i][1] < drop[1]) t = i; return { t, drop: [cord.points[t][0] - 34, drop[1], drop[2]] }; }
    const over = drop[0] / (1 - z / reach(view!.height)), gaps = cord.tags.slice(1).map((tag, i) => (tag + cord!.tags[i]) >> 1);
    let t = gaps[0] ?? cord.tags[0], near = Infinity;
    for (const gap of gaps) { const [px, , pz] = cord.points[gap], d = Math.abs(px / (1 - pz / reach(view!.height)) - over); if (d < near) { near = d; t = gap; } }
    return { t, drop };
  }
  const tag = tagOf(at);
  if (tag) return { t: cord.tags[tag.n] - 3, drop: null };
  return { t: Math.round(cord.figure + FIGURE_POINTS * (.24 + .16 * order)), drop: null };
}
function settle(bead: Bead & { el: HTMLElement }, now: number, instant = false) {
  const id = [...beads].find(([, value]) => value === bead)![0], next = landing(id, bead.at);
  // Two on one place sit side by side.
  for (const other of beads.values()) if (other !== bead && Math.abs(other.to - next.t) < BEAD_GAP) next.t += BEAD_GAP * (next.t > 40 ? -1 : 1);
  if (next.t === bead.to && (!next.drop) === (!bead.drop) && (!next.drop || next.drop.every((v, i) => Math.abs(v - bead.drop![i]) < .5))) return;
  bead.from = instant || prefersReducedMotion() ? next.t : slideAt(bead, now); bead.to = next.t; bead.drop = next.drop; bead.start = instant ? -Infinity : now;
}
const slideAt = (bead: Bead, now: number) => bead.from + (bead.to - bead.from) * soft(clamp01((now - bead.start) / SLIDE_MS));

/* ---------- Drawing ---------- */

const INK = { edge: "#1a0f00d9", cord: "#ffc93d", light: "#fff2c0" };
const between = (points: readonly Point[], t: number): Point => { const i = Math.min(points.length - 2, Math.max(0, Math.floor(t))), f = clamp01(t - i), a = points[i], b = points[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };

/** The agent's own column turns after the eye in one piece, with the stretch of cord round it. */
const column = () => { const { agent: { x, w: wide }, w } = room!, middle = x + wide / 2 - w / 2; return { middle, turn: follow(middle, 0, view!.eye, view!.height) }; };
function turned(p: Point, i: number): Point {
  const from = cord!.field[0], to = cord!.figure + FIGURE_POINTS;
  if (i < from - 30 || i > to) return p;
  const { middle, turn } = column(), a = turn * soft(clamp01(Math.min((i - from + 30) / 30, (to - i) / 70)));
  if (Math.abs(a) < 1e-4) return p;
  const x = p[0] - middle, sin = Math.sin(a), cos = Math.cos(a);
  return [middle + x * cos + p[2] * sin, p[1], p[2] * cos - x * sin];
}
function drawCord(now: number) {
  const ctx = canvas?.getContext("2d");
  if (!ctx || !canvas || !cord || !view || !room || !anchors) return;
  const ratio = canvas.width / view.width, ink = INK, fine = room.upright ? .72 : 1, pulled = clamp01((now - tug.start) / TUG_MS), crest = tug.from + (tug.to - tug.from) * soft(pulled), pluck = pulled < 1 ? 9 * Math.sin(Math.PI * pulled) : 0;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, view.width, view.height);
  if (reveal <= 0) return;
  ctx.lineJoin = "round";
  const total = cord.points.length, count = Math.max(2, Math.ceil(total * reveal)), points = cord.points.map((p, i) => turned(p, i));
  const seen = points.slice(0, count).map((p, i) => project(pluck && Math.abs(i - crest) < 40 ? [p[0], p[1] + pluck * Math.exp(-(((i - crest) / 13) ** 2)), p[2]] : p, view!));
  const stroke = (from: number, to: number) => { ctx.beginPath(); let down = false; for (let i = from; i <= to; i++) { const p = seen[i]; if (!p) { down = false; continue; } if (down) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); down = true; } ctx.stroke(); };
  // In short lengths, each with its own dark edge. Where the cord crosses itself the nearer length lies on top, so the figure really weaves.
  const draw = (i: number) => {
    const to = Math.min(count - 1, i + LENGTH), k = Math.min(2.4, seen[i]?.[2] ?? 1), w = (1.6 + 2.1 * k) * fine;
    ctx.lineCap = "butt"; ctx.setLineDash([]); ctx.strokeStyle = ink.edge; ctx.lineWidth = w + 2.6 * fine; stroke(i, to);
    ctx.lineCap = "round"; ctx.strokeStyle = ink.cord; ctx.lineWidth = w; stroke(Math.max(0, i - 1), Math.min(count - 1, to + 1));
    // The twist of the strands.
    ctx.lineCap = "butt"; ctx.strokeStyle = ink.light; ctx.lineWidth = w * .34; ctx.setLineDash([2.4 * k, 3.6 * k]); stroke(i, to);
  };
  const woven = cord.figure + FIGURE_POINTS, over: number[] = [];
  for (let i = 0; i < count - 1; i += LENGTH) if (i >= cord.figure && i < woven) over.push(i); else draw(i);
  over.sort((a, b) => cord!.points[a + LENGTH / 2][2] - cord!.points[b + LENGTH / 2][2]).forEach(draw);
  ctx.setLineDash([]); ctx.lineCap = "round";
  const thread = (a: Point, b: Point, width: number) => { const p = project(a, view!), q = project(b, view!); if (!p || !q) return; for (const [style, extra] of [[ink.edge, 1.6], [ink.cord, 0]] as const) { ctx.strokeStyle = style; ctx.lineWidth = width * p[2] + extra; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); } };
  // Every tag hangs from its own short thread.
  for (const piece of pieces.values()) if (piece.tag) { const at = cord.tags[piece.n]; if (at < count) thread(cord.points[at], [piece.to.x, piece.to.y + 7, piece.to.z], 1.5); }
  for (const bead of beads.values()) if (bead.drop && reveal > .98) { const t = clamp01((now - bead.start - SLIDE_MS * .7) / 260); if (t > 0) { const at = slideAt(bead, now), a = turned(between(cord.points, at), Math.floor(at)); thread(a, a.map((v, i) => v + (bead.drop![i] - v) * soft(t)) as Point, 1.4); } }
  /* Round the grip three times, and in a ring on the desk where the cup stands. Only the near side of each turn shows. */
  const turn = (center: Point, r: number, flat: number, from: number, to: number) => { ctx.beginPath(); for (let j = 0; j <= 24; j++) { const a = from + (to - from) * j / 24, p = project([center[0] + Math.cos(a) * r, center[1] - Math.cos(a) * r * flat, center[2] + Math.sin(a) * r], view!); if (p) { if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } } };
  const wrap = (center: Point, r: number, flat: number, from: number, to: number) => { const k = project(center, view!)?.[2] ?? 1, w = 1.6 + 2.1 * k; ctx.lineCap = "butt"; for (const [style, width] of [[ink.edge, w + 2.2], [ink.cord, w]] as const) { ctx.strokeStyle = style; ctx.lineWidth = width; turn(center, r, flat, from, to); ctx.stroke(); } };
  const toEye = Math.atan2(view.eye[2] - anchors.tie[2], view.eye[0] - anchors.tie[0]);
  if (!room.upright) for (const lift of [-2, -1, 0, 1]) wrap([anchors.tie[0], anchors.tie[1] - lift * anchors.spread * .034, anchors.tie[2]], anchors.spread * .046, .32, toEye - 1.5, toEye + 1.5);
  if (!room.upright && reveal > .97) { const eye = Math.atan2(view.eye[2] - anchors.cup[2], view.eye[0] - anchors.cup[0]), whole = anchors.standing ? 1.5 : Math.PI; wrap(anchors.cup, anchors.spread * RING, 0, eye - whole, eye + whole); }
}

function paint(now: number) {
  if (!view || !room || !cord) return false;
  let busy = false;
  const mid = reveal * cord.points.length;
  for (const [element, piece] of pieces) {
    const moving = now - piece.start < MOVE_MS, swung = (now - piece.swing) / SWING_MS;
    busy ||= moving || swung < 1;
    let pose = poseAt(piece, now);
    if (swung < 1) pose = { ...pose, roll: .2 * Math.sin(swung * 13) * (1 - swung) ** 2 };
    pose = { ...pose, yaw: pose.yaw + follow(pose.x, pose.z, view.eye, view.height) };
    const shown = piece.tag ? clamp01((mid - cord.tags[piece.n]) / 26) : clamp01((reveal - .72) / .28), o = pose.o * shown;
    const css = o <= .001 ? "" : airTransform(piece.w, piece.h, piece.tag ? { ...pose, s: pose.s * (.6 + .4 * ease(shown)) } : { ...pose, y: pose.y + 40 * (1 - ease(shown)) }, view, .5, piece.tag ? 0 : .5) ?? "";
    const key = css + o.toFixed(3);
    if (key === piece.css) continue;
    piece.css = key; element.style.transform = css || "scale(0)"; element.style.opacity = o < 1 ? o.toFixed(3) : "";
  }
  if (now - tie.start < TIE_MS) {
    const t = clamp01((now - tie.start) / TIE_MS);
    // It lets go from one end and ties itself again towards the other.
    line.forEach((to, j) => { const f = soft(clamp01(t * 1.7 - .7 * j / line.length)), a = tie.from[j]; cord!.points[cord!.figure + j] = [a[0] + (to[0] - a[0]) * f, a[1] + (to[1] - a[1]) * f, a[2] + (to[2] - a[2]) * f]; });
    busy = true;
  } else if (tie.start > -Infinity) { line.forEach((to, j) => { cord!.points[cord!.figure + j] = to; }); tie.start = -Infinity; }
  busy ||= now - tug.start < TUG_MS;
  for (const [element, dx, dy, wide, high] of [[agent, 0, 0, 0, 0], [hush, -84, -30, 170, 70]] as const) if (element) {
    const { middle, turn } = column(), css = airTransform(room.agent.w + wide, room.agent.h + high, { ...POSE, x: middle, y: room.agent.y + dy - room.h / 2, yaw: turn }, view, (room.agent.w / 2 - dx) / (room.agent.w + wide), 0);
    element.style.transform = css ?? "scale(0)"; element.style.opacity = String(clamp01((reveal - .3) / .4));
  }
  const covers = Array.from(pieces.values()).filter(piece => !piece.tag && piece.to.o > .5).map(piece => { const { x, y, z, s } = piece.to, a = project([x - piece.w * s / 2, y - piece.h * s / 2, z], view!), b = project([x + piece.w * s / 2, y + piece.h * s / 2, z], view!); return a && b ? [a[0], a[1], b[0], b[1]] : [0, 0, 0, 0]; });
  if (agent) {
    // A window in front of the field hides the words, as it hides the cord.
    const seat = project([column().middle, room.field.y - 21 - room.h / 2, 0], view);
    agent.toggleAttribute("data-under", covers.length > 0);
    agent.style.visibility = seat && covers.some(([l, top, r, b]) => seat[0] > l && seat[0] < r && seat[1] > top && seat[1] < b) ? "hidden" : "";
  }
  for (const bead of beads.values()) {
    const t = slideAt(bead, now); busy ||= now - bead.start < SLIDE_MS + 260;
    const near = Math.floor(t), on = turned(between(cord.points, t), near), down = bead.drop ? soft(clamp01((now - bead.start - SLIDE_MS * .7) / 260)) : 0, at = project(on.map((v, j) => v + ((bead.drop?.[j] ?? v) - v) * down) as Point, view), hidden = at && ((!room.upright && at[1] < 94) || (!bead.drop && covers.some(([l, top, r, b]) => at[0] > l && at[0] < r && at[1] > top && at[1] < b)));
    // Out of sight where the cord is: behind a window, or behind the bar at the top.
    const shown = at && !hidden && t <= mid && reveal > .3;
    const css = shown ? `translate(${Math.round(at[0])}px,${Math.round(at[1])}px)` : "scale(0)";
    if (css === bead.css) continue;
    bead.css = css; bead.el.style.transform = css;
    // The note opens towards the middle of the page, and above the cord where the tags hang below it.
    if (at) { const left = at[0] > (room.upright ? view.width / 2 : view.width - 290); bead.el.toggleAttribute("data-left", left); bead.el.style.setProperty("--note-room", `${Math.round((left ? at[0] : view.width - at[0]) - 28)}px`); bead.el.toggleAttribute("data-drop", !!bead.drop); bead.el.toggleAttribute("data-quiet", room.upright ? t < cord.figure + FIGURE_POINTS || covers.length > 0 : at[1] < room.rails[0].y - 5); bead.el.toggleAttribute("data-above", !bead.drop && t > Math.min(...cord.tags) - 12 && t < Math.max(...cord.tags) + 12); }
  }
  drawCord(now);
  return busy;
}
/** One loop of its own, only while something moves. The scene's frames paint as well when the camera moves. */
function wake() { if (!raf) raf = requestAnimationFrame(tick); }
function tick() {
  raf = 0;
  if (paint(performance.now())) wake();
}

/** Something happened at the far end: the cord carries it there from the agent. */
function pull(id: string) {
  if (!cord || prefersReducedMotion()) return;
  const tag = tagOf(id);
  tug = { from: cord.figure + 40, to: tag ? cord.tags[tag.n] : cord.figure + FIGURE_POINTS, start: performance.now() };
  if (tag) tag.swing = performance.now() + TUG_MS * .5;
}

/* ---------- Hands ---------- */

/** Native and first in line: DesktopOS would take a drag for a move on its own flat desktop, and keep it. */
function press(event: PointerEvent) {
  const target = event.target as HTMLElement, tag = target.closest?.<HTMLElement>(".desktop-icon,.desktop-dock>button");
  if (tag) { if (event.button === 0) { event.stopPropagation(); event.preventDefault(); tag.focus({ preventScroll: true }); } return; }
  const win = target.closest?.<HTMLElement>(".window[data-app]"), piece = win && pieces.get(win);
  if (!win || !piece || !view || event.button) return;
  const id = win.dataset.app!;
  if (!("front" in win.dataset) && tidied) tidied = false;
  if (!target.closest(".titlebar") || target.closest("button")) return;
  event.stopPropagation(); event.preventDefault();
  if (!("front" in win.dataset)) openDesktopApp(id);
  const z = 0, start = onPlane(event.clientX, event.clientY, z, view), origin = project([piece.to.x, piece.to.y, piece.to.z], view), from = origin ? onPlane(origin[0], origin[1], z, view) : [piece.to.x, piece.to.y];
  let moved = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== event.pointerId || !view || !room) return;
    if (!moved && Math.hypot(ev.clientX - event.clientX, ev.clientY - event.clientY) < 5) return;
    moved = true; tidied = false;
    const at = onPlane(ev.clientX, ev.clientY, z, view), limit = (value: number, edge: number) => Math.max(-edge, Math.min(edge, value));
    // The title bar always stays in reach, on whole pixels so that the text stays sharp.
    const x = limit(from[0] + at[0] - start[0], room.w / 2), y = Math.max(piece.h / 2 - room.h / 2 + 8, Math.min(room.h / 2 + piece.h / 2 - 70, from[1] + at[1] - start[1]));
    const spot: [number, number] = [Math.round(x - piece.w / 2) + piece.w / 2, Math.round(y - piece.h / 2) + piece.h / 2];
    held.set(id, spot); piece.from = piece.to = { ...POSE, x: spot[0], y: spot[1] }; piece.start = -Infinity;
    wake();
  };
  const up = (ev: PointerEvent) => { if (ev.pointerId !== event.pointerId) return; for (const [name, fn] of [["pointermove", move], ["pointerup", up], ["pointercancel", up]] as const) window.removeEventListener(name, fn); if (moved) relay(); };
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
}
/** One click opens an app here. The desktop's icons take the keyboard's click (detail 0) for "open". */
function click(event: MouseEvent) {
  const icon = (event.target as HTMLElement).closest?.<HTMLElement>(".desktop-icon");
  if (!icon || !event.detail) return;
  event.stopPropagation(); event.preventDefault(); icon.click();
}
const twice = (event: MouseEvent) => { if ((event.target as HTMLElement).closest?.(".desktop-icon")) event.stopPropagation(); };

/* ---------- For the scene and the agent ---------- */

export const airDesk = {
  /** Takes the live desktop off its screen and hangs it up; null gives it back untouched. */
  attach(on: boolean) {
    const next = on ? document.querySelector<HTMLElement>(`.model-screen-html ${LIVE}`) : null;
    if (next === desk) return;
    if (desk) {
      desk.removeEventListener("pointerdown", press, true); desk.removeEventListener("click", click, true); desk.removeEventListener("dblclick", twice, true);
      mutation?.disconnect(); resize?.disconnect(); delete desk.dataset.air;
      for (const element of pieces.keys()) element.style.transform = element.style.opacity = "";
      pieces.clear(); held.clear(); tidied = false; cancelAnimationFrame(raf); raf = 0;
    }
    desk = next;
    if (!desk) return;
    desk.dataset.air = "off";
    desk.addEventListener("pointerdown", press, true); desk.addEventListener("click", click, true); desk.addEventListener("dblclick", twice, true);
    room = cord = null; relay();
  },
  /** Every frame of the scene: where the eye is, how far the cord has run out (0 to 1), and the real things it is tied to. */
  frame(nextView: AirView, nextReveal: number, nextAnchors: Anchors) {
    const sized = !view || view.width !== nextView.width || view.height !== nextView.height, far = (a: Point, b: Point) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > .4;
    const moved = !anchors || far(anchors.tie, nextAnchors.tie) || far(anchors.cup, nextAnchors.cup), first = !cord || sized || Math.abs((anchors?.pommel ?? 0) - nextAnchors.pommel) > .5;
    // The scene also draws for its own reasons, such as steam over the cup: then nothing here has moved.
    if (view && !first && !moved && nextReveal === reveal && Array.from(nextView.matrix).every((value, i) => Math.abs(value - view!.matrix[i]) < 1e-7)) return;
    view = { ...nextView, matrix: Array.from(nextView.matrix) }; anchors = nextAnchors; reveal = nextReveal;
    if (desk) desk.dataset.air = reveal > 0 ? "on" : "off";
    if (canvas) {
      const ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.round(view.width * ratio), h = Math.round(view.height * ratio);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    }
    if (first) relay();
    // The ends moved, as they do while the view flies: the cord is longer or shorter now, and the beads count along it.
    else if (moved && cord) { relayCord(cord.tags.length); for (const bead of beads.values()) settle(bead, performance.now(), true); }
    if (paint(performance.now())) wake();
  },
  canvas(node: HTMLCanvasElement | null) { canvas = node; },
  hush(node: HTMLElement | null) { hush = node; },
  agent(node: HTMLElement | null) { agent = node; if (node) wake(); },
  bead(id: string, node: HTMLElement | null) { if (node) { const now = -Infinity; beads.set(id, { el: node, at: "", t: 0, from: 0, to: 0, start: now, drop: null, css: "" }); } else beads.delete(id); },
  /** Sends a worker to the thing its line is about. */
  send(id: string, at: string) { const bead = beads.get(id); if (!bead || bead.at === at) return; const first = !bead.at; bead.at = at; if (!cord) return; settle(bead, performance.now(), first); wake(); },
  /** Ties the cord into another figure. */
  tie(next: Figure) {
    if (next === figure) return;
    figure = next;
    if (!room || !cord) return;
    const from = cord.points.slice(cord.figure, cord.figure + FIGURE_POINTS);
    line = figureLine(room, figure); tie = { from, start: prefersReducedMotion() ? -1e9 : performance.now() }; wake();
  },
  /** Every window in sight at once, until one of them is used again. */
  tidy() { held.clear(); tidied = true; relay(); },
  /** The front window full size again. */
  focus() { if (tidied) { tidied = false; relay(); } },

  /** The same object until the next layout; tells who listens. */
  room: () => room,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
